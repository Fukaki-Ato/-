/** 循环签到（长期活动 event_checkin_forever 口径）：轮次推进、按轮记档、非循环旧口径不变。 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { signInState, claimSignIn } from '@tr/game/flow/signIn.js';
import { walletBalance, COINS_KEY, DIAMOND_KEY } from '@tr/game/flow/localEconomy.js';

function fixture(initial = {}) {
  const data = new Map(Object.entries(initial));
  return { data, store: { get: key => data.get(key) ?? null, set: (key, value) => data.set(key, value), remove: key => data.delete(key) } };
}

const startIso = '2026-11-09T00:00:00+08:00';
const at = (dayOffset, hour = 12) => new Date(Date.parse(startIso) + dayOffset * 86400000 + hour * 3600000 - 8 * 3600000);
const cycleEvent = {
  id: 'event_checkin_forever', kind: 'login', status: 'live', cycle: true,
  name: { 'zh-CN': '常驻签到' }, window: { start: startIso },
  loginRewards: [
    { day: 1, reward: { coin: 800 } },
    { day: 2, reward: { diamond: 15 } },
    { day: 3, reward: { coin: 1200 } },
  ],
};
const legacyEvent = {
  id: 'event_week_login_nov', kind: 'login', status: 'live',
  name: { 'zh-CN': '十一月签到周' }, window: { start: startIso, end: '2026-11-15T23:59:59+08:00' },
  loginRewards: [
    { day: 1, reward: { coin: 500 } },
    { day: 2, reward: { coin: 700 } },
  ],
};
const content = { events: { items: [cycleEvent, legacyEvent] } };

test('cycle sign-in rotates weekly: round 2 restarts at day 1 with a fresh claim ledger', () => {
  const { data, store } = fixture();
  // 第 1 轮第 1 天：可领；领取后当天不可再领
  const day0 = signInState(store, content, at(0));
  assert.equal(day0.cycleText, '第 1 轮');
  assert.equal(day0.canClaim, true);
  assert.equal(day0.days[0].status, 'today');
  assert.match(day0.days[0].rewardText, /金币/);
  const claim = claimSignIn(store, content, at(0));
  assert.equal(claim.ok, true);
  assert.equal(walletBalance(store, 'coin'), 800);
  assert.equal(signInState(store, content, at(0)).canClaim, false);
  // 第 1 轮第 3 天（day=3 可领第 3 天奖励）→ 轮次仍 1
  assert.equal(signInState(store, content, at(2)).cycleText, '第 1 轮');
  // 第 2 轮第 1 天（第 4 个自然日 = 3 天一轮后的新一轮）：day 回到 1、可重新领取，第 1 轮的记档不串轮
  const round2 = signInState(store, content, at(3));
  assert.equal(round2.cycleText, '第 2 轮');
  assert.equal(round2.canClaim, true);
  assert.equal(round2.days[0].status, 'today');
  const claim2 = claimSignIn(store, content, at(3));
  assert.equal(claim2.ok, true);
  assert.equal(walletBalance(store, 'coin'), 1600);
  assert.equal(data.get('thunderrun:signin:event_checkin_forever:0'), '[1]');
  assert.equal(data.get('thunderrun:signin:event_checkin_forever:1'), '[1]');
});

test('cycle sign-in rewards land in the right wallets (diamond path)', () => {
  const { data, store } = fixture();
  assert.equal(claimSignIn(store, content, at(1)).ok, true);
  assert.equal(walletBalance(store, 'diamond'), 15);
  assert.equal(data.has(COINS_KEY), false, '金币未入账（本笔只发钻石）');
  assert.equal(data.get(DIAMOND_KEY), '15', '钻石落在 wallets 通用键');
});

test('legacy (non-cycle) sign-in keeps the capped-day semantics and shared ledger', () => {
  const { store } = fixture();
  const onlyLegacy = { events: { items: [legacyEvent] } };
  // 第 3 个自然日：非循环活动 day 封顶在奖励数 2 → 第 2 天
  const state = signInState(store, onlyLegacy, at(2));
  assert.equal(state.cycleText, null);
  assert.equal(state.days[1].status, 'today');
  assert.equal(claimSignIn(store, onlyLegacy, at(2)).message.includes('第 2 天'), true);
  assert.equal(signInState(store, onlyLegacy, at(2)).days[1].status, 'claimed');
});
