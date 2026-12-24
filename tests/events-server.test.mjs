/** 活动后端（event-service）：进度记账（score=MAX/其余累加）、周期轮换、领取结算与幂等、配置校验。 */
import nodeTest from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
const [major, minor] = process.versions.node.split('.').map(Number);
const sqliteSupported = major > 22 || (major === 22 && minor >= 13);
const test = sqliteSupported ? nodeTest : nodeTest.skip;
const { MissionStore } = sqliteSupported ? await import('../apps/server/src/store.mjs') : {};
const { EventService } = sqliteSupported ? await import('../apps/server/src/event-service.mjs') : {};

const startIso = '2026-11-09T00:00:00+08:00';
const testEvent = {
  id: 'event_thunder_challenges', kind: 'missions', status: 'live', cycle: 'weekly',
  name: { 'zh-CN': '雷霆挑战' }, window: { start: startIso },
  missions: [
    { id: 'evc_distance', title: '长风万里', metric: 'distanceM', target: 1000, reward: { draw: 1 } },
    { id: 'evc_score', title: '极限突破', metric: 'score', target: 500, reward: { draw: 1 } },
    { id: 'evc_skill', title: '雷霆之手', metric: 'skillCasts', target: 10, reward: { coin: 100 } },
  ],
  wheel: {
    prizes: [
      { id: 'wheel_a', reward: { coin: 1500 } },
      { id: 'wheel_b', reward: { diamond: 20 } },
      { id: 'wheel_c', reward: { key: 2 } },
      { id: 'wheel_d', reward: { shard: 'shard_volt:10' } },
    ],
  },
};
const content = () => ({ events: { items: [testEvent] } });

function serviceOn(dbPath, now = Date.now) {
  const store = new MissionStore(dbPath);
  return { store, events: new EventService({ store, content: content(), now }) };
}

