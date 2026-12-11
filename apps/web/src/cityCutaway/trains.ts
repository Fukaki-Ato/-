import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import type { AnimatedLayer, CutawayMaterials } from './types.js';
import { LOWER_Y, PLATFORM_Y } from './structure.js';
import { box, mergeStaticMeshes, smoothstep } from './utils.js';

interface TrainCar {
  group: THREE.Group;
  doors: Array<{ mesh: THREE.Mesh; closedX: number; direction: -1 | 1 }>;
}

function createCar(parent: THREE.Object3D, materials: CutawayMaterials, x: number, lower = false): TrainCar {
  const group = new THREE.Group();
  group.position.x = x;
  parent.add(group);
  const width = lower ? 2.25 : 2.35;
  const height = lower ? 2.15 : 2.45;
  const length = 5.25;
  const bodyMaterial = new THREE.MeshStandardMaterial({
    color: 0x8fa8b8, roughness: 0.48, metalness: 0.35,
  });
  const body = new THREE.Mesh(new RoundedBoxGeometry(length, height, width, 2, 0.16), bodyMaterial);
  body.position.y = height / 2 + 0.28;
  body.castShadow = true;
  group.add(body);
  box(group, [length - 0.3, 0.18, width + 0.04], [0, 0.55, 0], materials.darkMetal);
  box(group, [length - 0.25, 0.12, width + 0.06], [0, height + 0.12, 0], materials.white);
  for (const side of [-1, 1]) {
    box(group, [length - 0.25, 0.22, 0.04], [0, 0.86, side * (width / 2 + 0.035)], materials.seat);
    box(group, [length - 0.25, 0.05, 0.05], [0, 1.0, side * (width / 2 + 0.045)], materials.coolGlow);
  }
  box(group, [1.1, 0.24, 0.04], [length / 2 - 0.45, height * 0.78, width / 2 + 0.04], materials.coolGlow);
  box(group, [length - 0.4, 0.16, width + 0.05], [0, height + 0.18, 0], materials.metal);
  for (const side of [-1, 1]) {
    for (let i = 0; i < 5; i++) {
      box(group, [0.62, 0.62, 0.04], [-1.85 + i * 0.92, height * 0.62, side * (width / 2 + 0.02)],
        i % 2 === 0 ? materials.windowWarm : materials.windowCool);
    }
  }
  const doors: TrainCar['doors'] = [];
  for (const doorX of [-1.25, 1.25]) {
    for (const side of [-1, 1]) {
      for (const direction of [-1, 1] as const) {
        const mesh = box(group, [0.42, 1.65, 0.06], [doorX + direction * 0.22, 1.28, side * (width / 2 + 0.05)], materials.metal);
        mesh.userData.dynamic = true;
        doors.push({ mesh, closedX: mesh.position.x, direction });
      }
    }
  }
  mergeStaticMeshes(group);
  return { group, doors };
}

function createHeadlight(parent: THREE.Object3D, materials: CutawayMaterials, x: number, y: number, z: number): void {
  box(parent, [0.08, 0.2, 0.28], [x, y, z], materials.warmGlow);
  const cone = new THREE.Mesh(
    new THREE.ConeGeometry(0.75, 4.2, 18, 1, true),
    new THREE.MeshBasicMaterial({ color: 0xffe1aa, transparent: true, opacity: 0.075, depthWrite: false, blending: THREE.AdditiveBlending }),
  );
  cone.rotation.z = -Math.PI / 2;
  cone.position.set(x + 2.1, y, z);
  parent.add(cone);
}

function createMainTrain(scene: THREE.Scene, materials: CutawayMaterials): AnimatedLayer {
  const group = new THREE.Group();
  group.name = 'main-line-train';
  group.position.set(-26, PLATFORM_Y + 0.05, 4.0);
  scene.add(group);
  const cars = [-5.55, 0, 5.55].map(x => createCar(group, materials, x));
  createHeadlight(group, materials, 8.28, 1.05, -0.68);
  createHeadlight(group, materials, 8.28, 1.05, 0.68);
  const light = new THREE.PointLight(0xffd39a, 16, 9, 2);
  light.position.set(8.5, 1.1, 0);
  group.add(light);
  return {
    update(time) {
      const t = time % 30;
      let x = -26;
      if (t < 8) x = THREE.MathUtils.lerp(-26, -1.4, smoothstep(0, 8, t));
      else if (t < 18) x = -1.4;
      else if (t < 26) x = THREE.MathUtils.lerp(-1.4, 26, smoothstep(18, 26, t));
      group.position.x = x;
      const open = smoothstep(9.2, 10.4, t) * (1 - smoothstep(15.8, 17.0, t));
      for (const car of cars) {
        for (const door of car.doors) {
          door.mesh.position.x = door.closedX + door.direction * open * 0.38;
        }
      }
    },
  };
}

function createLowerTrain(scene: THREE.Scene, materials: CutawayMaterials): AnimatedLayer {
  const group = new THREE.Group();
  group.name = 'lower-line-train';
  group.position.set(-22, LOWER_Y + 0.05, 8.6);
  scene.add(group);
  createCar(group, materials, -2.7, true);
  createCar(group, materials, 2.7, true);
  createHeadlight(group, materials, 5.45, 0.95, -0.62);
  createHeadlight(group, materials, 5.45, 0.95, 0.62);
  const light = new THREE.PointLight(0xbfe8ff, 18, 10, 2);
  light.position.set(5.6, 1.0, 0);
  group.add(light);
  return {
    update(time) {
      const t = time % 22;
      group.position.x = THREE.MathUtils.lerp(-22, 22, t / 22);
    },
  };
}

export function createTrains(scene: THREE.Scene, materials: CutawayMaterials): AnimatedLayer[] {
  return [createMainTrain(scene, materials), createLowerTrain(scene, materials)];
}
