import * as THREE from 'three';
import type { ObstacleEntity } from '@tr/game/core/sim/trackGen.js';
import { P } from './palette.js';

interface Slot { mesh: THREE.InstancedMesh; cap: number; n: number }

/** 城市障碍只认领三个 ref；普通火车/摆锤/闪电圈继续走默认盘。 */
export function createCutawayObstacleSkin(scene: THREE.Scene, boxGeo: THREE.BufferGeometry, cal: { obsMax: number }) {
  const M = cal.obsMax;
  const bodyMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.62, metalness: 0.12 });
  const darkMat = new THREE.MeshStandardMaterial({ color: P.darkMetal, roughness: 0.72, metalness: 0.25 });
  const glowMat = new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false });
  const warningMat = new THREE.MeshBasicMaterial({
    color: P.amber, transparent: true, opacity: 0.72,
    blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide,
  });
  const shadowMat = new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.24, depthWrite: false });
  const slots: Slot[] = [];
  const mk = (geo: THREE.BufferGeometry, mat: THREE.Material, cap: number): Slot => {
    const mesh = new THREE.InstancedMesh(geo, mat, cap);
    mesh.count = 0;
    mesh.visible = false;
    mesh.frustumCulled = false;
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    scene.add(mesh);
    const slot = { mesh, cap, n: 0 };
    slots.push(slot);
    return slot;
  };
  const ped = mk(boxGeo, bodyMat, M * 7);
  const head = mk(new THREE.SphereGeometry(0.5, 8, 6), bodyMat, M);
  const car = mk(boxGeo, bodyMat, M * 3);
  const glass = mk(boxGeo, glowMat, M);
  const wheels = mk(new THREE.CylinderGeometry(0.5, 0.5, 1, 10), darkMat, M * 4);
  const lights = mk(boxGeo, glowMat, M * 4);
  const hole = mk(new THREE.CylinderGeometry(0.5, 0.5, 1, 18), darkMat, M);
  const ring = mk(new THREE.TorusGeometry(0.5, 0.06, 6, 20), warningMat, M);
  const warning = mk(boxGeo, warningMat, M * 2);
  const shadow = mk(new THREE.CircleGeometry(0.5, 14), shadowMat, M);
  const dummy = new THREE.Object3D();
  const color = new THREE.Color();
  const put = (slot: Slot, x: number, y: number, z: number, sx: number, sy: number, sz: number,
    rx = 0, ry = 0, rz = 0, hex = 0xffffff): void => {
    if (slot.n >= slot.cap) return;
    dummy.position.set(x, y, z);
    dummy.rotation.set(rx, ry, rz);
    dummy.scale.set(sx, sy, sz);
    dummy.updateMatrix();
    slot.mesh.setMatrixAt(slot.n, dummy.matrix);
    slot.mesh.setColorAt(slot.n, color.setHex(hex));
    slot.n++;
  };
  const seedOf = new WeakMap<object, number>();
  let seedSeq = 0;
  const seed = (o: ObstacleEntity): number => {
    let value = seedOf.get(o);
    if (value === undefined) { value = ++seedSeq * 13.37; seedOf.set(o, value); }
    return value;
  };
  const handles = (o: ObstacleEntity): boolean =>
    o.obsRef === 'obs_crosswalk_walker' || o.obsRef === 'obs_cutaway_rusher' || o.obsRef === 'obs_manhole_open';

  function emit(o: ObstacleEntity, ox: number, z: number, sinkY: number, t = 0): void {
    const s = seed(o);
    if (o.obsRef === 'obs_manhole_open') {
      put(hole, ox, 0.015 - sinkY, z, o.w, 0.03, o.d);
      put(ring, ox, 0.045 - sinkY, z, o.w * 1.08, o.d * 1.08, 1, Math.PI / 2, 0, 0, P.amber);
      const pulse = 0.55 + 0.45 * Math.sin(t * 5 + s);
      put(warning, ox - o.w * 0.32, 0.055 - sinkY, z + o.d * 0.52, o.w * 0.28, 0.02, 0.12, 0, 0, 0, P.amber);
      put(warning, ox + o.w * 0.32, 0.055 - sinkY, z + o.d * 0.52, o.w * 0.28, 0.02, 0.12, 0, 0, 0, P.amber);
      ring.mesh.visible = pulse > 0.2;
      return;
    }
    if (o.traffic && !o.active) {
      put(warning, ox, 0.06 - sinkY, z + o.d * 0.7, o.w * 0.9, 0.02, 0.16, 0, 0, 0, P.amber);
      if (o.traffic.role === 'walker') {
        const curbX = ox + (o.lane === 1 ? -1.35 : 1.35);
        put(ped, curbX, 0.95 - sinkY, z, 0.42, 0.7, 0.3, 0, 0, 0, P.trainStripe);
        put(head, curbX, 1.45 - sinkY, z, 0.3, 0.3, 0.3, 0, 0, 0, P.warm);
      }
      return;
    }
    if (o.obsRef === 'obs_crosswalk_walker') {
      const step = Math.sin(t * 9 + s) * 0.22;
      put(shadow, ox, 0.025 - sinkY, z, 0.9, 0.55, 1, -Math.PI / 2);
      put(ped, ox, 0.95 - sinkY, z, 0.42, 0.7, 0.3, 0, 0, 0, P.trainStripe);
      put(head, ox, 1.45 - sinkY, z, 0.3, 0.3, 0.3, 0, 0, 0, P.warm);
      put(ped, ox - 0.13, 0.36 - sinkY, z + step, 0.14, 0.58, 0.16, step * 2.2, 0, 0, P.darkMetal);
      put(ped, ox + 0.13, 0.36 - sinkY, z - step, 0.14, 0.58, 0.16, -step * 2.2, 0, 0, P.darkMetal);
      put(ped, ox - 0.28, 0.95 - sinkY, z - step, 0.12, 0.55, 0.14, -step * 2, 0, 0, P.trainStripe);
      put(ped, ox + 0.28, 0.95 - sinkY, z + step, 0.12, 0.55, 0.14, step * 2, 0, 0, P.trainStripe);
      return;
    }
    if (o.obsRef === 'obs_cutaway_rusher') {
      put(shadow, ox, 0.025 - sinkY, z, o.w * 1.1, o.d * 1.05, 1, -Math.PI / 2);
      put(car, ox, 0.62 - sinkY, z, o.w, 0.72, o.d, 0, 0, 0, P.amber);
      put(car, ox, 1.08 - sinkY, z - 0.15, o.w * 0.82, 0.42, o.d * 0.52, 0, 0, 0, P.trainStripe);
      put(glass, ox, 1.12 - sinkY, z + o.d * 0.28, o.w * 0.72, 0.3, 0.06, 0, 0, 0, P.windowCool);
      for (const dx of [-0.52, 0.52]) for (const dz of [-0.32, 0.32]) {
        put(wheels, ox + dx * o.w, 0.3 - sinkY, z + dz * o.d, 0.46, 0.18, 0.46, t * 12, 0, Math.PI / 2, P.darkMetal);
      }
      for (const dx of [-0.32, 0.32]) {
        put(lights, ox + dx * o.w, 0.68 - sinkY, z + o.d / 2 + 0.03, 0.28, 0.18, 0.06, 0, 0, 0, P.warm);
        put(lights, ox + dx * o.w, 0.68 - sinkY, z - o.d / 2 - 0.03, 0.24, 0.14, 0.06, 0, 0, 0, P.red);
      }
    }
  }

  return {
    handles,
    beginFrame() { for (const slot of slots) slot.n = 0; },
    emit,
    endFrame() {
      for (const slot of slots) {
        slot.mesh.count = slot.n;
        slot.mesh.visible = slot.n > 0;
        slot.mesh.instanceMatrix.needsUpdate = true;
        if (slot.mesh.instanceColor) slot.mesh.instanceColor.needsUpdate = true;
      }
    },
  };
}
