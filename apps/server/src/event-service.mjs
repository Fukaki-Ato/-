/**
 * 活动后端（kind=missions 型长期活动，审查线：与成就服务同构）：
 * 进度只来自服务端重放 RunnerSim 的 metrics（finishRun 事务内转发，本服务不自开事务）；
 * 领取权威结算：普通奖励入服务端钱包，draw 奖励发抽奖券（轮盘抽奖次数）。
 * 轮盘（event.wheel）：不放回抽取——draw 事务内随机选一个未获得格子、移出奖池、即时发货；
 * 抽奖次数 = 已领挑战的 draw 票数 − 已用次数，全部记账在本活动期次行内（随周周期刷新）。
 * 客户端经快照 rewardLedgerId/wallet 幂等导入（与任务/成就同一账本）。
 * 周期：cycle === 'weekly' → 北京时区周 id 每周一刷新；其余（含缺省）→ 'ever' 长期不重置。
 */
import { randomInt } from 'node:crypto';
import { getMissionPeriods } from './periods.mjs';
import { ApiError } from './errors.mjs';

// 与 mission-service SUPPORTED_METRICS 同源子集：score 语义为单局最佳（MAX），其余累加
const SUPPORTED_METRICS = new Set([
  'distanceM', 'coins', 'slides', 'runs', 'skillCasts', 'nearMiss', 'itemPickups', 'score',
]);

const validTarget = value => Number.isFinite(value) && value > 0;
const round2 = value => Math.round(value * 100) / 100;
/** 抽奖次数记账键（存 event_progress.progress_json） */
const DRAWS_TOTAL_KEY = '__wheel_draws_total';
const DRAWS_USED_KEY = '__wheel_draws_used';
const CLAIMED_PRIZE_PREFIX = 'wheel:';

function validateReward(eventId, missionId, reward) {
  if (!reward || typeof reward !== 'object' || Array.isArray(reward)) {
    throw new Error(`event ${eventId} mission ${missionId}: missing reward`);
  }
  for (const [kind, value] of Object.entries(reward)) {
    if (kind === 'draw') {
      if (!Number.isSafeInteger(value) || value <= 0) {
        throw new Error(`event ${eventId} mission ${missionId}: invalid draw reward`);
      }
    } else if (kind === 'shard') {
      if (typeof value !== 'string' || !/^[a-z][a-z0-9_]*:[1-9]\d*$/.test(value)) {
        throw new Error(`event ${eventId} mission ${missionId}: invalid shard reward`);
      }
    } else if (!['coin', 'key', 'diamond'].includes(kind) || !Number.isSafeInteger(value) || value < 0) {
      throw new Error(`event ${eventId} mission ${missionId}: invalid ${kind} reward`);
    }
  }
}

function validateWheel(eventId, wheel) {
  if (!wheel || !Array.isArray(wheel.prizes) || wheel.prizes.length < 2) {
    throw new Error(`event ${eventId}: wheel requires at least 2 prizes`);
  }
  const prizeIds = new Set();
  for (const prize of wheel.prizes) {
    if (typeof prize.id !== 'string' || prizeIds.has(prize.id)) {
      throw new Error(`event ${eventId}: invalid wheel prize id ${prize.id ?? '(missing id)'}`);
    }
    prizeIds.add(prize.id);
    validateReward(eventId, prize.id, prize.reward);
  }
}

function validateEventsConfig(events) {
  const eventIds = new Set();
  for (const ev of events) {
    if (eventIds.has(ev.id)) throw new Error(`duplicate event id: ${ev.id}`);
    eventIds.add(ev.id);
    if (!Array.isArray(ev.missions) || ev.missions.length === 0) throw new Error(`event ${ev.id} has no missions`);
    if (ev.wheel) validateWheel(ev.id, ev.wheel);
    const missionIds = new Set();
    for (const mission of ev.missions) {
      if (typeof mission.id !== 'string' || missionIds.has(mission.id)) {
        throw new Error(`invalid event mission id in ${ev.id}: ${mission.id ?? '(missing id)'}`);
      }
      missionIds.add(mission.id);
      if (!SUPPORTED_METRICS.has(mission.metric)) {
        throw new Error(`event ${ev.id} mission ${mission.id}: unsupported metric ${mission.metric}`);
      }
      if (!validTarget(mission.target)) throw new Error(`event ${ev.id} mission ${mission.id}: invalid target`);
      validateReward(ev.id, mission.id, mission.reward);
    }
  }
}

