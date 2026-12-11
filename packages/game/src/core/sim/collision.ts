/**
 * 碰撞几何与判定谓词（docs/01 §4.2 障碍类型应对方式）
 * 纯函数：只吃「障碍实体 + 角色状态」，不写任何状态，便于逐条做 docs/08 §2 的 fixture 测试。
 * 命中/近失的**结算**在 runnerSim.onHit()，这里只回答「会不会打到 / 算不算擦身」。
 */
import type { ObstacleEntity } from './trackGen.js';
import { BAR_BOTTOM, SLIDE_H, STAND_H, type RunnerState } from './simTypes.js';

/** 角色碰撞盒宽（docs/01 §3：0.8×1.7×0.8），与障碍宽度相加后取半 */
export const HIT_BOX_W = 0.8;
/** 深度容差：步进 1/60 秒下允许的穿透余量 */
const DEPTH_SLACK = 0.4;
/** 近失窗口：横向间隙小于该值算「擦身而过」（docs/01 §9 惊险分） */
const NEAR_MISS_M = 0.55;

/** 障碍相对角色的 z（掠过面为 0；负=还在前方逼近中） */
export function relZ(o: ObstacleEntity, distance: number): number {
  return distance - o.worldZ;
}

/** 激光是否亮着（M7b）：周期 onS+offS，phase 偏移；确定性纯函数 */
export function laserOn(cfg: { onS: number; offS: number; phase: number }, t: number): boolean {
  return ((t + cfg.phase) % (cfg.onS + cfg.offS)) < cfg.onS;
}

/** 障碍中心 x（pendulum 类随时间横摆，摆幅取一半见 obstacles.json swing.ampM）。
 *  防呆：swing 字段非法（NaN/非正周期）或角色时间异常时按车道中心处理，绝不返回 NaN。 */
export function obstacleX(o: ObstacleEntity, t: number, laneWidth: number): number {
  const center = o.lane * laneWidth;
  if (o.traffic?.role === 'walker' && !o.active) return center + (o.motion?.xSweepM ?? 0) * 0.5;
  const mo = o.motion;
  const sw = o.swing;
  let x = center;
  if (mo && mo.periodS > 0) {
    // M4 场景专属横扫（十字路口车/魟鱼扫道）：与 swing 同公式但适用于任意 cls
    x = center + Math.sin(t * Math.PI * 2 / mo.periodS) * mo.xSweepM * 0.5;
  } else if (sw) {
    const amp = Number.isFinite(sw.ampM) ? sw.ampM : 0;
    const period = Number.isFinite(sw.periodS) && sw.periodS > 0 ? sw.periodS : 0;
    if (period > 0) {
      x = center + Math.sin(t * Math.PI * 2 / period) * amp * 0.5;
    }
  }
  // 横摆不得扫出路面（路宽=3·laneWidth+1.2，见 render/trackVisuals）：
  // 中心限幅到 ±(路半宽-(o.w+HIT_BOX_W)/2)，极端相位仍压得到最外侧车道的碰撞盒（不至于躲到地图外）。
  const maxAbs = (3 * laneWidth + 1.2) / 2 - (o.w + HIT_BOX_W) / 2;
  if (Number.isFinite(maxAbs) && maxAbs > 0) x = Math.max(-maxAbs, Math.min(maxAbs, x));
  return Number.isFinite(x) ? x : 0;
}

/** 角色与障碍是否处于同一深度层 */
export function inDepthWindow(o: ObstacleEntity, z: number): boolean {
  return z >= -o.d / 2 - DEPTH_SLACK && z <= o.d / 2 + DEPTH_SLACK;
}

/** 横向间隙：>0 表示没压上，越小越险。几何量非有限（脏数据）时返回 +∞，按「未接触」处理。 */
export function lateralGap(o: ObstacleEntity, s: RunnerState, laneWidth: number): number {
  const gap = Math.abs(obstacleX(o, s.t, laneWidth) - s.x) - (o.w + HIT_BOX_W) / 2;
  return Number.isFinite(gap) ? gap : Number.POSITIVE_INFINITY;
}

/** 是否算一次惊险擦身（掠过但几乎贴上） */
export function isNearMiss(o: ObstacleEntity, s: RunnerState, laneWidth: number): boolean {
  if (o.traffic && !o.active) return false;
  const gap = lateralGap(o, s, laneWidth);
  return gap > 0 && gap < NEAR_MISS_M;
}

/** 电弧地面（hazard）判负高度线：低于该值判「踩进弧光」。0.15m（原 0.35）：
 *  旧线与视觉光带等高（0.35m）且深度判定期带 0.4m 前瞻，起跳穿过该高度的帧极难全程保持在
 *  线上方——实测最优时机仍以 0.005m 之差判死，用户体感「粉紫挡板跳不过去」。降到 0.15 后
 *  越弧窗口（y≥0.15 约 0.69s）远宽于 4m 弧光的通过时间，起跳提前量不再卡秒。 */
