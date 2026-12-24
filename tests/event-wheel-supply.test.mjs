/** 雷霆挑战周奖池供给契约：真实 config/events.json 做满周任务可得券数 == 8 格奖池格数，单周期可抽空且周刷新不变。 */
import nodeTest from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const [major, minor] = process.versions.node.split('.').map(Number);
const sqliteSupported = major > 22 || (major === 22 && minor >= 13);
const test = sqliteSupported ? nodeTest : nodeTest.skip;
const { MissionStore } = sqliteSupported ? await import('../apps/server/src/store.mjs') : {};
const { EventService } = sqliteSupported ? await import('../apps/server/src/event-service.mjs') : {};

const rootDir = join(dirname(fileURLToPath(import.meta.url)), '..');
const eventsJson = JSON.parse(readFileSync(join(rootDir, 'config/events.json'), 'utf8'));
const challenge = eventsJson.items.find(ev => ev.id === 'event_thunder_challenges');

test('thunder challenge weekly ticket supply matches the 8-slot non-replenishing pool', () => {
  assert.ok(challenge, 'config/events.json provides event_thunder_challenges');
  assert.equal(challenge.cycle, 'weekly');
  assert.equal(challenge.wheel.prizes.length, 8, 'wheel keeps its designed 8-prize pool');
  for (const mission of challenge.missions) {
    assert.ok(Number.isInteger(mission.reward?.draw) && mission.reward.draw >= 1,
      `${mission.id} grants a positive integer number of draw tickets`);
  }
  const totalTickets = challenge.missions.reduce((sum, m) => sum + (m.reward.draw ?? 0), 0);
  assert.equal(totalTickets, challenge.wheel.prizes.length,
    'completing all weekly challenges supplies exactly enough tickets to clear the 8-slot pool');
});

test('full weekly completion clears all 8 unique prizes and resets cleanly on the next Beijing week', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'tr-wheel-supply-'));
  const store = new MissionStore(join(dir, 'events.sqlite'));
  t.after(() => { try { store.close(); } catch { /* already closed */ } rmSync(dir, { recursive: true, force: true }); });
  let nowMs = Date.parse('2026-12-21T12:00:00+08:00'); // 周一正午（北京时间）
  const events = new EventService({ store, content: { events: { items: [challenge] } }, now: () => nowMs });
  const userId = store.transaction(() => {
    store.createUser('user-wheel-supply', 0);
    return 'user-wheel-supply';
  });
  const metrics = Object.fromEntries(challenge.missions.map(m => [m.metric, m.target]));

  const completeWeek = () => {
    events.applyRunMetrics(userId, metrics, nowMs);
    for (const mission of challenge.missions) {
      events.claim(userId, { eventId: challenge.id, missionId: mission.id });
    }
    const wheel = events.snapshot(userId).events.find(e => e.id === challenge.id).wheel;
    assert.equal(wheel.totalDraws, challenge.wheel.prizes.length, 'all challenge tickets granted');
    assert.equal(wheel.usedDraws, 0);
  };
  const drawAll = () => {
    const seen = new Set();
    for (let i = 1; i <= challenge.wheel.prizes.length; i += 1) {
      const before = events.snapshot(userId).events.find(e => e.id === challenge.id).wheel;
      const claimedBefore = new Set(before.prizes.filter(p => p.claimed).map(p => p.id));
      const result = events.draw(userId, { eventId: challenge.id });
      const after = result.snapshot.events.find(e => e.id === challenge.id).wheel;
      const newlyClaimed = after.prizes.filter(p => p.claimed && !claimedBefore.has(p.id)).map(p => p.id);
      assert.equal(newlyClaimed.length, 1, `draw ${i} claims exactly one prize`);
      assert.equal(seen.has(newlyClaimed[0]), false, 'non-replenishing wheel never repeats a claimed prize');
      seen.add(newlyClaimed[0]);
      assert.equal(after.usedDraws, i);
      assert.equal(after.totalDraws, challenge.wheel.prizes.length);
    }
    assert.equal(seen.size, challenge.wheel.prizes.length, 'all 8 distinct pool slots drawn');
    assert.throws(() => events.draw(userId, { eventId: challenge.id }), error => error?.status === 409,
      'pool exhausted once all 8 prizes are drawn');
  };

  completeWeek();
  drawAll();

  nowMs += 7 * 24 * 60 * 60 * 1000; // 下周一：保留周账本刷新契约
  const nextWeek = events.snapshot(userId).events.find(e => e.id === challenge.id).wheel;
  assert.equal(nextWeek.totalDraws, 0, 'tickets still refresh on the weekly boundary');
  assert.equal(nextWeek.usedDraws, 0);
  assert.ok(nextWeek.prizes.every(p => !p.claimed), 'weekly prize pool resets');

  completeWeek();
  drawAll();
});
