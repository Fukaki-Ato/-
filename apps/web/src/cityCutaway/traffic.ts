import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import type { AnimatedLayer, CutawayMaterials } from './types.js';
import { GROUND_Y } from './structure.js';
import type { TrafficSignal } from './street.js';
import { box, cylinder, mergeStaticMeshes, mulberry32 } from './utils.js';

type SignalState = 'green' | 'yellow' | 'red';

export function signalState(time: number): SignalState {
  const phase = time % 18;
  if (phase < 7) return 'green';
  if (phase < 9) return 'yellow';
  return 'red';
}

interface Vehicle {
  group: THREE.Group;
  x: number;
  speed: number;
  maxSpeed: number;
  direction: -1 | 1;
  length: number;
}

function createVehicle(parent: THREE.Object3D, materials: CutawayMaterials, kind: 'car' | 'taxi' | 'bus'): THREE.Group {
  const group = new THREE.Group();
  parent.add(group);
  const bodyMaterial = kind === 'taxi' ? materials.yellow : kind === 'bus' ? materials.seat : materials.metal;
  if (kind === 'bus') {
    const body = new THREE.Mesh(new RoundedBoxGeometry(4.8, 1.45, 1.35, 2, 0.12), bodyMaterial);
    body.position.y = 0.95;
    body.castShadow = true;
    group.add(body);
    box(group, [4.2, 0.55, 1.38], [0, 1.45, 0], materials.glass);
    box(group, [4.9, 0.18, 1.4], [0, 1.78, 0], materials.white);
    for (const x of [-1.6, 0, 1.6]) box(group, [0.08, 0.62, 1.4], [x, 1.42, 0], materials.darkMetal);
  } else {
    const body = new THREE.Mesh(new RoundedBoxGeometry(2.25, 0.55, 1.05, 2, 0.12), bodyMaterial);
    body.position.y = 0.52;
    body.castShadow = true;
    group.add(body);
    const cabin = new THREE.Mesh(new RoundedBoxGeometry(1.2, 0.5, 0.9, 2, 0.1), materials.glass);
    cabin.position.set(-0.1, 0.98, 0);
    group.add(cabin);
    box(group, [0.7, 0.06, 0.94], [-0.1, 1.24, 0], bodyMaterial);
    if (kind === 'taxi') box(group, [0.42, 0.16, 0.24], [-0.1, 1.36, 0], materials.warmGlow);
  }
  const wheelPositions = kind === 'bus' ? [-1.55, 1.55] : [-0.72, 0.72];
  for (const x of wheelPositions) {
    for (const z of [-0.55, 0.55]) {
      const wheel = cylinder(group, kind === 'bus' ? 0.32 : 0.24, 0.16, [x, 0.32, z], materials.black, 12);
      wheel.rotation.x = Math.PI / 2;
    }
  }
  const front = kind === 'bus' ? 2.43 : 1.14;
  for (const z of [-0.36, 0.36]) {
    box(group, [0.06, 0.16, 0.2], [front, 0.62, z], materials.warmGlow);
    box(group, [0.06, 0.14, 0.18], [-front, 0.62, z], materials.redGlow);
  }
  mergeStaticMeshes(group);
  return group;
}

function setSignal(signals: TrafficSignal[], state: SignalState): void {
  for (const signal of signals) {
    signal.red.material.color.set(state === 'red' ? 0xff392f : 0x361411);
    signal.yellow.material.color.set(state === 'yellow' ? 0xffb02e : 0x392b12);
    signal.green.material.color.set(state === 'green' ? 0x54ff9a : 0x123b25);
  }
}

export function createTraffic(
  scene: THREE.Scene,
  materials: CutawayMaterials,
  signals: TrafficSignal[],
): AnimatedLayer {
  const group = new THREE.Group();
  group.name = 'street-traffic';
  scene.add(group);
  const random = mulberry32(88);
  const vehicles: Vehicle[] = [];
  const kinds: Array<'car' | 'taxi' | 'bus'> = ['car', 'taxi', 'car', 'bus', 'car', 'taxi'];
  for (const direction of [-1, 1] as const) {
    const z = direction === 1 ? 0.75 : 3.25;
    for (let i = 0; i < 7; i++) {
      const kind = kinds[(i + (direction === 1 ? 0 : 2)) % kinds.length];
      const model = createVehicle(group, materials, kind);
      model.rotation.y = direction === 1 ? 0 : Math.PI;
      model.position.set(0, GROUND_Y + 0.18, z);
      const length = kind === 'bus' ? 4.8 : 2.25;
      vehicles.push({
        group: model,
        x: -20 + i * 6.2 + random() * 1.5,
        speed: 3.5 + random() * 1.5,
        maxSpeed: kind === 'bus' ? 4.2 : 6.0 + random() * 1.2,
        direction,
        length,
      });
    }
  }

  return {
    update(_time, dt) {
      const state = signalState(_time);
      setSignal(signals, state);
      for (const direction of [-1, 1] as const) {
        const lane = vehicles.filter(vehicle => vehicle.direction === direction)
          .sort((a, b) => direction === 1 ? b.x - a.x : a.x - b.x);
        for (let i = 0; i < lane.length; i++) {
          const vehicle = lane[i];
          const leader = lane[(i - 1 + lane.length) % lane.length];
          let gap = leader.x - vehicle.x;
          if (direction === -1) gap = -gap;
          if (gap < 0) gap += 42;
          const stopLine = direction === 1 ? 3.0 : 7.0;
          const distanceToStop = (stopLine - vehicle.x) * direction;
          let desired = vehicle.maxSpeed;
          if (gap < vehicle.length + 4.5) desired = Math.min(desired, Math.max(0, (gap - vehicle.length - 1.2) * 1.4));
          if (state !== 'green' && distanceToStop > 0 && distanceToStop < 8) {
            desired = Math.min(desired, Math.max(0, (distanceToStop - 0.7) * 1.5));
          }
          vehicle.speed += THREE.MathUtils.clamp(desired - vehicle.speed, -7 * dt, 3.2 * dt);
          vehicle.x += vehicle.direction * vehicle.speed * dt;
          if (vehicle.x > 22) vehicle.x = -22;
          if (vehicle.x < -22) vehicle.x = 22;
          vehicle.group.position.x = vehicle.x;
        }
      }
    },
  };
}