export const HAZARD_HIT_Y = 0.15;
/** 可站立载具（rideTop）的车顶落顶判定余量（米）：低于车顶该值以上视为撞前脸而非落顶。
 *  0.30m（用户定稿口径）：2.4m 列车 → **y<2.1m 判撞死，y≥2.1m 算落顶/站顶**。
 *  同一常数同时用于碰撞判定与支撑面判定，两者口径一致不会「判死却吸不上顶」。 */
export const RIDE_TOP_EPS = 0.30;
/** 登车斜坡（obs_mount_step）末端平顶长度（米）：坡顶接火车顶，提前置满高度再过列车判定窗
 *  （inDepthWindow 有 DEPTH_SLACK 前瞻，没有平顶会在坡中段被判「撞前脸」） */
export const RAMP_TOP_FLAT_M = 0.8;

/** B-4 反重力碰撞上下文（调用侧构造一次复用、每步就地改写：零分配）。
 *  flip=-1 时以天花板为镜面地面：yEff=ceilH−s.y 代入全部既有谓词（零新增障碍类，
 *  区内障碍即「倒挂在天花板上」的同一套几何）；缺省/flip=1 时 yEff=s.y 与原判定逐字节同轨。 */
export interface FlipCtx { flip: 1 | -1; ceilH: number }

/** 纵向判定：低障要跳够、高杆要钻或跃顶、电弧地面要跳起、满格与载具只能换道。
 *  @param clearance 角色站立净空高（米，sim 传 loadout.clearance）：高杆门按它判「头过不过杆」，
 *    矮个角色（char_mambo 1.19 < BAR_BOTTOM 1.2）可不滑铲直接钻过；缺省 STAND_H=1.7 保持老角色行为。
 *  @param flip 反重力上下文（B-4，可省略=正常重力）：倒挂时高度取镜像 yEff=ceilH−s.y。 */
export function hitsRunner(o: ObstacleEntity, s: RunnerState, laneWidth: number, clearance: number = STAND_H, flip?: FlipCtx): boolean {
  if (o.traffic && !o.active) return false;
  if (lateralGap(o, s, laneWidth) > 0) return false;
  // 防呆：配置脏数据（NaN/非正）回落标准身高，绝不让碰撞判定因一个坏字段失效
  const standH = Number.isFinite(clearance) && clearance > 0 ? clearance : STAND_H;
  const playerH = s.sliding ? SLIDE_H : standH;
  const yEff = flip && flip.flip === -1 ? flip.ceilH - s.y : s.y;
  if (o.cls === 'low') return yEff < o.h * 0.75;
  if (o.cls === 'step' || o.cls === 'bounce') return false; // 支撑/弹跳：纯正向交互，永不判负
  if (o.cls === 'laser') return !!o.laserCfg && laserOn(o.laserCfg, s.t) && yEff < o.h; // 光束占 [0,h]，亮时可跳越、灭时无伤；倒挂同镜像高度
  if (o.cls === 'high') return yEff < o.h && yEff + playerH > BAR_BOTTOM;
  if (o.cls === 'hazard') return yEff < HAZARD_HIT_Y;
  if (o.cls === 'moving') return o.jumpable ? yEff < o.h * 0.75 : true; // 摆锤 jumpable=true：跳够高度即可越过
  if (o.cls === 'vehicle') return !(o.rideTop === true && yEff >= o.h - RIDE_TOP_EPS); // 列车顶可落可站（RIDE_TOP_EPS 镜像同式）
  return true; // full：满格墙只能换道
}

/** 判定「前方有威胁」的最小距离（米）：贴脸的障碍已经来不及换道，不计入 */
const AVOID_MIN_Z = 0.5;

/**
 * 雷霆冲刺 laneAutoAvoid 的车道选择（docs/03 §4.3）。
 * 纯确定性扫描：数每条车道 lookaheadM 内的障碍数，选最少的一条；
 * 车道遍历顺序固定为 -1/0/1，平局结果可复现（C6）。
 * @returns 应前往的车道编号（可能等于当前车道，表示无需换道）
 */
export function safestLane(
  obstacles: ObstacleEntity[], s: RunnerState, lookaheadM: number,
): number {
  const blocked = (lane: number) => {
    let n = 0;
    for (const o of obstacles) {
      if (o.done || o.lane !== lane || (o.traffic && !o.active)) continue;
      const z = o.worldZ - s.distance;
      if (z > AVOID_MIN_Z && z < lookaheadM) n++;
    }
    return n;
  };
  let best = s.lane, bestN = blocked(s.lane);
  for (const l of [-1, 0, 1]) {
    if (l === s.lane) continue;
    const n = blocked(l);
    if (n < bestN) { bestN = n; best = l; }
  }
  return best;
}
