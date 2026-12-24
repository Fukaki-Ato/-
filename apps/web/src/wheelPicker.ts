/**
 * 挑战奖池轮盘（Web DOM 版）：8 格奖池不放回抽取，完成挑战得抽奖券。
 * 视觉方向「海岛市集手绘木轮盘」：焦糖木环 + 金珠灯 + 双色交替交替扇格 + 大奖格珊瑚强调；
 * 指针/中心钮/结果弹窗同套配色。过程即玩法（oil-ui play 口径）：点击中心 → 服务端先结算
 * （扣券/选格/发货，事务提交即既定）→ 轮盘播 5 圈减速演出对准结果格 → 格子移出奖池（置灰盖章）
 * → 结果弹窗确认入账。演出期间锁定按钮防重复扣费；减少动态效果时跳过旋转直接出结果。
 */
import type { EventsActions, EventCardView, WheelDrawOutcome } from '@tr/game/flow/eventViews.js';
import { coastalIcon } from './coastalIcons.js';
import { uiButton, uiText } from './mobileUi.js';
import './wheelPicker.css';

const SVG_NS = 'http://www.w3.org/2000/svg';
/** 扇形双色的交替扇面（奶油/浅珊瑚），大奖格单用珊瑚强调 */
const SEGMENT_ALT = ['is-cream', 'is-peach'];
const SEGMENT_GRAND = 'is-grand';
/** 旋转演出：整圈数与减速曲线时长（play 口径允许长演出；reduced-motion 下跳过） */
const SPIN_TURNS = 5;
const SPIN_MS = 4400;
const SVG_R = 100;

/** SVG path：第 i 格扇形（圆心 100,100，半径 86） */
function segmentPath(index: number, total: number): string {
  const arc = (Math.PI * 2) / total;
  const start = index * arc - Math.PI / 2;
  const end = start + arc;
  const r = 86;
  const x1 = SVG_R + r * Math.cos(start), y1 = SVG_R + r * Math.sin(start);
  const x2 = SVG_R + r * Math.cos(end), y2 = SVG_R + r * Math.sin(end);
  return `M ${SVG_R} ${SVG_R} L ${x1.toFixed(2)} ${y1.toFixed(2)} A ${r} ${r} 0 0 1 ${x2.toFixed(2)} ${y2.toFixed(2)} Z`;
}

/** 奖励文案 → 现有图标名（coastalIcons 线性风格，与页面成套） */
function iconForReward(rewardText: string): 'shop' | 'settings' | 'chest' | 'character' | 'achievement' {
  if (rewardText.includes('金币')) return 'shop';
  if (rewardText.includes('钻石')) return 'settings';
  if (rewardText.includes('钥匙')) return 'chest';
  if (rewardText.includes('碎片')) return 'character';
  return 'achievement';
}

/** 盘面格子的径向短文案：去掉 × 与空格（弹窗仍展示完整 rewardText） */
function shortLabelFor(rewardText: string): string {
  return rewardText.replace(/\s|×/g, '');
}

function svgEl(tag: string, attrs: Record<string, string>): SVGElement {
  const node = document.createElementNS(SVG_NS, tag);
  for (const [key, value] of Object.entries(attrs)) node.setAttribute(key, value);
  return node;
}

export interface WheelHandle {
  dispose(): void;
}

