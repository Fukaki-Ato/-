import * as THREE from 'three';
import type { CutawayMaterials } from './types.js';
import { CONCOURSE_Y, GROUND_Y, LOWER_Y, PLATFORM_Y } from './structure.js';
import { box, makeSignTexture, mergeStaticMeshes, plane } from './utils.js';

function addStairs(parent: THREE.Object3D, materials: CutawayMaterials, x: number): void {
  const count = 20;
  for (let i = 0; i < count; i++) {
    const t = i / (count - 1);
    const y = THREE.MathUtils.lerp(GROUND_Y, CONCOURSE_Y, t);
    const z = THREE.MathUtils.lerp(9.0, 3.9, t);
    box(parent, [1.05, 0.18, 0.3], [x, y - 0.05, z], materials.concrete);
  }
  for (const side of [-1, 1]) {
    const rail = box(parent, [0.05, 0.05, 5.8], [x + side * 0.55, 3.25, 6.45], materials.metal);
    rail.rotation.x = -0.76;
  }
}

function addStationSign(
  parent: THREE.Object3D,
  text: string,
  subtitle: string,
  position: [number, number, number],
  width = 3.4,
): void {
  const texture = makeSignTexture(text, subtitle, '#dff4ff', '#123142');
  plane(parent, [width, 1.0], position, new THREE.MeshBasicMaterial({ map: texture, toneMapped: false }));
}

function addStationDetails(parent: THREE.Object3D, materials: CutawayMaterials): void {
  const posters: Array<[string, string, string, number, number, number]> = [
    ['NIGHT LINE', '城市不眠 · 环线通行', '#ffd29a', -11.5, CONCOURSE_Y + 1.9, -11.32],
    ['CITY MAP', '中央公园 · 河岸 · 旧城', '#9edcff', 10.8, CONCOURSE_Y + 1.9, -11.32],
    ['MIND THE GAP', '先下后上 · 注意安全', '#ffb65c', -10.5, PLATFORM_Y + 1.7, -11.32],
  ];
  for (const [title, subtitle, color, x, y, z] of posters) {
    const texture = makeSignTexture(title, subtitle, color, '#18232d');
    plane(parent, [2.5, 0.95], [x, y, z], new THREE.MeshBasicMaterial({ map: texture, toneMapped: false }));
  }
  for (const x of [-12.5, 12.5]) {
    box(parent, [0.95, 1.8, 0.7], [x, CONCOURSE_Y + 1.0, -5.2], materials.darkMetal);
    box(parent, [0.7, 0.9, 0.04], [x, CONCOURSE_Y + 1.25, -4.83], materials.coolGlow);
    box(parent, [0.5, 0.18, 0.05], [x, CONCOURSE_Y + 0.55, -4.82], materials.redGlow);
  }
  for (const x of [-7.5, 6.5]) {
    box(parent, [0.55, 0.9, 0.55], [x, PLATFORM_Y + 0.62, -3.6], materials.darkMetal);
    box(parent, [0.58, 0.08, 0.58], [x, PLATFORM_Y + 1.1, -3.6], materials.metal);
  }
}

function addConcourse(parent: THREE.Object3D, materials: CutawayMaterials): void {
  box(parent, [31.2, 3.5, 0.25], [0, CONCOURSE_Y + 1.85, -11.55], materials.tile);
  for (const x of [-12, -6, 0, 6, 12]) {
    box(parent, [0.45, 3.5, 0.45], [x, CONCOURSE_Y + 1.85, -0.2], materials.paleConcrete);
    box(parent, [1.4, 0.12, 0.5], [x, CONCOURSE_Y + 3.55, -0.2], materials.coolGlow);
  }
  addStationSign(parent, 'CONCOURSE', '换乘层 · 票务区', [1.5, CONCOURSE_Y + 2.75, -11.35], 4.2);
  for (let i = 0; i < 5; i++) {
    const x = -2.4 + i * 1.15;
    box(parent, [0.28, 1.0, 1.1], [x, CONCOURSE_Y + 0.62, 0.9], materials.metal);
    box(parent, [0.18, 0.55, 0.75], [x + 0.42, CONCOURSE_Y + 0.7, 0.9], materials.glass);
    box(parent, [0.12, 0.08, 0.12], [x, CONCOURSE_Y + 1.16, 1.42], materials.greenGlow);
  }
  for (const x of [-4.2, 4.6]) {
    box(parent, [0.9, 1.7, 0.55], [x, CONCOURSE_Y + 0.95, -2.0], materials.darkMetal);
    box(parent, [0.62, 0.55, 0.04], [x, CONCOURSE_Y + 1.25, -1.7], materials.coolGlow);
  }
  for (const x of [-11, 10]) {
    const light = new THREE.PointLight(0x9fdcff, 60, 18, 2);
    light.position.set(x, CONCOURSE_Y + 3.0, -3.0);
    parent.add(light);
  }
  for (const x of [-7, 7]) {
    const light = new THREE.PointLight(0x82d4ff, 52, 15, 2);
    light.position.set(x, CONCOURSE_Y + 2.4, 7.8);
    parent.add(light);
  }
}

