import * as THREE from 'three';
import { smoothstep, wrap } from './utils.js';

export interface PathSample {
  position: THREE.Vector3;
  direction: THREE.Vector3;
}

export function samplePath(points: readonly THREE.Vector3[], distance: number): PathSample {
  const lengths: number[] = [];
  let total = 0;
  for (let i = 0; i < points.length - 1; i++) {
    const length = points[i].distanceTo(points[i + 1]);
    lengths.push(length);
    total += length;
  }
  let remaining = wrap(distance, total);
  for (let i = 0; i < lengths.length; i++) {
    if (remaining <= lengths[i]) {
      const alpha = lengths[i] === 0 ? 0 : remaining / lengths[i];
      return {
        position: new THREE.Vector3().lerpVectors(points[i], points[i + 1], alpha),
        direction: new THREE.Vector3().subVectors(points[i + 1], points[i]).normalize(),
      };
    }
    remaining -= lengths[i];
  }
  const last = points[points.length - 1];
  return { position: last.clone(), direction: new THREE.Vector3(1, 0, 0) };
}

export function pathLength(points: readonly THREE.Vector3[]): number {
  let total = 0;
  for (let i = 0; i < points.length - 1; i++) total += points[i].distanceTo(points[i + 1]);
  return total;
}

export function trainDoorOpen(time: number): number {
  const t = time % 30;
  return smoothstep(9.2, 10.4, t) * (1 - smoothstep(15.8, 17.0, t));
}

export function trainStopped(time: number): boolean {
  const t = time % 30;
  return t >= 8 && t < 18;
}
