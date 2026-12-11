import type { ObstacleEntity } from './trackGen.js';
import type { RunnerState, SimEvent } from './simTypes.js';

export type TrafficLight = 'green' | 'yellow' | 'red';

/** 与城市剖面信号灯共用：绿 7s、黄 2s、红 9s。 */
export function trafficLightAt(time: number): TrafficLight {
  const phase = ((time % 18) + 18) % 18;
  if (phase < 7) return 'green';
  if (phase < 9) return 'yellow';
  return 'red';
}

/**
 * 城市路口障碍的启动门控：行人在红灯、车流在绿灯且距离足够时启动；
 * 一旦启动就完成本次穿越/冲撞，不会因随后变灯中途消失。未启动实体不碰撞、不清道。
 */
export function stepTrafficObstacles(obstacles: ObstacleEntity[], s: RunnerState, events: SimEvent[]): void {
  const light = trafficLightAt(s.t);
  for (const o of obstacles) {
    if (!o.traffic || o.launched || o.done) continue;
    const ahead = o.worldZ - s.distance;
    const role = o.traffic.role;
    const launch = role === 'walker'
      ? light === 'red' && ahead < 58 && ahead > 8
      : light === 'green' && ahead < 82 && ahead > 28;
    if (!launch) continue;
    o.launched = true;
    o.active = true;
    o.activeT = s.t;
    events.push({ type: 'traffic', role, lane: o.lane, worldZ: o.worldZ });
  }
}