test('run metrics accumulate per event (score takes the single-run max) and claims settle into the wallet', async () => {
  const dbPath = join(mkdtempSync(join(tmpdir(), 'tr-events-')), 'events.sqlite');
  // 控制时钟：2026-11-09（周一）正午，保证周期断言可本地复算
  const monday = Date.parse('2026-11-09T12:00:00+08:00');
  const { store, events } = serviceOn(dbPath, () => monday);
  try {
    const userId = store.transaction(() => {
      store.createUser('user-a', 0);
      return 'user-a';
    });
    const empty = events.snapshot(userId);
    assert.equal(empty.events.length, 1);
    assert.equal(empty.events[0].missions.every(m => m.progress === 0 && !m.claimed), true);
    assert.equal(empty.events[0].periodId, getWeeklyId(monday), 'weekly cycle uses the Beijing weekly period id');

    events.applyRunMetrics(userId, { distanceM: 600, score: 300, skillCasts: 4 });
    events.applyRunMetrics(userId, { distanceM: 500, score: 800, skillCasts: -3, nearMiss: NaN });
    const progressed = events.snapshot(userId).events[0];
    const byId = Object.fromEntries(progressed.missions.map(m => [m.id, m]));
    assert.equal(byId.evc_distance.progress, 1000); // 累加 1100，快照按 target 封顶展示（missionView 同口径）
    assert.equal(byId.evc_score.progress, 500);     // 单局最佳 MAX(300, 800)，封顶 target
    assert.equal(byId.evc_skill.progress, 4);       // 脏值（负数/NaN）丢弃
    assert.equal(byId.evc_distance.claimed, false);

    // 未达标领取 → 409
    assert.throws(() => events.claim(userId, { eventId: 'event_thunder_challenges', missionId: 'evc_skill' }),
      error => error?.status === 409);
    // 达标领取：draw 奖励发抽奖券（不入钱包），普通奖励直接入钱包；重复领取幂等跳过
    events.claim(userId, { eventId: 'event_thunder_challenges', missionId: 'evc_distance' });
    events.claim(userId, { eventId: 'event_thunder_challenges', missionId: 'evc_distance' });
    events.claim(userId, { eventId: 'event_thunder_challenges', missionId: 'evc_score' });
    assert.deepEqual(store.getWallet(userId), {}, 'draw rewards never touch the wallet directly');
    let wheel = events.snapshot(userId).events[0].wheel;
    assert.equal(wheel.totalDraws, 2, 'two drawn-up challenge rewards grant exactly 2 tickets');
    assert.equal(wheel.usedDraws, 0);
    assert.equal(wheel.prizes.every(p => !p.claimed), true);

    // ---- 轮盘抽奖：不放回、事务内发货、次数记账 ----
    const seen = new Set();
    for (let i = 0; i < 2; i++) {
      const result = events.draw(userId, { eventId: 'event_thunder_challenges' });
      assert.equal(seen.has(result.prizeId), false, 'no-repeat pool: a claimed prize never comes back');
      seen.add(result.prizeId);
      assert.equal(result.snapshot.events[0].wheel.usedDraws, i + 1);
      assert.equal(result.remainingDraws, 1 - i);
    }
    // 抽中的奖励已入钱包（coin/diamond/key/shard 任意组合，账本口径一致）
    const wallet = store.getWallet(userId);
    assert.equal(Object.values(wallet).reduce((sum, n) => sum + n, 0) > 0, true, 'prizes settle into the wallet');
    wheel = events.snapshot(userId).events[0].wheel;
    assert.equal(wheel.prizes.filter(p => p.claimed).length, 2);
    // 券用完 → 409；未知活动 → 404；缺参 → 400
    assert.throws(() => events.draw(userId, { eventId: 'event_thunder_challenges' }), error => error?.status === 409);
    assert.throws(() => events.draw(userId, { eventId: 'nope' }), error => error?.status === 404);
    assert.throws(() => events.draw(userId, {}), error => error?.status === 400);
    const after = events.snapshot(userId).events[0].missions.find(m => m.id === 'evc_distance');
    assert.equal(after.claimed, true);
    // 快照带同一账本身份（客户端按 rewardLedgerId 幂等导入）
    assert.equal(events.snapshot(userId).rewardLedgerId, userId);
    // 未知的活动/任务 → 404；缺参 → 400
    assert.throws(() => events.claim(userId, { eventId: 'nope', missionId: 'evc_distance' }), error => error?.status === 404);
    assert.throws(() => events.claim(userId, { eventId: 'event_thunder_challenges', missionId: 'nope' }), error => error?.status === 404);
    assert.throws(() => events.claim(userId, {}), error => error?.status === 400);
  } finally { store.close(); rmSync(dbPath, { force: true }); }
});

test('weekly cycle events start a fresh ledger each Beijing week', async () => {
  const dbPath = join(mkdtempSync(join(tmpdir(), 'tr-events-')), 'events.sqlite');
  // 2026-11-09 是周一；可变时钟推进周期（snapshot 只读 now，applyRunMetrics 可显式传 finishedAt）
  const monday = Date.parse('2026-11-09T12:00:00+08:00');
  let clock = monday;
  const { store, events } = serviceOn(dbPath, () => clock);
  try {
    const userId = store.transaction(() => { store.createUser('user-a', 0); return 'user-a'; });
    // ---- 第 1 周（clock 停在 monday）：跑满 → 领 1 张抽奖券 → 抽走一格 ----
    events.applyRunMetrics(userId, { distanceM: 400 }, monday);
    events.applyRunMetrics(userId, { distanceM: 1000 }, monday);
    events.claim(userId, { eventId: 'event_thunder_challenges', missionId: 'evc_distance' });
    const drawn = events.draw(userId, { eventId: 'event_thunder_challenges' });
    assert.equal(drawn.remainingDraws, 0);
    const week1 = drawn.snapshot.events[0];
    assert.equal(week1.periodId, getWeeklyId(monday));
    assert.equal(week1.missions.find(m => m.id === 'evc_distance').progress, 1000);
    assert.equal(week1.wheel.totalDraws, 1);
    assert.equal(week1.wheel.prizes.filter(p => p.claimed).length, 1);

    // ---- 第 2 周（clock 推进 7 天）：新期次行 → 进度、领奖态、抽奖券、已抽格子全部从零 ----
    clock = monday + 7 * 86400000;
    events.applyRunMetrics(userId, { distanceM: 200 }, clock);
    const week2 = events.snapshot(userId).events[0];
    assert.notEqual(week1.periodId, week2.periodId, 'period rolls over at the Beijing week boundary');
    assert.equal(week2.periodId, getWeeklyId(clock));
    assert.equal(week2.missions.find(m => m.id === 'evc_distance').progress, 200, 'progress restarts from zero');
    assert.equal(week2.wheel.totalDraws, 0, 'draw tickets reset with the period');
    assert.equal(week2.wheel.usedDraws, 0);
    assert.equal(week2.wheel.prizes.every(p => !p.claimed), true, 'prize pool is untouched again');
    assert.equal(week2.missions.find(m => m.id === 'evc_distance').claimed, false, 'claims reset with the period');
    // 第 2 周重新达标可再领再抽（全流程在新周期重放一遍）
    events.applyRunMetrics(userId, { distanceM: 800 }, clock);
    events.claim(userId, { eventId: 'event_thunder_challenges', missionId: 'evc_distance' });
    const again = events.draw(userId, { eventId: 'event_thunder_challenges' });
    assert.equal(again.remainingDraws, 0);
    assert.equal(again.snapshot.events[0].wheel.prizes.filter(p => p.claimed).length, 1);
  } finally { store.close(); rmSync(dbPath, { force: true }); }
});

