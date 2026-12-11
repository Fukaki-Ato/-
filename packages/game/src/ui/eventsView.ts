/**
 * 活动页（canvas 版，overlayViews 装配；web DOM 版在 apps/web eventsOverlay）。
 * 两段内容：本机签到日历（长期循环含轮次）+ 服务端长期活动挑战列表（进度条 + 领取）。
 * 状态数据经 actions 注入（flow/eventsScene 装配），本文件只摆放与派发（审查 M4-6 同口径）。
 */
import { Box, Button, Label, type UiView } from '@tr/framework/ui/index.js';
import type { UiHost } from '@tr/framework/ui/host.js';
import type { GameContent } from '@tr/game/core/config/configTypes.js';
import type { EventsActions } from '../flow/eventViews.js';

const DAY_STATE: Record<string, string> = { claimed: '已领取', today: '今天', locked: '未开放' };

export function buildEventsPage(host: UiHost, content: GameContent, actions: EventsActions): { view: UiView } {
  void content; // 活动数据经 actions 注入（mainFlow 闭包持有 content），参数保留稳定装配签名
  const c = host.theme.colors;
  const view = host.makeView();
  const list = new Box({ direction: 'column', gap: 6, flex: 1, align: 'stretch' });
  const hint = new Label({ text: '', fontSizePx: 12, color: c.muted, align: 'center' });

  function update(): void {
    for (const old of [...list.children]) list.remove(old);
    const state = actions.signInState();
    const events = actions.events();
    const feedback = actions.feedback();
    if (!state && events.length === 0) {
      list.add(new Label({
        text: feedback || '当前没有进行中的活动，先来跑一局吧',
        fontSizePx: 14, color: c.muted, align: 'center',
      }));
      return;
    }
    if (feedback) list.add(new Label({ text: feedback, fontSizePx: 12, color: c.muted, align: 'center' }));
    if (state) {
      list.add(new Label({
        text: `${state.name}${state.cycleText ? ` · ${state.cycleText}` : ''}`,
        fontSizePx: 18, color: c.neon, align: 'center',
      }));
      for (const day of state.days) {
        list.add(new Box({ direction: 'row', align: 'center', gap: 8, background: 'card', padding: 6 }, [
          new Label({ text: `第 ${day.day} 天`, fontSizePx: 13, color: c.text }),
          new Label({ text: day.rewardText, fontSizePx: 13, color: c.gold }),
          new Box({ flex: 1, height: 0 }),
          new Label({
            text: DAY_STATE[day.status] ?? '',
            fontSizePx: 12, color: day.status === 'today' ? c.neon : c.muted,
          }),
        ]));
      }
    }
    for (const ev of events) {
      list.add(new Label({
        text: `${ev.name}${ev.cycleText ? ` · ${ev.cycleText}` : ''}${ev.endsAt === null ? ' · 长期有效' : ''}`,
        fontSizePx: 16, color: c.neon,
      }));
      for (const m of ev.missions) {
        const percent = Math.min(100, Math.round((m.progress / Math.max(1, m.target)) * 100));
        list.add(new Box({ direction: 'row', align: 'center', gap: 8, background: 'card', padding: 6 }, [
          new Label({ text: m.title, fontSizePx: 12, color: c.text }),
          new Label({ text: `${percent}%`, fontSizePx: 12, color: c.neon }),
          new Label({ text: m.rewardText, fontSizePx: 12, color: c.gold }),
          new Box({ flex: 1, height: 0 }),
          new Label({
            text: m.claimed ? '已领取' : m.claiming ? '领取中…' : percent >= 100 ? '可领取' : '',
            fontSizePx: 12, color: percent >= 100 && !m.claimed ? c.gold : c.muted,
          }),
          percent >= 100 && !m.claimed ? new Button({
            label: '领券', fontSizePx: 12,
            padding: { top: 4, bottom: 4, left: 8, right: 8 },
            onClick: () => { void actions.onClaimEventMission(ev.id, m.id).then(() => undefined); },
          }) : new Box({ height: 0, width: 0 }),
        ]));
      }
      // 轮盘（canvas 降级口径）：无旋转演出，抽奖直接结算并 toast 结果
      const wheel = ev.wheel;
      if (wheel) {
        const remaining = wheel.totalDraws - wheel.usedDraws;
        const claimedCount = wheel.prizes.filter(p => p.claimed).length;
        list.add(new Box({ direction: 'row', align: 'center', gap: 8, background: 'card', padding: 6 }, [
          new Label({ text: '挑战奖池轮盘', fontSizePx: 13, color: c.text }),
          new Label({ text: `已抽走 ${claimedCount}/${wheel.prizes.length}`, fontSizePx: 12, color: c.muted }),
          new Box({ flex: 1, height: 0 }),
          new Label({ text: `剩 ${remaining} 券`, fontSizePx: 12, color: remaining > 0 ? c.gold : c.muted }),
          remaining > 0 ? new Button({
            label: '抽奖', fontSizePx: 12,
            padding: { top: 4, bottom: 4, left: 8, right: 8 },
            onClick: () => {
              void actions.onDrawWheel(ev.id).then(outcome => {
                hint.setText(`抽中：${outcome.rewardText}，已存入本机钱包`);
                update();
              }).catch((error: Error) => { hint.setText(error.message); });
            },
          }) : new Box({ height: 0, width: 0 }),
        ]));
      }
    }
  }
  update();

  view.add(new Box(
    { direction: 'column', align: 'center', flex: 1, padding: 12 },
    [new Box(
      { direction: 'column', width: { percent: 100 }, maxWidth: 720, flex: 1, gap: 10,
        padding: { top: 14, bottom: 14, left: 14, right: 14 }, background: 'panel' },
      [
        new Box({ direction: 'row', align: 'center', gap: 12 }, [
          new Button({ label: '返回', fontSizePx: 13, padding: { top: 6, bottom: 6, left: 10, right: 10 }, onClick: actions.onBack }),
          new Label({ text: '活动', fontSizePx: 22, color: c.neon }),
        ]),
        list,
        hint,
        ...(actions.signInState() ? [new Button({
          label: '领取今日签到', fontSizePx: 14,
          padding: { top: 8, bottom: 8, left: 14, right: 14 },
          // 场景层领取后整页重装并经 feedback() 显示结果，这里只派发、不写旧实例节点
          onClick: () => { actions.onClaimSignIn(); },
        })] : []),
      ],
    )],
  ));
  return { view };
}