function addPlatform(parent: THREE.Object3D, materials: CutawayMaterials): void {
  box(parent, [31.2, 2.9, 0.25], [0, PLATFORM_Y + 1.55, -11.55], materials.tile);
  box(parent, [31.0, 0.08, 0.28], [0, PLATFORM_Y + 0.3, 1.15], materials.yellow);
  for (const x of [-12, -6, 0, 6, 12]) {
    box(parent, [0.42, 2.9, 0.42], [x, PLATFORM_Y + 1.55, -0.2], materials.paleConcrete);
    box(parent, [1.6, 0.1, 0.45], [x, PLATFORM_Y + 2.95, -0.2], materials.coolGlow);
  }
  for (const x of [-9.5, -3.5, 3.0, 9.0]) {
    box(parent, [2.4, 0.18, 0.55], [x, PLATFORM_Y + 0.72, -2.0], materials.seat);
    box(parent, [2.4, 0.65, 0.12], [x, PLATFORM_Y + 1.05, -2.3], materials.seat);
    for (const dx of [-0.9, 0.9]) box(parent, [0.08, 0.55, 0.08], [x + dx, PLATFORM_Y + 0.4, -2.0], materials.metal);
  }
  addStationSign(parent, 'PLATFORM 1', '环线 · 下一站 中央公园', [-6.5, PLATFORM_Y + 2.1, -11.32], 4.0);
  addStationSign(parent, 'MIND THE GAP', '注意站台间隙', [7.5, PLATFORM_Y + 2.1, -11.32], 3.4);
  const light = new THREE.PointLight(0x86d8ff, 60, 17, 2);
  light.position.set(0, PLATFORM_Y + 2.5, 1.0);
  parent.add(light);
  for (const x of [-9, 9]) {
    const frontLight = new THREE.PointLight(0x7bcaff, 55, 16, 2);
    frontLight.position.set(x, PLATFORM_Y + 2.0, 7.2);
    parent.add(frontLight);
  }
}

function addTracks(parent: THREE.Object3D, materials: CutawayMaterials): void {
  box(parent, [32, 0.25, 4.3], [0, PLATFORM_Y - 0.35, 4.0], materials.ballast);
  for (const z of [3.25, 4.75]) box(parent, [32, 0.12, 0.1], [0, PLATFORM_Y - 0.12, z], materials.metal);
  const sleepers = new THREE.InstancedMesh(new THREE.BoxGeometry(0.22, 0.12, 2.3), materials.darkMetal, 54);
  const matrix = new THREE.Matrix4();
  for (let i = 0; i < 54; i++) {
    matrix.makeTranslation(-15.7 + i * 0.59, PLATFORM_Y - 0.2, 4.0);
    sleepers.setMatrixAt(i, matrix);
  }
  parent.add(sleepers);
  for (const x of [-15.7, 15.7]) {
    box(parent, [0.8, 3.3, 4.8], [x, PLATFORM_Y + 1.1, 4.0], materials.concrete);
    box(parent, [0.9, 2.5, 3.5], [x + (x < 0 ? 0.42 : -0.42), PLATFORM_Y + 0.9, 4.0], materials.black);
  }
}

function addPlatformStairs(parent: THREE.Object3D, materials: CutawayMaterials): void {
  const count = 18;
  for (let i = 0; i < count; i++) {
    const t = i / (count - 1);
    const y = THREE.MathUtils.lerp(CONCOURSE_Y, PLATFORM_Y, t);
    const z = THREE.MathUtils.lerp(-0.8, -4.2, t);
    box(parent, [2.0, 0.18, 0.28], [11.8, y - 0.04, z], materials.concrete);
  }
  for (const side of [-1, 1]) {
    const rail = box(parent, [0.05, 0.05, 4.1], [11.8 + side * 1.05, -0.9, -2.5], materials.metal);
    rail.rotation.x = -0.77;
  }
}

function addLowerLine(parent: THREE.Object3D, materials: CutawayMaterials): void {
  box(parent, [32, 0.25, 3.4], [0, LOWER_Y - 0.3, 8.6], materials.ballast);
  for (const z of [7.75, 9.45]) box(parent, [32, 0.12, 0.1], [0, LOWER_Y - 0.08, z], materials.metal);
  const sleepers = new THREE.InstancedMesh(new THREE.BoxGeometry(0.22, 0.12, 2.3), materials.darkMetal, 54);
  const matrix = new THREE.Matrix4();
  for (let i = 0; i < 54; i++) {
    matrix.makeTranslation(-15.7 + i * 0.59, LOWER_Y - 0.17, 8.6);
    sleepers.setMatrixAt(i, matrix);
  }
  parent.add(sleepers);
  for (const x of [-15.7, 15.7]) {
    box(parent, [0.8, 2.9, 3.9], [x, LOWER_Y + 1.1, 8.6], materials.concrete);
    box(parent, [0.9, 2.25, 2.9], [x + (x < 0 ? 0.42 : -0.42), LOWER_Y + 0.9, 8.6], materials.black);
  }
  for (const x of [-10, 0, 10]) {
    box(parent, [2.4, 0.1, 0.18], [x, LOWER_Y + 2.55, 10.7], materials.coolGlow);
    const light = new THREE.PointLight(0x79cfff, 45, 13, 2);
    light.position.set(x, LOWER_Y + 2.1, 9.8);
    parent.add(light);
  }
}

export function createStation(scene: THREE.Scene, materials: CutawayMaterials): THREE.Group {
  const group = new THREE.Group();
  group.name = 'metro-station';
  scene.add(group);
  addStairs(group, materials, -10.75);
  addStairs(group, materials, -4.45);
  addConcourse(group, materials);
  addPlatform(group, materials);
  addStationDetails(group, materials);
  addPlatformStairs(group, materials);
  addTracks(group, materials);
  addLowerLine(group, materials);
  box(group, [31.0, 0.18, 0.18], [0, PLATFORM_Y + 3.05, -0.2], materials.darkMetal);
  mergeStaticMeshes(group);
  return group;
}
