/**
 * 活动场景（大厅「活动」进入，settingsScene 同式装配）：本机签到 + 服务端长期活动两路数据。
 * 签到状态/领取在 signIn（本机经济层，循环签到长期有效）；长期活动快照/领取走 eventsApi
 * （服务端权威，进度由 finishRun 随跑局事务入账，领取发服务端钱包经快照同步回本机）。
 * 装配模式与 achievementsScene 同构：代次守卫（离开页面后 load/claim 不再渲染）、
 * 乐观受理重绘（claiming 置灰防连点）、状态文案随整页重绘携带；两端视图共用同一 actions。
 * 铁律同 flow：零 DOM——页面渲染经注入的 GameViews.renderEvents。
 */
import type { SceneDef } from '@tr/game/core/scene/sceneMachine.js';
import type { GameContent } from '@tr/game/core/config/configTypes.js';
import type { PlatformAdapter } from '@tr/framework/platform/platformAdapter.js';
import type { EventCardView, EventMissionRowView } from './eventViews.js';
import type { WheelDrawOutcome } from './eventViews.js';
import type { GameViews } from './views.js';
import type { EventApiLike, EventSnapshot } from './eventApiCore.js';
import { claimSignIn, signInState } from './signIn.js';

type Entry = Record<string, unknown>;

/** 奖励文案：coin/key/diamond 直接计数，shard=「xx碎片 ×n」（碎片名查 characters 配置，成就页同口径）；draw=抽奖券 */
function rewardText(content: GameContent, reward: Entry): string {
  const parts: string[] = [];
  for (const [kind, value] of Object.entries(reward)) {
    if (kind === 'draw') parts.push(`抽奖券 ×${value}`);
    else if (kind === 'shard' && typeof value === 'string') {
      const [id, n] = value.split(':');
      const charId = (id ?? '').replace('shard_', 'char_');
      const charName = (content.characters.items ?? []).find(c => c.id === charId)?.name?.['zh-CN'];
      parts.push(`${charName ? `${charName}碎片` : id} ×${n}`);
    } else if (kind === 'coin') parts.push(`金币 ×${value}`);
    else if (kind === 'key') parts.push(`钥匙 ×${value}`);
    else if (kind === 'diamond') parts.push(`钻石 ×${value}`);
  }
  return parts.join(' · ');
}

/** 服务端快照 → 活动卡片视图（endsAt 解析成毫秒，缺失=长期有效） */
function toCardViews(content: GameContent, snapshot: EventSnapshot): EventCardView[] {
  return snapshot.events.map(ev => ({
    id: ev.id,
    name: ev.name?.['zh-CN'] ?? ev.id,
    endsAt: ev.endsAt ? Date.parse(ev.endsAt) || null : null,
    cycleText: ev.cycle === 'weekly' ? '每周一刷新' : null,
    missions: ev.missions.map((m): EventMissionRowView => ({
      id: m.id,
      title: m.title,
      rewardText: rewardText(content, m.reward),
      target: m.target,
      progress: m.progress,
      claimed: m.claimed,
      claiming: false,
    })),
    wheel: ev.wheel ? {
      prizes: ev.wheel.prizes.map(p => ({
        id: p.id,
        rewardText: rewardText(content, p.reward),
        claimed: p.claimed,
        // 大奖格（珊瑚强调）：金币满 1500 或钻石满 30
        grand: Number(p.reward.coin) >= 1500 || Number(p.reward.diamond) >= 30,
      })),
      totalDraws: ev.wheel.totalDraws,
      usedDraws: ev.wheel.usedDraws,
    } : null,
  }));
}

export interface EventsSceneDeps {
  adapter: Pick<PlatformAdapter, 'storage'>;
  views: GameViews;
  /** 当前配置（boot 后才非空；未加载＝直接回大厅） */
  content(): GameContent | null;
  goSelect(): void;
  /** 服务端长期活动 API（web 壳注入）；缺省＝只显示本机签到（wx 侧接通前降级可用） */
  eventsApi?: EventApiLike;
}

