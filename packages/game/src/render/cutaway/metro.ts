import * as THREE from 'three';
import type { SceneryProps } from '../sceneryProps.js';
import { Diorama, Layer, toonMats, writeSpot, type Spot } from '../konbini/kit.js';
import { P } from './palette.js';

const LOOP = 200, WRAP_Z = 14;
const wrapZ = (z: number): number => z - Math.ceil((z - WRAP_Z) / LOOP) * LOOP;

/** 24s 周期：进站 6s、停靠开门 6s、离站 6s、幕外复位 6s。 */
export function cutawayTrainZ(time: number, offset = 0): number {
  const t = (time + offset) % 24;
  if (t < 6) return THREE.MathUtils.lerp(-92, -18, t * t * (3 - 2 * t) / 6);
  if (t < 12) return -18;
  if (t < 18) return THREE.MathUtils.lerp(-18, 92, ((t - 12) / 6) ** 2 * (3 - 2 * ((t - 12) / 6)));
  return 92;
}

export function cutawayDoorOpen(time: number): number {
  const t = time % 24;
  return t >= 6 && t < 12 ? Math.min(1, (t - 6) / 0.8, (12 - t) / 0.8) : 0;
}

function trainModel(lower = false): Diorama {
  const d = new Diorama();
  const cars = lower ? [-3.0, 3.0] : [-5.6, 0, 5.6];
  for (const z of cars) {
    d.box('glow', 2.25, 2.05, 5.25, 0, 1.18, z, P.train);
    d.box('body', 2.3, 0.16, 5.3, 0, 2.28, z, P.concrete);
    d.box('glow', 2.3, 0.18, 5.3, 0, 0.28, z, P.trainStripe);
    for (const side of [-1, 1]) {
      for (const dz of [-1.6, 0, 1.6]) d.box('glow', 0.04, 0.62, 0.78, side * 1.14, 1.55, z + dz, P.windowCool);
      for (const dz of [-1.25, 1.25]) d.box('body', 0.05, 1.55, 0.72, side * 1.16, 1.15, z + dz, P.darkMetal);
    }
  }
  const front = cars[cars.length - 1]! + 2.65;
  for (const x of [-0.72, 0.72]) d.box('glow', 0.24, 0.18, 0.06, x, 0.95, front, P.warm);
  return d;
}

export function createCutawayMetro(scene: THREE.Scene): SceneryProps {
  const mats = toonMats(0.72);
  const ramp = (mats.body as THREE.MeshToonMaterial).gradientMap;
  const main = trainModel();
  const lower = trainModel(true);
  const mainSpots: Spot[] = [
    { x: 8.2, y: -5.34, z: -18, ry: 0, s: 1 },
    { x: -8.2, y: -5.34, z: -18, ry: Math.PI, s: 1 },
  ];
  const lowerSpots: Spot[] = [
    { x: 6.8, y: -8.37, z: -40, ry: 0, s: 0.92 },
    { x: -6.8, y: -8.37, z: -40, ry: Math.PI, s: 0.92 },
  ];
  const mainParts = main.place(scene, mats, mainSpots);
  const lowerParts = lower.place(scene, mats, lowerSpots);
  const crossSpots: Spot[] = [
    { x: -12, y: -6.2, z: -30, ry: Math.PI / 2, s: 0.9 },
    { x: 12, y: -6.2, z: -130, ry: Math.PI / 2, s: 0.9 },
  ];
  const crossParts = main.place(scene, mats, crossSpots);
  mainParts.forEach(mesh => { mesh.name = 'cutaway:main-train'; });
  lowerParts.forEach(mesh => { mesh.name = 'cutaway:lower-train'; });
  crossParts.forEach(mesh => { mesh.name = 'cutaway:cross-train'; });

  const doors = new Layer(scene, new THREE.BoxGeometry(0.05, 1.45, 0.66),
    new THREE.MeshBasicMaterial({ color: P.warm, toneMapped: false }), 24, (i, t, out) => {
      const side = i < 12 ? 1 : -1;
      const local = i % 12;
      const car = (local / 4) | 0;
      const door = local % 4;
      const z = cutawayTrainZ(t, side === 1 ? 6 : 14) + (car - 1) * 5.6 + (door < 2 ? -1.25 : 1.25);
      out.x = side * 9.38;
      out.y = -4.18;
      out.z = wrapZ(z + scroll);
      out.ry = 0;
      out.s = 0.96 + cutawayDoorOpen(t) * 0.04;
    });
  let scroll = 0;
  const owned = [...mainParts, ...lowerParts, ...crossParts, doors.mesh];
  return {
    update(move, t) {
      scroll = (scroll + move) % LOOP;
      for (let i = 0; i < mainSpots.length; i++) {
        const p = mainSpots[i]!;
        p.z = wrapZ(cutawayTrainZ(t, i === 0 ? 6 : 14) + scroll);
        for (const mesh of mainParts) writeSpot(mesh, i, p);
      }
      for (let i = 0; i < lowerSpots.length; i++) {
        const p = lowerSpots[i]!;
        p.z = wrapZ(-20 + ((t * 11 + i * 90 + scroll) % 180));
        for (const mesh of lowerParts) writeSpot(mesh, i, p);
      }
      for (let i = 0; i < crossSpots.length; i++) {
        const p = crossSpots[i]!;
        p.x = -14 + ((t * 5.5 + i * 14 + scroll) % 28);
        p.z = wrapZ((i === 0 ? -60 : -160) + 30 + scroll);
        for (const mesh of crossParts) writeSpot(mesh, i, p);
      }
      for (const mesh of [...mainParts, ...lowerParts, ...crossParts]) mesh.instanceMatrix.needsUpdate = true;
      doors.update(t);
      const open = cutawayDoorOpen(t);
      doors.mesh.visible = open > 0.02;
    },
    dispose() {
      for (const mesh of owned) mesh.dispose();
      ramp?.dispose();
    },
  };
}