export function buildWheelPicker(
  host: HTMLElement,
  card: EventCardView,
  actions: EventsActions,
): WheelHandle {
  if (!card.wheel) return { dispose: () => undefined };
  const wheel = card.wheel;
  const total = wheel.prizes.length;

  const section = uiText('section', '', 'event-wheel ui-panel');
  const head = uiText('div', '', 'event-head');
  head.append(coastalIcon('achievement'));
  const titles = uiText('div', '', 'event-titles');
  titles.append(uiText('strong', '挑战奖池轮盘', 'event-name'));
  const meta = uiText('div', '', 'event-meta');
  meta.append(uiText('span', '抽过的奖励不再出现', 'event-cycle'));
  meta.append(uiText('span', '长期有效', 'event-badge is-forever'));
  titles.append(meta);
  head.append(titles);
  section.append(head);

  // ---- 转盘舞台：木环（含金珠灯）+ 盘面 + 中心按钮 + 顶部指针，全部同心叠加 ----
  const stage = uiText('div', '', 'wheel-stage');
  const disc = uiText('div', '', 'wheel-disc');
  const svg = svgEl('svg', { viewBox: '0 0 200 200', class: 'wheel-svg' });
  const defs = svgEl('defs', {});
  defs.innerHTML =
    '<linearGradient id="wheel-rim" x1="0" y1="0" x2="0" y2="1">' +
    '<stop offset="0" stop-color="#F2B45C"/><stop offset="0.5" stop-color="#E09A43"/><stop offset="1" stop-color="#C97F35"/>' +
    '</linearGradient>' +
    '<radialGradient id="wheel-bulb">' +
    '<stop offset="0" stop-color="#FFFBEA"/><stop offset="0.6" stop-color="#FFE08A"/><stop offset="1" stop-color="#F5B95C"/>' +
    '</radialGradient>';
  svg.append(defs);

  // 木环：焦糖厚环 + 内外细描边（手绘木环感）
  svg.append(svgEl('circle', { cx: '100', cy: '100', r: '92', fill: 'none', stroke: 'url(#wheel-rim)', 'stroke-width': '13' }));
  svg.append(svgEl('circle', { cx: '100', cy: '100', r: '98.5', fill: 'none', stroke: '#B57230', 'stroke-width': '1.4' }));
  svg.append(svgEl('circle', { cx: '100', cy: '100', r: '85.5', fill: 'none', stroke: '#B57230', 'stroke-width': '1.4' }));

  // 扇形：双色交替扇格 + 大奖格珊瑚强调 + 白描边分隔；外端垫淡米白环带承放奖励图标
  const segmentGroup = svgEl('g', { class: 'wheel-segments' });
  wheel.prizes.forEach((prize, i) => {
    const cls = prize.grand ? SEGMENT_GRAND : SEGMENT_ALT[i % SEGMENT_ALT.length];
    segmentGroup.append(svgEl('path', {
      d: segmentPath(i, total), class: `wheel-segment ${cls}`, 'data-prize-id': prize.id,
    }));
  });
  svg.append(segmentGroup);
  svg.append(svgEl('circle', {
    cx: '100', cy: '100', r: '79', fill: 'none',
    stroke: '#fffdf6', 'stroke-width': '24', opacity: '0.55',
  }));

  // 金珠灯：木环圆周 12 颗金珠（旋转时跑马交替亮）
  for (let i = 0; i < 12; i++) {
    const angle = (i / 12) * Math.PI * 2 - Math.PI / 2;
    const bulb = svgEl('circle', {
      cx: (SVG_R + 92 * Math.cos(angle)).toFixed(2),
      cy: (SVG_R + 92 * Math.sin(angle)).toFixed(2),
      r: '3.4', fill: 'url(#wheel-bulb)', class: 'wheel-bulb',
    });
    bulb.setAttribute('data-lamp', String(i % 2));
    svg.append(bulb);
  }

  // 标签：径向文字（圆心向外读）+ 外端图标；大奖格文字用深珊瑚。
  // 轴向注意：rotate(90) 后本地 +x 朝圆心——图标放 -x（外端半径 ~79），文字原点半径 53
  const labelGroup = svgEl('g', { class: 'wheel-labels' });
  wheel.prizes.forEach((prize, i) => {
    const mid = (i + 0.5) * (360 / total);
    const item = svgEl('g', {
      transform: `rotate(${mid} 100 100) translate(100 47) rotate(90)`,
      class: `wheel-label ${prize.grand ? 'is-grand' : ''}`,
    });
    item.dataset.prizeId = prize.id;
    const iconSrc = coastalIcon(iconForReward(prize.rewardText)).getAttribute('src') ?? '';
    item.append(svgEl('image', {
      href: iconSrc, x: '-34', y: '-7.5', width: '15', height: '15',
    }));
    const text = svgEl('text', { 'text-anchor': 'middle', y: '3' });
    text.textContent = shortLabelFor(prize.rewardText);
    item.append(text);
    labelGroup.append(item);
  });
  svg.append(labelGroup);
  disc.append(svg);
  stage.append(disc);

  const center = uiButton('', 'wheel-center', () => { void spin(); });
  const centerLabel = uiText('span', '抽一次', 'wheel-center-label');
  const centerCount = uiText('span', '', 'wheel-center-count');
  center.append(centerLabel, centerCount);
  stage.append(center);

  const pointer = uiText('div', '', 'wheel-pointer');
  pointer.innerHTML = '<svg viewBox="0 0 28 36">' +
    '<path d="M14 34 L4 12 A11 11 0 0 1 24 12 Z" fill="#E05543" stroke="#FFF9E9" stroke-width="2.4"/>' +
    '<path d="M8.5 10.5 A6.5 6.5 0 0 1 14 5" fill="none" stroke="#FFD3C4" stroke-width="2" stroke-linecap="round"/>' +
    '<circle cx="14" cy="11" r="4.2" fill="#FFF9E9" stroke="#E05543" stroke-width="1.6"/></svg>';
  stage.append(pointer);
  section.append(stage);

  const foot = uiText('p', '', 'wheel-foot');
  foot.setAttribute('aria-live', 'polite');
  section.append(foot);

  // ---- 结果弹窗：米白卡 + 奖励图标放大 + 金边收下钮 ----
  const overlay = uiText('div', '', 'wheel-result-overlay');
  overlay.hidden = true;
  const resultCard = uiText('div', '', 'wheel-result-card');
  const resultTitle = uiText('strong', '', 'wheel-result-title');
  const resultIcon = uiText('div', '', 'wheel-result-icon');
  const resultReward = uiText('p', '', 'wheel-result-reward');
  const resultNote = uiText('p', '已存入本机钱包', 'wheel-result-note');
  const resultBtn = uiButton('收下', 'wheel-result-btn ui-primary', () => {
    overlay.hidden = true;
    overlay.classList.remove('is-open');
  });
  resultCard.append(resultTitle, resultIcon, resultReward, resultNote, resultBtn);
  overlay.append(resultCard);
  section.append(overlay);

  /** 当前盘面累计角度（单调递增，保证每次都顺时针转出去） */
  let currentDeg = 0;
  let spinning = false;

  function paintStatic(): void {
    const state = actions.events().find(ev => ev.id === card.id)?.wheel ?? wheel;
    const remaining = state.totalDraws - state.usedDraws;
    centerCount.textContent = remaining > 0 ? `剩 ${remaining} 券` : '无抽奖券';
    center.disabled = spinning || remaining <= 0;
    foot.textContent = `已抽走 ${state.prizes.filter(p => p.claimed).length} / ${state.prizes.length} 个奖励 · 剩余抽奖券 ${remaining} 张`;
    for (const node of svg.querySelectorAll('.wheel-segment, .wheel-label')) {
      const prize = state.prizes.find(p => p.id === (node as HTMLElement).dataset.prizeId);
      node.classList.toggle('is-claimed', prize?.claimed === true);
    }
  }

  /** 结果格在盘面上的中心角：第 i 格中线转到顶部指针处（含格内小随机偏移） */
  function targetDegFor(prizeId: string): number {
    const index = wheel.prizes.findIndex(p => p.id === prizeId);
    const step = 360 / total;
    const delta = (360 - (index + 0.5) * step) % 360;
    return currentDeg + SPIN_TURNS * 360 + delta;
  }

  async function spin(): Promise<void> {
    if (spinning || center.disabled) return;
    spinning = true;
    center.disabled = true;
    centerLabel.textContent = '…';
    stage.classList.add('is-spinning');
    let outcome: WheelDrawOutcome;
    try {
      // 服务端先结算：返回的 prizeId 是既定结果，演出只是把它转到指针下
      outcome = await actions.onDrawWheel(card.id);
    } catch (error) {
      spinning = false;
      stage.classList.remove('is-spinning');
      centerLabel.textContent = '抽一次';
      paintStatic();
      foot.textContent = error instanceof Error ? error.message : String(error);
      return;
    }
    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reduceMotion) {
      finishSpin(outcome, false);
      return;
    }
    currentDeg = targetDegFor(outcome.prizeId) + (Math.random() * 2 - 1) * (360 / total * 0.3);
    disc.style.transform = `rotate(${currentDeg}deg)`;
    const onEnd = (): void => {
      disc.removeEventListener('transitionend', onEnd);
      finishSpin(outcome, true);
    };
    disc.addEventListener('transitionend', onEnd);
    // 兜底：transitionend 偶发丢失（标签页切走），时长到位直接收尾
    window.setTimeout(() => {
      if (spinning) { disc.removeEventListener('transitionend', onEnd); finishSpin(outcome, true); }
    }, SPIN_MS + 600);
  }

  function finishSpin(outcome: WheelDrawOutcome, animated: boolean): void {
    spinning = false;
    stage.classList.remove('is-spinning');
    pointer.classList.add('is-hit');
    window.setTimeout(() => pointer.classList.remove('is-hit'), 520);
    paintStatic(); // 结果格已移出奖池：灰化盖章，次数更新
    // 中奖格描边脉冲两下（视线先到指针、再到格子）
    const won = svg.querySelector(`.wheel-segment[data-prize-id="${outcome.prizeId}"]`);
    won?.classList.add('is-won');
    window.setTimeout(() => won?.classList.remove('is-won'), 1400);
    centerLabel.textContent = '抽一次';
    resultTitle.textContent = animated ? '抽中好礼！' : '抽奖结果';
    resultIcon.replaceChildren(coastalIcon(iconForReward(outcome.rewardText)));
    resultReward.textContent = outcome.rewardText;
    overlay.hidden = false;
    overlay.classList.add('is-open');
    actions.feedback();
  }

  paintStatic();
  host.append(section);
  return { dispose: () => section.remove() };
}
