import * as THREE from 'three';
import type { SceneryProps } from '../sceneryProps.js';
import { toonMats, writeSpot, type Spot } from '../konbini/kit.js';
import { buildCutawayBlock } from './block.js';
import { createCutawayTraffic } from './vehicles.js';
import { createCutawayMetro } from './metro.js';
import { createCutawayLife } from './life.js';
import { createCutawaySpeed } from './speed.js';

const LOOP = 200, WRAP_Z = 50;
const wrapZ = (z: number): number => z - Math.ceil((z - WRAP_Z) / LOOP) * LOOP;

interface BlockSpot extends Spot { baseZ: number }

/** 城市剖面跑酷侧景：两段 100m 模块左右交替，所有动态层共用 200m 世界循环。 */
export function createCutawayProps(scene: THREE.Scene): SceneryProps {
  const mats = toonMats(0.8);
  const ramp = (mats.body as THREE.MeshToonMaterial).gradientMap;
  const model = buildCutawayBlock();
  const spots: BlockSpot[] = [
    { x: 0, y: 0, z: -60, baseZ: -60, ry: 0, s: 1 },
    { x: 0, y: 0, z: -160, baseZ: -160, ry: Math.PI, s: 1 },
  ];
  const parts = model.place(scene, mats, spots);
  parts.forEach(mesh => { mesh.name = 'cutaway:block'; });
  const traffic = createCutawayTraffic(scene);
  const metro = createCutawayMetro(scene);
  const life = createCutawayLife(scene);
  const speed = createCutawaySpeed(scene);
  return {
    update(move, t) {
      for (let i = 0; i < spots.length; i++) {
        const spot = spots[i]!;
        spot.z = wrapZ(spot.baseZ + move);
        for (const mesh of parts) writeSpot(mesh, i, spot);
      }
      for (const mesh of parts) mesh.instanceMatrix.needsUpdate = true;
      traffic.update(move, t);
      metro.update(move, t);
      life.update(move, t);
      speed.update(move, t);
    },
    dispose() {
      for (const mesh of parts) mesh.dispose();
      traffic.dispose?.();
      metro.dispose?.();
      life.dispose?.();
      speed.dispose?.();
      ramp?.dispose();
    },
  };
}