export class EventService {
  constructor({ store, content, now }) {
    this.store = store;
    this.now = now;
    this.events = (content.events?.items ?? []).filter(ev => ev.kind === 'missions' && ev.status === 'live');
    validateEventsConfig(this.events);
    this.byId = new Map(this.events.map(ev => [ev.id, ev]));
  }

  /** 周期 id：weekly → 北京时区周一刷新；否则 'ever'（长期累计，不随时间重置） */
  periodIdFor(ev, timestamp) {
    return ev.cycle === 'weekly' ? getMissionPeriods(timestamp).weekly.periodId : 'ever';
  }

  /** 局内指标入账。由 finishRun 在其事务内调用：本方法不得自开事务（BEGIN IMMEDIATE 不可嵌套）。 */
  applyRunMetrics(userId, metrics, finishedAt) {
    for (const ev of this.events) {
      const periodId = this.periodIdFor(ev, finishedAt ?? this.now());
      const data = this.store.ensureEventPeriod(userId, ev.id, periodId);
      const progress = { ...data.progress };
      for (const mission of ev.missions) {
        const delta = metrics?.[mission.metric];
        // 防伪口径与成就一致：脏值（负数/非有限）直接丢弃
        if (!Number.isFinite(delta) || delta < 0) continue;
        progress[mission.id] = mission.metric === 'score'
          ? Math.max(Number(progress[mission.id] ?? 0), delta)
          : Number(progress[mission.id] ?? 0) + delta;
      }
      this.store.saveEventPeriod(userId, ev.id, periodId, progress, data.claimed);
    }
  }

  /** 快照形状与任务/成就对齐：rewardLedgerId 同一持久身份、wallet 同一账本（累计奖励非余额）。 */
  snapshot(userId) {
    const now = this.now();
    return {
      serverTime: now,
      rewardLedgerId: userId,
      events: this.events.map(ev => {
        const periodId = this.periodIdFor(ev, now);
        const data = this.store.getEventPeriod(userId, ev.id, periodId) ?? { progress: {}, claimed: {} };
        return {
          id: ev.id,
          kind: ev.kind,
          name: { ...(ev.name ?? {}) },
          cycle: ev.cycle === 'weekly' ? 'weekly' : null,
          startsAt: typeof ev.window?.start === 'string' ? ev.window.start : null,
          endsAt: typeof ev.window?.end === 'string' ? ev.window.end : null,
          periodId,
          missions: ev.missions.map(mission => ({
            id: mission.id,
            title: typeof mission.title === 'string' ? mission.title : mission.id,
            metric: mission.metric,
            target: mission.target,
            progress: Math.min(mission.target, round2(Number(data.progress[mission.id] ?? 0))),
            claimed: data.claimed[mission.id] === true,
            reward: { ...mission.reward },
          })),
          wheel: ev.wheel ? this.wheelView(ev.wheel, data) : null,
        };
      }),
      wallet: this.store.getWallet(userId),
    };
  }

  /** 轮盘视图：8 格奖池（含已获得标记）+ 剩余抽奖次数 */
  wheelView(wheel, data) {
    const total = Number(data.progress[DRAWS_TOTAL_KEY] ?? 0);
    const used = Number(data.progress[DRAWS_USED_KEY] ?? 0);
    return {
      prizes: wheel.prizes.map(prize => ({
        id: prize.id,
        reward: { ...prize.reward },
        claimed: data.claimed[CLAIMED_PRIZE_PREFIX + prize.id] === true,
      })),
      totalDraws: total,
      usedDraws: used,
    };
  }

