/**
 * 活动视图契约（从 views.ts 拆出，300 行预算；shopScene 拆分同款先例）。
 * 数据两路：本机签到（SignInState，signIn.js）+ 服务端长期活动（EventCardView，eventsScene
 * 由快照映射）；EventsActions 是两端视图共用的装配面，视图不碰存储/API。
 */
import type { SignInState } from './signIn.js';
import type { BuyResult } from './localEconomy.js';

/** 活动挑战单行进度（场景层由服务端快照映射；视图不碰存储/API） */
export interface EventMissionRowView {
  id: string;
  title: string;
  /** 奖励文案（如「金币 ×1500」「xx碎片 ×10」），场景层把配置 reward 摆成人话 */
  rewardText: string;
  target: number;
  progress: number;
  claimed: boolean;
  /** 领取受理中（乐观受理→回包）：按钮置灰防连点 */
  claiming: boolean;
}

/** 活动卡片（长期活动）：endsAt 为 null 表示长期有效；cycleText 描述轮换节奏（如「每周一刷新」） */
export interface EventCardView {
  id: string;
  name: string;
  endsAt: number | null;
  cycleText: string | null;
  missions: EventMissionRowView[];
  /** 奖池轮盘（无轮盘配置的活动为 null） */
  wheel: WheelView | null;
}

/** 轮盘单格视图：rewardText 已摆成人话；claimed=已被抽走（移出奖池，置灰）；grand=大奖格（视觉强调） */
export interface WheelPrizeView {
  id: string;
  rewardText: string;
  claimed: boolean;
  grand: boolean;
}

/** 轮盘视图：格子顺序即配置顺序（渲染按均分扇形摆放）；剩余次数 = total - used */
export interface WheelView {
  prizes: WheelPrizeView[];
  totalDraws: number;
  usedDraws: number;
}

/** 一次抽奖的结果（服务端事务提交后的既定结果）：场景层拿它驱动演出与重绘 */
export interface WheelDrawOutcome {
  eventId: string;
  prizeId: string;
  rewardText: string;
  remainingDraws: number;
}

/** 活动页动作：本机签到（同步）+ 服务端长期活动（异步领取，乐观受理由场景重绘收口） */
export interface EventsActions {
  onBack(): void;
  /** 登录签到视图（循环签到含轮次）；无进行中签到活动时 null */
  signInState(): SignInState | null;
  onClaimSignIn(): BuyResult;
  /** 服务端长期活动列表；未连接后端/无活动时为 []（视图据此回退纯签到布局） */
  events(): EventCardView[];
  /** 领取活动挑战奖励（服务端权威结算）；领取中/失败以返回 message 提示 */
  onClaimEventMission(eventId: string, missionId: string): Promise<BuyResult>;
  /** 轮盘抽奖（服务端事务内结算）：失败抛错/返回 message；成功返回既定结果驱动演出 */
  onDrawWheel(eventId: string): Promise<WheelDrawOutcome>;
  /** 与后端的同步状态文案（空串=正常）；展示在活动页顶部 */
  feedback(): string;
}
