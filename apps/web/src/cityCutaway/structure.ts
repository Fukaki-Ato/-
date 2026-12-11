import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import type { CutawayMaterials } from './types.js';
import { addPipe, box, cylinder, mergeStaticMeshes } from './utils.js';

export const GROUND_Y = 5.4;
export const CONCOURSE_Y = 1.0;
export const PLATFORM_Y = -3.0;
export const LOWER_Y = -7.0;
export const BLOCK_W = 32;
export const BLOCK_D = 24;

function addSoilWall(
  parent: THREE.Object3D,
  materials: CutawayMaterials,
  side: -1 | 1,
): void {
  const heights = [2.1, 2.4, 2.2, 2.6, 2.7, 2.0];
  let bottom = -8.6;
  heights.forEach((height, index) => {
    box(parent, [0.55, height, BLOCK_D], [side * 16.0, bottom + height / 2, 0], materials.soil[index % 4]);
    bottom += height;
  });
}

function addServices(parent: THREE.Object3D, materials: CutawayMaterials): void {
  const pipeColors = [materials.metal, materials.darkMetal, materials.yellow, materials.seat];
  for (let i = 0; i < 4; i++) {
    const y = -6.4 + i * 1.35;
    addPipe(parent, [
      new THREE.Vector3(-15.4, y, -11.15),
      new THREE.Vector3(-8, y + 0.25, -11.05),
      new THREE.Vector3(1, y - 0.15, -11.12),
      new THREE.Vector3(9, y + 0.3, -11.08),
      new THREE.Vector3(15.4, y, -11.15),
    ], 0.09 + i * 0.012, pipeColors[i]);
  }
  for (let i = 0; i < 7; i++) {
    cylinder(parent, 0.12, 0.7, [-13 + i * 4.3, -1.2, -11.0], materials.darkMetal, 10).rotation.z = Math.PI / 2;
  }
}

export function createStructure(scene: THREE.Scene, materials: CutawayMaterials): THREE.Group {
  const group = new THREE.Group();
  group.name = 'cutaway-structure';
  scene.add(group);

  const base = new THREE.Mesh(new RoundedBoxGeometry(BLOCK_W + 1.2, 0.9, BLOCK_D + 1.2, 3, 0.22), materials.darkMetal);
  base.position.y = -8.75;
  base.castShadow = base.receiveShadow = true;
  group.add(base);
  box(group, [BLOCK_W, 0.35, BLOCK_D], [0, -8.18, 0], materials.concrete);

  const strata = [2.0, 2.3, 2.4, 2.5, 2.5, 1.7];
  let stratumBottom = -8.0;
  strata.forEach((height, layer) => {
    const y = stratumBottom + height / 2;
    box(group, [BLOCK_W, height, 0.55], [0, y, -12.0], materials.soil[layer % 4]);
    stratumBottom += height;
  });
  addSoilWall(group, materials, -1);
  addSoilWall(group, materials, 1);
  addServices(group, materials);

  box(group, [BLOCK_W, 0.42, 15.8], [0, GROUND_Y, -4.1], materials.paleConcrete);
  box(group, [4.8, 0.42, 8.2], [-13.6, GROUND_Y, 7.9], materials.paleConcrete);
  box(group, [20.0, 0.42, 3.5], [6.0, GROUND_Y, 5.55], materials.paleConcrete);
  box(group, [7.2, 0.42, 2.8], [-7.6, GROUND_Y, 10.6], materials.paleConcrete);
  box(group, [20.0, 0.08, 0.08], [6.0, GROUND_Y + 0.25, 7.3], materials.warmGlow);
  box(group, [BLOCK_W, 0.42, 14.0], [0, CONCOURSE_Y, -5.0], materials.concrete);
  box(group, [4.8, 0.42, 10.0], [-13.6, CONCOURSE_Y, 7.0], materials.concrete);
  box(group, [7.2, 0.42, 1.8], [-7.6, CONCOURSE_Y, 2.9], materials.concrete);
  box(group, [7.2, 0.42, 2.8], [-7.6, CONCOURSE_Y, 10.6], materials.concrete);
  box(group, [6.0, 0.42, 10.0], [13.0, CONCOURSE_Y, 7.0], materials.concrete);
  box(group, [BLOCK_W, 0.45, 12.4], [0, PLATFORM_Y, -5.6], materials.platform);
  box(group, [BLOCK_W, 0.55, 9.0], [0, LOWER_Y - 0.35, 6.2], materials.concrete);

  for (const x of [-14.5, -7.2, 0, 7.2, 14.5]) {
    box(group, [0.42, 13.3, 0.42], [x, -1.45, 11.55], materials.concrete);
    box(group, [0.58, 0.18, 0.58], [x, GROUND_Y + 0.2, 11.55], materials.metal);
  }
  box(group, [BLOCK_W, 0.16, 0.16], [0, GROUND_Y + 0.28, 11.62], materials.warmGlow);
  box(group, [BLOCK_W, 0.1, 0.1], [0, CONCOURSE_Y + 0.28, 11.62], materials.coolGlow);
  box(group, [BLOCK_W, 0.1, 0.1], [0, PLATFORM_Y + 0.28, 11.62], materials.coolGlow);

  box(group, [BLOCK_W, 0.7, 0.7], [0, -3.95, 11.45], materials.darkMetal);
  box(group, [BLOCK_W, 0.5, 0.5], [0, -7.45, 11.45], materials.darkMetal);
  mergeStaticMeshes(group);
  return group;
}
