import * as THREE from 'three';
import { trafficLightAt } from '@tr/game/core/sim/traffic.js';
import type { SceneryProps } from '../sceneryProps.js';
import { Diorama, Layer, rnd, toonMats, writeSpot, type Spot } from '../konbini/kit.js';
import { P } from './palette.js';

const LOOP = 200, WRAP_Z = 14;
const wrapZ = (z: number): number => z - Math.ceil((z - WRAP_Z) / LOOP) * LOOP;

function carModel(): Diorama {
  const d = new Diorama();
  d.box('body', 1.25, 0.42, 2.5, 0, 0.48, 0, P.metal);
  d.box('glass', 1.05, 0.38, 1.25, 0, 0.86, -0.1, P.windowCool);
  d.box('body', 0.95, 0.08, 0.8, 0, 1.08, -0.1, P.metal);
  for (const x of [-0.62, 0.62]) for (const z of [-0.78, 0.78]) {
    d.cyl('body', 0.22, 0.22, 0.14, 10, x, 0.28, z, P.darkMetal, { rz: Math.PI / 2 });
  }
  for (const x of [-0.42, 0.42]) {
    d.box('glow', 0.2, 0.12, 0.05, x, 0.55, -1.27, P.warm);
    d.box('glow', 0.18, 0.1, 0.05, x, 0.55, 1.27, P.red);
  }
  return d;
}

function taxiModel(): Diorama {
  const d = carModel();
  d.box('body', 1.18, 0.12, 2.42, 0, 0.72, 0, P.amber);
  d.box('glow', 0.42, 0.16, 0.22, 0, 1.22, -0.1, P.warm);
  return d;
}

function busModel(): Diorama {
  const d = new Diorama();
  d.box('body', 1.55, 1.25, 5.2, 0, 0.92, 0, P.trainStripe);
  d.box('glass', 1.58, 0.55, 4.6, 0, 1.45, 0, P.windowCool);
  d.box('body', 1.6, 0.14, 5.25, 0, 1.82, 0, P.concrete);
  for (const x of [-0.78, 0.78]) for (const z of [-1.7, 1.7]) {
    d.cyl('body', 0.3, 0.3, 0.16, 10, x, 0.34, z, P.darkMetal, { rz: Math.PI / 2 });
  }
  for (const x of [-0.5, 0.5]) {
    d.box('glow', 0.22, 0.14, 0.05, x, 0.72, -2.63, P.warm);
    d.box('glow', 0.2, 0.12, 0.05, x, 0.72, 2.63, P.red);
  }
  return d;
}

interface TrafficSpot extends Spot { baseZ: number; direction: -1 | 1 }
interface TrafficGroup { parts: THREE.InstancedMesh[]; at: TrafficSpot[]; speed: number }

export function createCutawayTraffic(scene: THREE.Scene): SceneryProps {
  const mats = toonMats(0.62);
  const ramp = (mats.body as THREE.MeshToonMaterial).gradientMap;
  const groups: TrafficGroup[] = [];
  const add = (model: Diorama, count: number, salt: number, speed: number, bus = false): void => {
    const at: TrafficSpot[] = [];
    for (let i = 0; i < count; i++) {
      const side = i % 2 === 0 ? 1 : -1;
      const direction: -1 | 1 = side === 1 ? 1 : -1;
      const baseZ = -12 - i * (LOOP / count) - rnd(i, salt + 3) * 8;
      at.push({
        x: side * (bus ? 13.0 : 12.0 + rnd(i, salt + 2) * 2.0),
        y: 0.16,
        z: baseZ,
        baseZ,
        direction,
        ry: direction === 1 ? Math.PI : 0,
        s: bus ? 1 : 0.86 + rnd(i, salt + 4) * 0.22,
      });
    }
    groups.push({ parts: model.place(scene, mats, at), at, speed });
  };
  add(carModel(), 8, 10, 7.5);
  add(taxiModel(), 4, 30, 8.5);
  add(busModel(), 2, 50, 5.8, true);

  const signal = new Layer(scene, new THREE.SphereGeometry(0.13, 8, 6),
    new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false }), 12, (i, t, out) => {
      const pole = (i / 3) | 0;
      const side = pole % 2 === 0 ? 1 : -1;
      const x = pole < 2 ? 11.2 : 14.8;
      const baseZ = pole % 2 === 0 ? -10 : 30;
      out.x = side * x;
      out.y = 2.45 + (2 - (i % 3)) * 0.28;
      out.z = wrapZ(baseZ + scroll);
      out.ry = 0;
      out.s = 1;
      void t;
    });
  const tmp = new THREE.Color();
  let scroll = 0;
  const owned = [...groups.flatMap(g => g.parts), signal.mesh];
  return {
    update(move, t) {
      scroll = (scroll + move) % LOOP;
      for (const group of groups) {
        for (let i = 0; i < group.at.length; i++) {
          const p = group.at[i]!;
          p.z = wrapZ(p.baseZ + scroll + t * group.speed * p.direction);
          for (const mesh of group.parts) writeSpot(mesh, i, p);
        }
        for (const mesh of group.parts) mesh.instanceMatrix.needsUpdate = true;
      }
      signal.update(t);
      const light = trafficLightAt(t);
      for (let i = 0; i < 12; i++) {
        const bulb = i % 3;
        const active = bulb === 0 ? light === 'red' : bulb === 1 ? light === 'yellow' : light === 'green';
        signal.tint(i, tmp.set(active ? (bulb === 0 ? P.red : bulb === 1 ? P.amber : P.green) : 0x182028));
      }
      signal.flushColors();
    },
    dispose() {
      for (const mesh of owned) mesh.dispose();
      ramp?.dispose();
    },
  };
}
