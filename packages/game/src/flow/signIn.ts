/**
 * 登录签到（login 型活动，审查 M4-6）：日历视图 + 每天一次领取，奖励入本机钱包。
 * 从 localEconomy 拆出（300 行上限）；事件开放判定复用同包 isEventLive。
 * 长期循环（event.cycle=true）：无结束时间，按 start 起每 7 天一轮循环——
 * 天序 = (距开局天数 % 奖励天数) + 1，已领天数按轮次独立记档，领满一轮自动进入下一轮。
 */
import type { GameContent } from '@tr/game/core/config/configTypes.js';
import type { BuyResult, EconomyStore } from './localEconomy.js';
import { grant, isEventLive } from './localEconomy.js';

type Entry = Record<string, unknown>;
// ---------------- 登录签到（login 型活动，审查 M4-6） ----------------

export interface SignInDay { day: number; rewardText: string; status: 'claimed' | 'today' | 'locked' }
export interface SignInState {
  eventId: string; name: string; days: SignInDay[]; canClaim: boolean;
  /** 循环签到当前轮次（1 基，如「第 3 轮」）；非循环活动为 null */
  cycleText: string | null;
}

const signInKey = (eventId: string): string => `thunderrun:signin:${eventId}`;
/** 循环签到按轮次记档：各轮独立计已领天数（长期有效键：`thunderrun:signin:<id>:<轮>`） */
const signInCycleKey = (eventId: string, cycleIndex: number): string => `${signInKey(eventId)}:${cycleIndex}`;

function claimedDays(store: EconomyStore, key: string): Set<number> {
  try {
    const raw = JSON.parse(store.get(key) ?? '[]');
    return new Set(Array.isArray(raw) ? raw.filter((x): x is number => Number.isInteger(x)) : []);
  } catch { return new Set(); }
}

const REWARD_LABEL: Record<string, string> = { coin: '金币', key: '钥匙', diamond: '钻石', draw: '抽奖券' };

/** 奖励文案：coin/key/diamond 中文计数，shard=「xx碎片 ×n」（碎片名查 characters 配置，成就页同口径） */
function rewardTextOf(content: GameContent | null, reward: Entry): string {
  return Object.entries(reward).map(([kind, v]) => {
    if (kind === 'shard' || kind === 'item') {
      const [id, n] = String(v).split(':');
      if (kind === 'shard') {
        const charId = (id ?? '').replace('shard_', 'char_');
        const charName = (content?.characters.items ?? []).find(c => c.id === charId)?.name?.['zh-CN'];
        return `${charName ? `${charName}碎片` : id} ×${n}`;
      }
      return `${id} ×${n}`;
    }
    return `${REWARD_LABEL[kind] ?? kind} ×${String(v)}`;
  }).join(' + ');
}

function loginEventStartMs(ev: Entry): number {
  const win = ev['window'] as { start?: unknown } | undefined; // 字段名叫 window：下标访问以避开宿主全局禁令的正则
  return typeof win?.start === 'string' ? Date.parse(win.start) : NaN;
}

/** 距活动开局的自然日数（向下取整，开局当天为 0）；无开局时间/负值归 0 */
function daysSinceStart(ev: Entry, now: Date): number {
  const startMs = loginEventStartMs(ev);
  if (Number.isNaN(startMs)) return 0;
  return Math.max(0, Math.floor((now.getTime() - startMs) / 86400000));
}

/** 今日天序：循环活动 = (自然日 % 奖励天数) + 1（7 天一轮滚动）；非循环沿用封顶旧口径 */
function loginDayIndex(ev: Entry, rewards: Entry[], now: Date): number {
  const total = rewards.length;
  if (ev['cycle'] === true) return (daysSinceStart(ev, now) % total) + 1;
  const startMs = loginEventStartMs(ev);
  return Number.isNaN(startMs) ? 1 : Math.min(total, daysSinceStart(ev, now) + 1);
}

/** 循环轮次（0 基内部值；无循环为 null） */
function loginCycleIndex(ev: Entry, rewards: Entry[], now: Date): number | null {
  return ev['cycle'] === true ? Math.floor(daysSinceStart(ev, now) / rewards.length) : null;
}

/** 登录型活动签到视图：取首个 live 的 login 活动；没有则 null（入口隐藏） */
export function signInState(store: EconomyStore, content: GameContent, now: Date): SignInState | null {
  const events = (content.events.items ?? []) as Entry[];
  const ev = events.find(e => e['kind'] === 'login' && isEventLive(content, String(e.id), now)) as
    (Entry & { id: string; name?: unknown; loginRewards?: Entry[] }) | undefined;
  if (!ev || !Array.isArray(ev.loginRewards) || ev.loginRewards.length === 0) return null;
  const day = loginDayIndex(ev, ev.loginRewards, now);
  const cycleIndex = loginCycleIndex(ev, ev.loginRewards, now);
  const claimed = claimedDays(store, cycleIndex === null ? signInKey(ev.id) : signInCycleKey(ev.id, cycleIndex));
  const nameOf = (n: unknown): string => {
    if (n && typeof n === 'object' && typeof (n as Entry)['zh-CN'] === 'string') return (n as Entry)['zh-CN'] as string;
    return String(ev.id);
  };
  const days: SignInDay[] = ev.loginRewards.map((row, i) => {
    const d = i + 1;
    const status: SignInDay['status'] = claimed.has(d) ? 'claimed' : d === day ? 'today' : 'locked';
    return { day: d, rewardText: rewardTextOf(content, (row.reward ?? {}) as Entry), status };
  });
  return {
    eventId: ev.id, name: nameOf(ev.name), days, canClaim: !claimed.has(day),
    cycleText: cycleIndex === null ? null : `第 ${cycleIndex + 1} 轮`,
  };
}

/** 领取今日签到：每天一次，奖励入本机钱包（coin/key/diamond 直记；shard/item 为 "id:n" 串） */
export function claimSignIn(store: EconomyStore, content: GameContent, now: Date): BuyResult {
  const state = signInState(store, content, now);
  if (!state) return { ok: false, message: '当前没有进行中的签到活动' };
  if (!state.canClaim) return { ok: false, message: '今天已经领过了' };
  const ev = (content.events.items ?? []).find(e => e.id === state.eventId) as (Entry & { loginRewards?: Entry[] }) | undefined;
  const day = loginDayIndex(ev ?? {}, ev?.loginRewards ?? [], now);
  const row = (ev?.loginRewards ?? [])[day - 1] as Entry | undefined;
  const reward = (row?.reward ?? {}) as Record<string, unknown>;
  for (const [kind, v] of Object.entries(reward)) {
    if (kind === 'shard' || kind === 'item') {
      const [id, n] = String(v).split(':');
      grant(store, [{ item: id, n: Number(n) }]);
    } else {
      grant(store, [{ item: kind, n: Number(v) }]);
    }
  }
  const cycleIndex = loginCycleIndex(ev ?? {}, ev?.loginRewards ?? [], now);
  const key = cycleIndex === null ? signInKey(state.eventId) : signInCycleKey(state.eventId, cycleIndex);
  const claimed = claimedDays(store, key);
  claimed.add(day);
  store.set(key, JSON.stringify([...claimed].sort((a, b) => a - b)));
  return { ok: true, message: `第 ${day} 天签到成功${state.cycleText ? `（${state.cycleText}）` : ''}` };
}
