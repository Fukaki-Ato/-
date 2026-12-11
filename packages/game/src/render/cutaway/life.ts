import * as THREE from 'three';
import type { SceneryProps } from '../sceneryProps.js';
import { Diorama, Layer, rnd, toonMats } from '../konbini/kit.js';
import { P } from './palette.js';

const LOOP = 200, WRAP_Z = 14;
const wrapZ = (z: number): number => z - Math.ceil((z - WRAP_Z) / LOOP) * LOOP;

function personModel(): Diorama {
  const d = new Diorama();
  d.box('body', 0.34, 0.62, 0.24, 0, 0.92, 0, P.trainStripe);
  d.blob('body', 0.16, 0.18, 0.16, 0, 1.4, 0, P.warm, 1);
  d.box('body', 0.12, 0.55, 0.14, -0.1, 0.34, 0, P.darkMetal);
  d.box('body', 0.12, 0.55, 0.14, 0.1, 0.34, 0, P.darkMetal);
  return d;
}

export function createCutawayLife(scene: THREE.Scene): SceneryProps {
  const mats = toonMats(0.72);
  const ramp = (mats.body as THREE.MeshToonMaterial).gradientMap;
  const people = new Layer(scene, personModel().geometry('body')!, mats.body, 36, (i, t, out) => {
    const side = i % 2 === 0 ? 1 : -1;
    const level = (i / 2) % 3;
    const baseZ = -8 - i * 5.4;
    const speed = 0.7 + rnd(i, 71) * 0.5;
    out.x = side * (level === 0 ? 10.95 : level === 1 ? 6.2 : 6.8);
    out.y = level === 0 ? 0.28 : level === 1 ? -2.08 : -4.86;
    out.z = wrapZ(baseZ + scroll + t * speed * (side === 1 ? 1 : -1));
    out.ry = side === 1 ? Math.PI : 0;
    out.s = 0.9 + rnd(i, 73) * 0.18;
    out.sway = Math.sin(t * 7 + i) * 0.035;
  });
  const steps = new Layer(scene, new THREE.BoxGeometry(1.7, 0.14, 0.34),
    new THREE.MeshStandardMaterial({ color: P.metal, roughness: 0.42, metalness: 0.65 }), 56, (i, t, out) => {
      const escalator = (i / 14) | 0;
      const step = i % 14;
      const side = escalator % 2 === 0 ? 1 : -1;
      const block = escalator < 2 ? -60 : -160;
      const u = (step / 14 + t * 0.11) % 1;
      out.x = side * 6.0;
      out.y = -u * 2.2 + 0.08;
      out.z = wrapZ(block + 18 - u * 12 + scroll);
      out.ry = 0;
      out.s = 1;
    });
  let scroll = 0;
  return {
    update(move, t) {
      scroll = (scroll + move) % LOOP;
      people.update(t);
      steps.update(t);
    },
    dispose() {
      people.mesh.dispose();
      steps.mesh.dispose();
      ramp?.dispose();
    },
  };
}
