import * as THREE from 'three';
import type { CutawayMaterials } from './types.js';
import { GROUND_Y } from './structure.js';
import { addGlow, box, cylinder, makeGlowTexture, mergeStaticMeshes, mulberry32, plane } from './utils.js';

export interface TrafficSignal {
  red: THREE.Mesh<THREE.SphereGeometry, THREE.MeshBasicMaterial>;
  yellow: THREE.Mesh<THREE.SphereGeometry, THREE.MeshBasicMaterial>;
  green: THREE.Mesh<THREE.SphereGeometry, THREE.MeshBasicMaterial>;
}

function addLaneMarkings(parent: THREE.Object3D, materials: CutawayMaterials): void {
  const dashGeometry = new THREE.BoxGeometry(1.15, 0.025, 0.09);
  const dashes = new THREE.InstancedMesh(dashGeometry, materials.white, 26);
  const matrix = new THREE.Matrix4();
  let index = 0;
  for (const z of [0.15, 3.85]) {
    for (let x = -15; x <= 15; x += 2.4) {
      matrix.makeTranslation(x, GROUND_Y + 0.24, z);
      dashes.setMatrixAt(index++, matrix);
    }
  }
  dashes.count = index;
  parent.add(dashes);
  const stripeGeometry = new THREE.BoxGeometry(0.34, 0.028, 5.4);
  const stripes = new THREE.InstancedMesh(stripeGeometry, materials.white, 9);
  for (let i = 0; i < 9; i++) {
    matrix.makeTranslation(4.1 + i * 0.55, GROUND_Y + 0.25, 2.0);
    stripes.setMatrixAt(i, matrix);
  }
  parent.add(stripes);
  box(parent, [31.5, 0.025, 0.08], [0, GROUND_Y + 0.245, 2.0], materials.yellow);
}

function addLamp(parent: THREE.Object3D, materials: CutawayMaterials, x: number, z: number, glow: THREE.Texture): void {
  cylinder(parent, 0.07, 3.6, [x, GROUND_Y + 1.8, z], materials.darkMetal, 10);
  box(parent, [0.85, 0.08, 0.08], [x + 0.35, GROUND_Y + 3.55, z], materials.darkMetal);
  box(parent, [0.42, 0.12, 0.28], [x + 0.72, GROUND_Y + 3.48, z], materials.warmGlow);
  addGlow(parent, new THREE.Vector3(x + 0.72, GROUND_Y + 3.42, z), 0xffbf78, 2.0, glow);
}

function addSignal(parent: THREE.Object3D, materials: CutawayMaterials, x: number, z: number, rotation: number): TrafficSignal {
  const group = new THREE.Group();
  group.position.set(x, GROUND_Y, z);
  group.rotation.y = rotation;
  parent.add(group);
  cylinder(group, 0.07, 3.1, [0, 1.55, 0], materials.darkMetal, 10);
  box(group, [0.46, 1.25, 0.38], [0, 3.0, 0], materials.black);
  const makeBulb = (color: number, y: number) => {
    const material = new THREE.MeshBasicMaterial({ color, toneMapped: false });
    const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.14, 12, 8), material);
    bulb.position.set(0, y, 0.22);
    bulb.userData.dynamic = true;
    group.add(bulb);
    return bulb;
  };
  return {
    red: makeBulb(0x3a1412, 3.35),
    yellow: makeBulb(0x3a2b12, 3.0),
    green: makeBulb(0x123b25, 2.65),
  };
}

function addTree(parent: THREE.Object3D, materials: CutawayMaterials, x: number, z: number, seed: number): void {
  const random = mulberry32(seed);
  box(parent, [1.15, 0.28, 1.15], [x, GROUND_Y + 0.28, z], materials.concrete);
  cylinder(parent, 0.12, 1.7, [x, GROUND_Y + 1.0, z], materials.darkMetal, 8);
  const foliageMaterial = materials.seat.clone();
  foliageMaterial.color.set('#315d49');
  foliageMaterial.roughness = 0.92;
  for (let i = 0; i < 3; i++) {
    const foliage = new THREE.Mesh(new THREE.DodecahedronGeometry(0.62 + random() * 0.22, 1), foliageMaterial);
    foliage.position.set(x + (random() - 0.5) * 0.65, GROUND_Y + 2.0 + random() * 0.55, z + (random() - 0.5) * 0.55);
    foliage.scale.set(1, 1.15 + random() * 0.25, 1);
    foliage.castShadow = true;
    parent.add(foliage);
  }
}

function addBusStop(parent: THREE.Object3D, materials: CutawayMaterials): void {
  box(parent, [4.2, 0.16, 1.5], [10.4, GROUND_Y + 2.45, 7.2], materials.darkMetal);
  for (const x of [8.5, 12.3]) cylinder(parent, 0.06, 2.4, [x, GROUND_Y + 1.2, 7.6], materials.metal, 8);
  box(parent, [3.7, 1.6, 0.08], [10.4, GROUND_Y + 1.35, 7.75], materials.glass);
  box(parent, [2.6, 0.16, 0.5], [10.4, GROUND_Y + 0.72, 7.15], materials.seat);
  box(parent, [0.12, 2.4, 0.12], [12.6, GROUND_Y + 1.2, 6.5], materials.darkMetal);
  const sign = plane(parent, [0.8, 0.8], [12.6, GROUND_Y + 2.25, 6.56],
    new THREE.MeshBasicMaterial({ map: makeGlowTexture(), color: 0x74d9ff, transparent: true, toneMapped: false }));
  (sign.material as THREE.MeshBasicMaterial).depthWrite = false;
}

export function createStreet(scene: THREE.Scene, materials: CutawayMaterials): { signals: TrafficSignal[] } {
  const group = new THREE.Group();
  group.name = 'street-level';
  scene.add(group);
  box(group, [32, 0.22, 6.2], [0, GROUND_Y + 0.11, 2.0], materials.asphalt);
  box(group, [32, 0.28, 2.0], [0, GROUND_Y + 0.14, -2.0], materials.paleConcrete);
  box(group, [32, 0.28, 2.2], [0, GROUND_Y + 0.14, 6.2], materials.paleConcrete);
  addLaneMarkings(group, materials);
  const glow = makeGlowTexture();
  for (const x of [-12, -4, 4, 12]) {
    addLamp(group, materials, x, -1.0, glow);
    addLamp(group, materials, x + 1.5, 5.25, glow);
  }
  for (const [x, z, seed] of [[-13, 6.4, 1], [-3.5, 6.5, 2], [7.6, 6.5, 3], [13.8, -2.1, 4]] as const) {
    addTree(group, materials, x, z, seed);
  }
  addBusStop(group, materials);
  const signals = [
    addSignal(group, materials, 3.4, -0.7, 0),
    addSignal(group, materials, 6.0, 4.8, Math.PI),
  ];
  for (const x of [-10, -2, 9]) {
    box(group, [0.55, 0.75, 0.55], [x, GROUND_Y + 0.55, 6.7], materials.darkMetal);
    box(group, [0.6, 0.08, 0.6], [x, GROUND_Y + 0.95, 6.7], materials.metal);
  }
  mergeStaticMeshes(group);
  return { signals };
}