  /** 领取（成就 claim 同款事务形状）：定义存在 → 已领幂等跳过 → 进度达标（409）→ 记领 → 入账。 */
  claim(userId, { eventId, missionId }) {
    if (typeof eventId !== 'string' || typeof missionId !== 'string') {
      throw new ApiError(400, '领取请求必须包含有效的 eventId 与 missionId');
    }
    const ev = this.byId.get(eventId);
    if (!ev) throw new ApiError(404, '找不到该活动');
    const mission = ev.missions.find(entry => entry.id === missionId);
    if (!mission) throw new ApiError(404, '找不到该活动任务');
    const periodId = this.periodIdFor(ev, this.now());
    this.store.transaction(() => {
      const data = this.store.ensureEventPeriod(userId, ev.id, periodId);
      if (data.claimed[missionId] === true) return;
      if (Number(data.progress[missionId] ?? 0) < mission.target) {
        throw new ApiError(409, '挑战尚未完成，暂时不能领取奖励');
      }
      data.claimed[missionId] = true;
      // draw 奖励不发钱包：记入本活动期次的抽奖券累计（轮盘消费）
      if (ev.wheel && Number.isSafeInteger(mission.reward.draw)) {
        data.progress[DRAWS_TOTAL_KEY] = Number(data.progress[DRAWS_TOTAL_KEY] ?? 0) + mission.reward.draw;
      }
      for (const [kind, value] of Object.entries(mission.reward)) {
        if (kind === 'draw') continue;
        if (kind === 'shard') {
          const [item, amount] = value.split(':');
          this.store.addWallet(userId, item, Number(amount));
        } else {
          this.store.addWallet(userId, kind, value);
        }
      }
      this.store.saveEventPeriod(userId, ev.id, periodId, data.progress, data.claimed);
    });
    return this.snapshot(userId);
  }

  /** 轮盘抽奖（事务内权威结算）：次数校验 → 随机选未获得格 → 移出奖池 → 扣券 → 即时发货。
   *  结果在事务提交时已确定：客户端刷新/断线不丢奖、不重复扣券（演出只是展示既定结果）。 */
  draw(userId, { eventId }) {
    if (typeof eventId !== 'string') throw new ApiError(400, '抽奖请求必须包含有效的 eventId');
    const ev = this.byId.get(eventId);
    if (!ev?.wheel) throw new ApiError(404, '找不到该活动的抽奖轮盘');
    const periodId = this.periodIdFor(ev, this.now());
    let outcome = null;
    this.store.transaction(() => {
      const data = this.store.ensureEventPeriod(userId, ev.id, periodId);
      const total = Number(data.progress[DRAWS_TOTAL_KEY] ?? 0);
      const used = Number(data.progress[DRAWS_USED_KEY] ?? 0);
      if (total - used < 1) throw new ApiError(409, '抽奖次数不足，先去完成挑战领取抽奖券');
      const pool = ev.wheel.prizes.filter(prize => data.claimed[CLAIMED_PRIZE_PREFIX + prize.id] !== true);
      if (pool.length === 0) throw new ApiError(409, '本轮奖励已全部抽完，下周一再来看看');
      const prize = pool[randomInt(pool.length)];
      data.progress[DRAWS_USED_KEY] = used + 1;
      data.claimed[CLAIMED_PRIZE_PREFIX + prize.id] = true;
      this.store.saveEventPeriod(userId, ev.id, periodId, data.progress, data.claimed);
      for (const [kind, value] of Object.entries(prize.reward)) {
        if (kind === 'shard') {
          const [item, amount] = value.split(':');
          this.store.addWallet(userId, item, Number(amount));
        } else {
          this.store.addWallet(userId, kind, value);
        }
      }
      outcome = {
        prizeId: prize.id,
        reward: { ...prize.reward },
        remainingDraws: total - used - 1,
      };
    });
    return { ...outcome, snapshot: this.snapshot(userId) };
  }
}
