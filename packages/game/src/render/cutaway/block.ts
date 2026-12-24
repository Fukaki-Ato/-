import { Diorama } from '../konbini/kit.js';
import { P } from './palette.js';

/** 一段 100m 的“高架街道 + 侧向剖面地铁”模块；近边 x=4.9，中央三车道保持净空。 */
export function buildCutawayBlock(): Diorama {
  const d = new Diorama();

  // 街道层：侧行车道在外侧，剖面与赛道之间不铺连续地面。
  d.box('body', 4.4, 0.22, 100, 13.0, 0.02, 0, P.asphalt);
  d.box('body', 1.8, 0.28, 100, 15.7, 0.12, 0, P.sidewalk);
  d.box('body', 0.18, 0.32, 100, 10.75, 0.14, 0, P.curb);
  d.box('body', 0.18, 0.32, 100, 15.25, 0.14, 0, P.curb);
  for (let z = -46; z < 48; z += 8) d.box('glow', 0.08, 0.02, 3.2, 13.0, 0.15, z, P.roadLine);
  for (let z = -12; z <= -8; z += 0.8) d.box('glow', 3.2, 0.02, 0.34, 13.0, 0.16, z, P.windowWarm);
  // 近路肩高频参照：反光柱与横向接缝随世界同速掠过，强化前进感而不进入三车道。
  for (let z = -48; z <= 48; z += 8) {
    d.box('body', 0.16, 0.16, 0.16, 5.02, 0.12, z, P.metal);
    d.box('glow', 0.1, 0.42, 0.1, 5.02, 0.38, z, P.cool);
    d.box('body', 4.2, 0.012, 0.08, 13.0, 0.14, z + 3, P.darkMetal);
  }

  // 临街建筑：四种体量、暖冷窗、地面商铺。
  const specs = [
    { z: -36, h: 10.5, c: P.brick },
    { z: -12, h: 14.0, c: P.brickAlt },
    { z: 12, h: 8.5, c: P.brick },
    { z: 36, h: 12.0, c: P.brickAlt },
  ];
  specs.forEach((b, index) => {
    d.box('body', 5.2, b.h, 17.5, 19.3, b.h / 2 + 0.25, b.z, b.c);
    d.box('body', 5.5, 0.28, 17.9, 19.3, b.h + 0.3, b.z, P.darkMetal);
    d.box('glow', 0.04, 1.7, 13.8, 16.66, 1.45, b.z, index % 2 ? P.windowCool : P.windowWarm);
    for (let y = 3.4; y < b.h - 0.5; y += 1.65) {
      for (let z = b.z - 6.8; z <= b.z + 6.8; z += 1.7) {
        const lit = (Math.round(z * 10 + y * 7 + index) % 5) !== 0;
        if (lit) d.quad('glow', 0.78, 0.92, 16.64, y, z, (Math.round(z + y) % 3) ? P.windowWarm : P.windowCool, { ry: -Math.PI / 2 });
      }
    }
    d.box('body', 0.18, 0.18, 14.2, 16.55, 2.65, b.z, P.darkMetal);
    d.box('glow', 0.05, 0.32, 4.2, 16.52, 2.95, b.z, index % 2 ? P.cool : P.warm);
  });

  // 剖面结构：后墙、三层楼板、列与断口；近边完全开放。
  d.box('glow', 0.45, 8.6, 100, 10.45, -4.15, 0, P.stationWall);
  d.box('glow', 5.6, 0.38, 100, 7.65, -2.35, 0, P.stationFloor);
  d.box('glow', 4.0, 0.42, 100, 6.9, -5.15, 0, P.stationFloor);
  d.box('glow', 5.6, 0.38, 100, 7.65, -8.35, 0, P.stationFloor);
  for (let z = -46; z <= 46; z += 20) {
    d.box('body', 0.36, 8.2, 0.36, 5.12, -4.05, z, P.concrete);
    d.box('body', 0.3, 2.7, 0.3, 9.7, -3.65, z + 7, P.concrete);
    d.box('glow', 0.07, 2.4, 0.07, 4.94, -3.9, z, P.cool);
  }
  d.box('glow', 0.18, 0.16, 100, 4.94, -2.05, 0, P.cool);
  d.box('glow', 0.18, 0.16, 100, 4.94, -4.88, 0, P.cyan);
  d.box('glow', 0.18, 0.16, 100, 4.94, -8.08, 0, P.cool);

  // 站台与双线路轨道。
  d.box('body', 2.5, 0.22, 100, 8.2, -5.52, 0, P.asphalt);
  for (const x of [7.45, 8.95]) d.box('body', 0.1, 0.12, 100, x, -5.34, 0, P.metal);
  for (let z = -48; z <= 48; z += 1.6) d.box('body', 1.7, 0.1, 0.18, 8.2, -5.43, z, P.darkMetal);
  d.box('glow', 0.22, 0.06, 100, 6.75, -4.86, 0, P.amber);
  d.box('body', 2.4, 0.22, 100, 6.8, -8.55, 0, P.asphalt);
  for (const x of [6.1, 7.5]) d.box('body', 0.1, 0.12, 100, x, -8.37, 0, P.metal);
  for (let z = -48; z <= 48; z += 1.8) d.box('body', 1.6, 0.1, 0.18, 6.8, -8.46, z, P.darkMetal);

  // 电缆、管道与站厅导向。
  for (let i = 0; i < 4; i++) {
    d.strut('body', 10.18, -0.9 - i * 0.62, -49, 10.18, -0.9 - i * 0.62, 49, 0.07, i % 2 ? P.metal : P.darkMetal, 6);
  }
  for (const z of [-32, 4, 36]) {
    d.quad('glow', 3.8, 0.9, 10.16, -1.25, z, P.cool, { ry: -Math.PI / 2 });
    d.quad('glow', 2.8, 0.65, 10.14, -3.55, z + 8, P.warm, { ry: -Math.PI / 2 });
  }
  for (let z = -44; z <= 44; z += 22) {
    d.quad('glow', 2.4, 1.5, 10.12, -1.25, z, P.cool, { ry: -Math.PI / 2 });
    d.quad('glow', 1.8, 1.1, 10.1, -3.55, z + 6, P.cyan, { ry: -Math.PI / 2 });
  }

  // 自动阶梯与楼梯：侧向剖面里能直接读出层间流动。
  d.box('body', 1.5, 0.16, 12.4, 6.0, -1.05, 12, P.darkMetal, { rx: 0.18 });
  for (const x of [5.25, 6.75]) d.strut('body', x, 0.9, 18, x, -1.35, 6, 0.06, P.metal, 6);
  for (let i = 0; i < 16; i++) {
    const t = i / 15;
    d.box('body', 1.6, 0.16, 0.32, 6.0, -2.25 - t * 2.75, -8 - t * 12, P.concrete);
  }

  // 路灯、树池、信号灯与站台座椅。
  for (let z = -42; z <= 42; z += 21) {
    d.strut('body', 10.95, 0.2, z, 10.95, 3.4, z, 0.06, P.darkMetal, 6);
    d.box('glow', 0.42, 0.12, 0.3, 10.95, 3.42, z, P.warm);
    d.box('body', 1.0, 0.35, 1.0, 15.7, 0.38, z + 7, P.concrete);
    d.blob('body', 0.62, 0.9, 0.62, 15.7, 1.25, z + 7, P.leaf, 1);
  }
  for (const z of [-10, 30]) {
    d.strut('body', 11.3, 0.2, z, 11.3, 3.0, z, 0.06, P.darkMetal, 6);
    d.box('body', 0.42, 1.1, 0.36, 11.3, 2.75, z, P.darkMetal);
    d.strut('body', 14.7, 0.2, z, 14.7, 3.0, z, 0.06, P.darkMetal, 6);
    d.box('body', 0.42, 1.1, 0.36, 14.7, 2.75, z, P.darkMetal);
  }
  for (const z of [-26, 18]) {
    d.box('body', 0.55, 0.18, 2.6, 5.65, -4.45, z, P.trainStripe);
    d.box('body', 0.15, 0.7, 2.6, 5.95, -4.12, z, P.trainStripe);
  }

  // 正对跑者的剖面断口：每 100m 迎面读一次层叠关系，列车会从框架中穿出。
  for (const x of [5.05, 10.35]) {
    d.box('body', 0.34, 8.3, 0.34, x, -4.1, 30, P.concrete);
    d.box('glow', 0.14, 8.0, 0.14, x - 0.12, -4.1, 30.2, P.cool);
  }
  for (const y of [-2.35, -5.15, -8.35]) {
    d.box('glow', 5.4, 0.18, 0.18, 7.7, y + 0.22, 30.2, y === -5.15 ? P.amber : P.cool);
  }
  d.quad('glow', 3.6, 0.82, 7.7, -1.25, 30.28, P.cool);
  d.quad('glow', 2.6, 0.6, 7.7, -3.55, 30.3, P.warm);
  return d;
}