test('invalid event configs fail fast at service construction', async () => {
  const dbPath = join(mkdtempSync(join(tmpdir(), 'tr-events-')), 'events.sqlite');
  const store = new MissionStore(dbPath);
  try {
    const cases = [
      { ...testEvent, missions: [{ id: 'm', metric: 'psychic', target: 1, reward: { coin: 1 } }] },
      { ...testEvent, missions: [{ id: 'm', metric: 'score', target: 0, reward: { coin: 1 } }] },
      { ...testEvent, missions: [{ id: 'm', metric: 'score', target: 1, reward: { shard: 'shard_volt' } }] },
      { ...testEvent, missions: [{ id: 'm', metric: 'score', target: 1, reward: { gem: 1 } }] },
      { ...testEvent, missions: [{ id: 'm', metric: 'score', target: 1, reward: { draw: 0 } }] },
      { ...testEvent, missions: [{ id: 'm', metric: 'score', target: 1, reward: { draw: 1.5 } }] },
      { ...testEvent, missions: [] },
      // wheel：格子不足 / 重复 id / 非法奖励
      { ...testEvent, wheel: { prizes: [{ id: 'w1', reward: { coin: 1 } }] } },
      { ...testEvent, wheel: { prizes: [
        { id: 'w1', reward: { coin: 1 } }, { id: 'w1', reward: { key: 1 } },
      ] } },
      { ...testEvent, wheel: { prizes: [
        { id: 'w1', reward: { coin: 1 } }, { id: 'w2', reward: { gem: 1 } },
      ] } },
    ];
    for (const [index, bad] of cases.entries()) {
      assert.throws(() => new EventService({ store, content: { events: { items: [bad] } }, now: Date.now }),
        Error, `case ${index} must throw`);
    }
    // draft/非 missions 活动不进服务
    const service = new EventService({ store, content: { events: { items: [
      { ...testEvent, status: 'draft' },
      { ...testEvent, id: 'event_other_kind', kind: 'login' },
    ] } }, now: Date.now });
    const guest = store.transaction(() => { store.createUser('user-b', 0); return 'user-b'; });
    assert.equal(service.snapshot(guest).events.length, 0);
  } finally { store.close(); rmSync(dbPath, { force: true }); }
});

/** 与 apps/server/src/periods.mjs 同口径的北京周 id（测试本地复算，避免断言写死字符串） */
function getWeeklyId(timestamp) {
  const BEIJING = 8 * 3600000;
  const DAY = 86400000;
  const local = new Date(timestamp + BEIJING);
  const dayStart = Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate());
  const daysSinceMonday = (new Date(dayStart).getUTCDay() + 6) % 7;
  const weekStart = new Date(dayStart - daysSinceMonday * DAY);
  const pad = n => String(n).padStart(2, '0');
  return `${weekStart.getUTCFullYear()}-${pad(weekStart.getUTCMonth() + 1)}-${pad(weekStart.getUTCDate())}`;
}
