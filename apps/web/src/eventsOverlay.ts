/**
 * 活动 DOM 页（Web 壳）：活动中心——本机循环签到「印章墙」+ 服务端长期挑战「任务卡」。
 * 状态/领取走 flow 层 actions（eventsScene 装配）：签到同步返回；挑战领取为乐观受理，
 * 回包后场景整页重绘（toast/状态行由场景携带），本文件不碰旧节点、不自行发请求。
 * 无任何活动时显示美化空态；后端不可达时 feedback 上状态行，签到照常可用（降级可用）。
 */
import type { GameContent } from '@tr/game/core/config/configTypes.js';
import type { EventCardView, EventsActions } from '@tr/game/flow/eventViews.js';
import { coastalIcon } from './coastalIcons.js';
import { mountMobilePage, pageHeader, pageLifecycle, uiButton, uiText } from './mobileUi.js';
import { buildWheelPicker } from './wheelPicker.js';
import './eventsOverlay.css';

const DAY_LABEL: Record<string, string> = { claimed: '✓', today: '今天', locked: '' };

/** 倒计时徽章文案：无结束时间＝长期有效；按自然日向上取整显示剩余天数 */
function countdownText(endsAt: number | null, now: number): string | null {
  if (endsAt === null) return '长期有效';
  const daysLeft = Math.ceil((endsAt - now) / 86400000);
  return daysLeft > 0 ? `剩余 ${daysLeft} 天` : '今日截止';
}

export function createEventsOverlay(content: GameContent, actions: EventsActions, _fonts: unknown): () => void {
  void content;
  const { root, frame } = mountMobilePage('活动', 'tr-events-overlay');
  const header = pageHeader('活动中心', 'EVENTS / 活动', actions.onBack);
  header.querySelector('button')!.setAttribute('aria-label', '返回上一页');
  frame.append(header);

  const feedback = uiText('p', '', 'events-feedback');
  feedback.setAttribute('aria-live', 'polite');
  frame.append(feedback);

  const list = uiText('div', '', 'events-list');
  frame.append(list);

  /** 签到印章墙：7 枚日章（今天高亮脉动、已领盖章），下方领取按钮；领取消息走页头 feedback 行 */
  function buildCheckin(list: HTMLElement): void {
    const state = actions.signInState();
    if (!state) return;
    const card = uiText('section', '', 'event-checkin ui-panel');
    const head = uiText('div', '', 'event-head');
    head.append(coastalIcon('event'));
    const titles = uiText('div', '', 'event-titles');
    titles.append(uiText('strong', state.name, 'event-name'));
    const meta = uiText('div', '', 'event-meta');
    meta.append(uiText('span', state.cycleText ?? '每日签到', 'event-cycle'));
    meta.append(uiText('span', '长期有效', 'event-badge is-forever'));
    titles.append(meta);
    head.append(titles);
    card.append(head);

    const grid = uiText('div', '', 'checkin-grid');
    for (const day of state.days) {
      const chip = uiText('div', '', `checkin-chip is-${day.status}`);
      chip.append(uiText('span', `第${day.day}天`, 'checkin-day'));
      chip.append(uiText('span', day.rewardText, 'checkin-reward'));
      chip.append(uiText('span', DAY_LABEL[day.status] ?? '', 'checkin-stamp'));
      grid.append(chip);
    }
    card.append(grid);

    const foot = uiText('div', '', 'event-foot');
    // 场景层领取后会整页重绘并带上 feedback（页头状态行），这里只派发、不自渲染
    const claim = uiButton(state.canClaim ? '领取今日签到' : '今天已领取',
      'events-claim ui-primary', () => {
        actions.onClaimSignIn();
      });
    claim.disabled = !state.canClaim;
    foot.append(claim);
    card.append(foot);
    list.append(card);
  }

  /** 挑战任务卡：横幅 + 进度条列表；可领取时按钮点亮（金色渐变 + 微光动效） */
  function buildEventCard(list: HTMLElement, card0: EventCardView, now: number): void {
    const card = uiText('section', '', 'event-card ui-panel');
    const head = uiText('div', '', 'event-head');
    head.append(coastalIcon('task'));
    const titles = uiText('div', '', 'event-titles');
    titles.append(uiText('strong', card0.name, 'event-name'));
    const meta = uiText('div', '', 'event-meta');
    if (card0.cycleText) meta.append(uiText('span', card0.cycleText, 'event-cycle'));
    const badgeText = countdownText(card0.endsAt, now);
    meta.append(uiText('span', badgeText ?? '长期有效',
      `event-badge ${card0.endsAt === null ? 'is-forever' : 'is-limited'}`));
    titles.append(meta);
    head.append(titles);
    card.append(head);

    const missions = uiText('div', '', 'mission-list');
    for (const m of card0.missions) {
      const row = uiText('div', '', `mission-row is-${m.claimed ? 'claimed' : m.claiming ? 'claiming' : 'open'}`);
      const top = uiText('div', '', 'mission-top');
      top.append(uiText('span', m.title, 'mission-title'));
      top.append(uiText('span', m.rewardText, 'mission-reward'));
      row.append(top);
      const bar = uiText('div', '', 'mission-bar');
      const percent = Math.min(100, Math.round((m.progress / Math.max(1, m.target)) * 100));
      const fill = uiText('div', '', 'mission-fill');
      fill.style.width = `${percent}%`;
      bar.append(fill);
      row.append(bar);
      const bottom = uiText('div', '', 'mission-bottom');
      bottom.append(uiText('span', `${m.progress} / ${m.target}`, 'mission-progress'));
      if (m.claimed) {
        bottom.append(uiText('span', '已领取 ✓', 'mission-state is-done'));
      } else if (m.claiming) {
        bottom.append(uiText('span', '正在领取…', 'mission-state'));
      } else if (percent >= 100) {
        const claim = uiButton('领抽奖券', 'mission-claim ui-primary', () => {
          void actions.onClaimEventMission(card0.id, m.id);
        });
        bottom.append(claim);
      } else {
        bottom.append(uiText('span', '进行中', 'mission-state'));
      }
      row.append(bottom);
      missions.append(row);
    }
    card.append(missions);
    // 奖池轮盘（独立组件，自带演出/弹窗生命周期；rewardText 文案「抽奖券 ×1」见 signIn 侧口径）
    if (card0.wheel) {
      const wheelHost = uiText('div', '', 'wheel-host');
      card.append(wheelHost);
      buildWheelPicker(wheelHost, card0, actions);
    }
    list.append(card);
  }

  function render(): void {
    const note = actions.feedback();
    feedback.textContent = note;
    feedback.classList.toggle('is-visible', note !== '');
    list.replaceChildren();
    const events = actions.events();
    const hasCheckin = actions.signInState() !== null;
    if (!hasCheckin && events.length === 0) {
      const empty = uiText('div', '', 'events-empty ui-panel');
      empty.append(coastalIcon('event'));
      empty.append(uiText('strong', '活动整备中', 'events-empty-title'));
      empty.append(uiText('p', note || '新的活动正在路上，先去跑道上一局吧', 'events-empty-text'));
      list.append(empty);
      return;
    }
    const now = Date.now();
    buildCheckin(list);
    for (const ev of events) buildEventCard(list, ev, now);
  }
  render();
  return pageLifecycle(root, actions.onBack);
}
