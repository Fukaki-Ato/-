import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import type { CutawayMaterials } from './types.js';
import { GROUND_Y } from './structure.js';
import { box, cylinder, makeSignTexture, mergeStaticMeshes, mulberry32, plane } from './utils.js';

interface BuildingSpec {
  x: number;
  width: number;
  height: number;
  color: number;
  shop: string;
  subtitle: string;
  sign: string;
}

const SPECS: BuildingSpec[] = [
  { x: -12.6, width: 4.6, height: 8.2, color: 0x8a5f4f, shop: 'NOODLE', subtitle: '深夜面馆', sign: '#ffd39a' },
  { x: -7.7, width: 4.5, height: 11.4, color: 0x6f7b82, shop: 'BOOKS', subtitle: '夜读书店', sign: '#bfe8ff' },
  { x: -2.8, width: 4.6, height: 7.6, color: 0x9b846d, shop: 'CAFE', subtitle: 'COFFEE & STORIES', sign: '#ffe0b0' },
  { x: 2.2, width: 4.8, height: 12.6, color: 0x5e6973, shop: 'METRO', subtitle: 'CITY TRANSIT', sign: '#9edcff' },
  { x: 7.4, width: 4.6, height: 9.3, color: 0x876557, shop: 'RECORDS', subtitle: 'VINYL & TAPES', sign: '#ffc98f' },
  { x: 12.5, width: 4.5, height: 8.0, color: 0x727d6a, shop: 'FLOWERS', subtitle: 'NIGHT BLOOM', sign: '#ffd7a0' },
];

function addWindows(
  parent: THREE.Object3D,
  materials: CutawayMaterials,
  spec: BuildingSpec,
  random: () => number,
): void {
  const warm: THREE.Matrix4[] = [];
  const cool: THREE.Matrix4[] = [];
  const cols = Math.max(3, Math.floor(spec.width / 0.85));
  const rows = Math.floor((spec.height - 2.4) / 1.25);
  const matrix = new THREE.Matrix4();
  for (let row = 0; row < rows; row++) {
    for (let col = 0; col < cols; col++) {
      if (random() < 0.24) continue;
      const x = spec.x - spec.width / 2 + 0.55 + col * ((spec.width - 1.1) / Math.max(1, cols - 1));
      const y = GROUND_Y + 2.65 + row * 1.25;
      matrix.makeTranslation(x, y, -4.66);
      (random() < 0.72 ? warm : cool).push(matrix.clone());
    }
  }
  const geometry = new THREE.PlaneGeometry(0.5, 0.72);
  for (const [matrices, material] of [[warm, materials.windowWarm], [cool, materials.windowCool]] as const) {
    if (!matrices.length) continue;
    const mesh = new THREE.InstancedMesh(geometry, material, matrices.length);
    matrices.forEach((value, index) => mesh.setMatrixAt(index, value));
    mesh.instanceMatrix.needsUpdate = true;
    parent.add(mesh);
  }
}

function addShopfront(parent: THREE.Object3D, materials: CutawayMaterials, spec: BuildingSpec): void {
  const frontZ = -4.58;
  box(parent, [spec.width - 0.45, 1.9, 0.12], [spec.x, GROUND_Y + 1.05, frontZ], materials.glass);
  box(parent, [spec.width - 0.2, 0.16, 0.7], [spec.x, GROUND_Y + 2.15, frontZ + 0.22], materials.darkMetal);
  const awning = box(parent, [spec.width - 0.3, 0.12, 1.05], [spec.x, GROUND_Y + 2.0, frontZ + 0.45], materials.seat);
  awning.rotation.x = -0.16;
  const texture = makeSignTexture(spec.shop, spec.subtitle, spec.sign, '#14202b');
  const sign = plane(parent, [spec.width - 0.5, 1.25], [spec.x, GROUND_Y + 2.9, frontZ + 0.08],
    new THREE.MeshBasicMaterial({ map: texture, toneMapped: false }));
  sign.name = `shop-${spec.shop}`;
  for (let i = 0; i < 3; i++) {
    box(parent, [0.07, 1.7, 0.08], [spec.x - spec.width / 2 + 0.55 + i * (spec.width - 1.1) / 2, GROUND_Y + 1.0, frontZ + 0.1], materials.darkMetal);
  }
}

function addRoof(parent: THREE.Object3D, materials: CutawayMaterials, spec: BuildingSpec, index: number): void {
  const top = GROUND_Y + spec.height;
  box(parent, [spec.width + 0.15, 0.22, 5.55], [spec.x, top + 0.05, -7.4], materials.roof);
  if (index % 2 === 0) {
    cylinder(parent, 0.72, 1.35, [spec.x + 0.9, top + 0.85, -8.0], materials.metal, 14);
    cylinder(parent, 0.78, 0.12, [spec.x + 0.9, top + 1.55, -8.0], materials.darkMetal, 14);
  } else {
    box(parent, [1.25, 0.65, 0.9], [spec.x - 0.8, top + 0.45, -8.1], materials.metal);
    box(parent, [0.8, 0.4, 0.7], [spec.x + 0.8, top + 0.32, -6.8], materials.darkMetal);
  }
  for (let i = 0; i < 4; i++) {
    box(parent, [0.06, 0.55, 0.06], [spec.x - spec.width / 2 + 0.25 + i * (spec.width - 0.5) / 3, top + 0.38, -4.85], materials.metal);
  }
  box(parent, [spec.width - 0.4, 0.06, 0.06], [spec.x, top + 0.65, -4.85], materials.metal);
}

export function createBuildings(scene: THREE.Scene, materials: CutawayMaterials): THREE.Group {
  const group = new THREE.Group();
  group.name = 'city-buildings';
  scene.add(group);
  const random = mulberry32(20261114);
  SPECS.forEach((spec, index) => {
    const bodyMaterial = materials.brick.clone();
    bodyMaterial.color.setHex(spec.color);
    const body = new THREE.Mesh(new RoundedBoxGeometry(spec.width, spec.height, 5.4, 2, 0.08), bodyMaterial);
    body.position.set(spec.x, GROUND_Y + spec.height / 2, -7.4);
    body.castShadow = body.receiveShadow = true;
    group.add(body);
    box(group, [spec.width + 0.12, 0.35, 5.55], [spec.x, GROUND_Y + 0.18, -7.4], materials.paleConcrete);
    addWindows(group, materials, spec, random);
    addShopfront(group, materials, spec);
    addRoof(group, materials, spec, index);
  });
  mergeStaticMeshes(group);
  return group;
}