export function createEventsScene(d: EventsSceneDeps): SceneDef {
  /** 代次守卫（achievementsScene 同式）：onEnter/onExit 递增——已离开页面的 load/claim 不再渲染 */
  let gen = 0;
  let snapshot: EventSnapshot | null = null;
  return {
    onEnter: () => {
      const content = d.content();
      const renderEvents = d.views.renderEvents;
      if (!content || !renderEvents) { d.goSelect(); return; }
      const ticket = ++gen;
      snapshot = null;
      let feedback = '';
      const claiming = new Set<string>(); // 受理中的 eventId:missionId：回包前防连点（服务端幂等，重复 POST 仍属冗余）
      const withClaiming = (cards: EventCardView[]): EventCardView[] => cards.map(card => ({
        ...card,
        missions: card.missions.map(m => ({ ...m, claiming: claiming.has(`${card.id}:${m.id}`) })),
      }));
      const render = (): void => {
        if (ticket !== gen) return;
        renderEvents(content, {
          onBack: () => d.goSelect(),
          signInState: () => signInState(d.adapter.storage, content, new Date()),
          onClaimSignIn: () => {
            const result = claimSignIn(d.adapter.storage, content, new Date());
            // 领取结果上 feedback 状态行（DOM 端整页重装会重建组件闭包，消息必须归场景层）
            feedback = result.message;
            render();
            return result;
          },
          events: () => snapshot ? withClaiming(toCardViews(content, snapshot)) : [],
          onClaimEventMission: (eventId, missionId) => claim(eventId, missionId),
          onDrawWheel: (eventId) => drawWheel(eventId),
          feedback: () => feedback,
        });
      };
      const claim = async (eventId: string, missionId: string) => {
        const key = `${eventId}:${missionId}`;
        if (!d.eventsApi) return { ok: false, message: '活动服务未连接' };
        if (claiming.has(key)) return { ok: false, message: '正在领取奖励…' };
        claiming.add(key);
        feedback = '正在领取奖励…';
        render(); // 乐观受理即重绘：按钮置灰（claiming）+ 提示上状态行
        try {
          snapshot = await d.eventsApi.claim(eventId, missionId);
          feedback = '';
          render();
          d.views.toast?.('抽奖券已到账，去轮盘抽一把');
          const mission = snapshot.events.flatMap(ev => ev.missions).find(m => m.id === missionId);
          return { ok: true, message: mission ? `领取成功：${rewardText(content, mission.reward)}` : '领取成功' };
        } catch (error) {
          // 领取失败：以旧快照重绘，状态复位为可领取，原因上状态行
          feedback = error instanceof Error ? error.message : String(error);
          render();
          return { ok: false, message: feedback };
        } finally {
          claiming.delete(key);
        }
      };
      /** 轮盘抽奖：服务端先结算（事务内扣券/选格/发货），成功返回既定结果供前端播放演出；
       *  drawing 期间 onDrawWheel 直接拒绝（防连点重复扣券），回包后快照/重绘由调用方驱动。 */
      let drawing = false;
      const drawWheel = async (eventId: string): Promise<WheelDrawOutcome> => {
        if (!d.eventsApi) throw new Error('活动服务未连接');
        if (drawing) throw new Error('轮盘正在转动，请稍候');
        drawing = true;
        try {
          const result = await d.eventsApi.draw(eventId);
          snapshot = result.snapshot;
          feedback = '';
          const prize = result.snapshot.events.flatMap(ev => ev.wheel ? ev.wheel.prizes : [])
            .find(p => p.id === result.prizeId);
          return {
            eventId,
            prizeId: result.prizeId,
            rewardText: prize ? rewardText(content, prize.reward) : '',
            remainingDraws: result.remainingDraws,
          };
        } finally {
          drawing = false;
        }
      };
      render();
      void d.eventsApi?.load().then(snap => {
        if (ticket === gen) { snapshot = snap; feedback = ''; render(); }
      }).catch((error: Error) => {
        // 失败不吞：真实原因上状态行，签到等本机内容不受影响
        if (ticket === gen) { feedback = error.message; render(); }
      });
    },
    onExit() { gen++; },
  };
}
