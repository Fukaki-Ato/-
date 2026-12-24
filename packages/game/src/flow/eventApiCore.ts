/**
 * 活动 API 客户端核心（平台中立）：请求/错误语义与 achievementApiCore 同构，会话不自建——
 * 与任务 API 共用同一游客 cookie 会话（构造器注入 session.ensureConnected）。401 时复位共享
 * 会话（session.invalidateSession?）、网络失败一律上抛，页面回退本地签到。
 * onSnapshot 回调供壳层把快照钱包导入本机（web 侧=wallet.syncRewards，按 rewardLedgerId 幂等）。
 */
import type { I18n } from '../core/config/configTypes.js';
import type { MissionTransport } from './missionApiCore.js';

/** 单条活动挑战的服务端进度（event-service.mjs snapshot()） */
export interface EventMissionSnapshot {
  id: string;
  title: string;
  metric: string;
  target: number;
  progress: number;
  claimed: boolean;
  reward: Record<string, string | number>;
}

/** 轮盘单格（不放回奖池）：claimed=已被抽走（移出奖池） */
export interface WheelPrizeSnapshot {
  id: string;
  reward: Record<string, string | number>;
  claimed: boolean;
}

/** 活动轮盘：奖池格子 + 抽奖次数（total=已领券累计，used=已用） */
export interface WheelSnapshot {
  prizes: WheelPrizeSnapshot[];
  totalDraws: number;
  usedDraws: number;
}

/** 一次抽奖的服务端结果（事务提交后的既定结果，演出只是展示） */
export interface WheelDrawResult {
  prizeId: string;
  reward: Record<string, string | number>;
  remainingDraws: number;
  snapshot: EventSnapshot;
}

/** 一个长期活动的服务端快照：endsAt 为 null 表示长期有效（不随时间关闭） */
export interface EventSnapshotEvent {
  id: string;
  kind: string;
  name: I18n;
  cycle: 'weekly' | null;
  startsAt: string | null;
  endsAt: string | null;
  periodId: string;
  missions: EventMissionSnapshot[];
  wheel: WheelSnapshot | null;
}

/** 服务端活动快照（event-service.mjs snapshot()）；rewardLedgerId/wallet 与任务快照同一账本 */
export interface EventSnapshot {
  serverTime: number;
  rewardLedgerId: string;
  events: EventSnapshotEvent[];
  wallet: Record<string, number>;
}

/** 场景依赖的最小 API 面（web=EventApiCore 子类；测试可注入假实现） */
export interface EventApiLike {
  load(): Promise<EventSnapshot>;
  claim(eventId: string, missionId: string): Promise<EventSnapshot>;
  /** 轮盘抽奖：服务端事务内结算，返回既定结果 + 最新快照 */
  draw(eventId: string): Promise<WheelDrawResult>;
}

/** 会话面：与 MissionApiCore.ensureConnected 同形（共享游客会话，不自建） */
export interface EventSession {
  ensureConnected(): Promise<void>;
  /** 会话失效复位（可选）：401 自愈与任务 API 对齐，缺省实现无从复位则跳过 */
  invalidateSession?(): void;
}

export class EventApiCore implements EventApiLike {
  constructor(
    private readonly transport: MissionTransport,
    private readonly session: EventSession,
    private readonly onSnapshot?: (snapshot: EventSnapshot) => void,
  ) {}

  async load(): Promise<EventSnapshot> {
    await this.session.ensureConnected();
    return this.request('', 'GET');
  }

  async claim(eventId: string, missionId: string): Promise<EventSnapshot> {
    await this.session.ensureConnected();
    return this.request('/claim', 'POST', { eventId, missionId });
  }

  async draw(eventId: string): Promise<WheelDrawResult> {
    await this.session.ensureConnected();
    const result = await this.requestRaw('/draw', 'POST', { eventId }) as WheelDrawResult;
    // 抽奖响应的钱包变化藏在 result.snapshot：同样按账本幂等导入（漏传只会延迟入账）
    this.onSnapshot?.(result.snapshot);
    return result;
  }

  /** 传输与错误语义收口（401 自愈/网络失败上抛/无效数据拒收）；响应形状由各包装自行解释 */
  private async requestRaw(path: string, method: 'GET' | 'POST', body?: unknown): Promise<unknown> {
    let status = 0;
    let data: unknown = null;
    try {
      ({ status, data } = await this.transport.request(path, method, body));
    } catch {
      throw new Error('活动服务暂时不可用，请稍后重试');
    }
    if (status >= 400) {
      if (status === 401) this.session.invalidateSession?.(); // 共享会话服务端失效：复位缓存，下次请求重连（任务 API 同款）
      throw Object.assign(new Error((data as { error?: string } | null)?.error ?? '活动服务暂时不可用，请稍后重试'), { status });
    }
    if (!data || typeof data !== 'object') throw new Error('活动服务返回无效数据');
    return data;
  }

  private async request(path: string, method: 'GET' | 'POST', body?: unknown): Promise<EventSnapshot> {
    const snapshot = await this.requestRaw(path, method, body) as EventSnapshot;
    this.onSnapshot?.(snapshot);
    return snapshot;
  }
}
