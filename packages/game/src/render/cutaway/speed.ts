import * as THREE from 'three';
import type { SceneryProps } from '../sceneryProps.js';
import { Layer, rnd } from '../konbini/kit.js';
import { P } from './palette.js';

const LOOP = 200, WRAP_Z = 12;
const wrapZ = (z: number): number => z - Math.ceil((z - WRAP_Z) / LOOP) * LOOP;

/** 赛道边缘的低强度速度线：只做近景视差，不改变玩法速度。 */
export function createCutawaySpeed(scene: THREE.Scene): SceneryProps {
  const material = new THREE.MeshBasicMaterial({
    color: P.cool, transparent: true, opacity: 0.14,
    blending: THREE.AdditiveBlending, depthWrite: false, fog: false,
  });
  const lines = new Layer(scene, new THREE.BoxGeometry(0.025, 0.025, 2.6), material, 28, (i, _t, out) => {
    const side = i % 2 === 0 ? 1 : -1;
    out.x = side * (5.05 + rnd(i, 121) * 2.6);
    out.y = 0.45 + rnd(i, 127) * 2.4;
    out.z = wrapZ(-96 + i * 3.6 + scroll * 1.35);
    out.ry = 0;
    out.s = 0.75 + rnd(i, 131) * 0.7;
  });
  let scroll = 0;
  return {
    update(move) {
      scroll = (scroll + move) % LOOP;
      lines.update(0);
    },
    dispose() {
      lines.mesh.dispose();
      material.dispose();
    },
  };
}
