import * as THREE from 'three';
import type { AnimatedLayer, CutawayMaterials } from './types.js';
import { CONCOURSE_Y, GROUND_Y } from './structure.js';
import { addPipe, box, cylinder, mergeStaticMeshes } from './utils.js';

interface EscalatorSpec {
  x: number;
  z0: number;
  z1: number;
  direction: -1 | 1;
}

function createOne(parent: THREE.Object3D, materials: CutawayMaterials, spec: EscalatorSpec): AnimatedLayer {
  const group = new THREE.Group();
  parent.add(group);
  const bottom = new THREE.Vector3(spec.x, CONCOURSE_Y + 0.28, spec.z0);
  const top = new THREE.Vector3(spec.x, GROUND_Y + 0.12, spec.z1);
  const length = bottom.distanceTo(top);
  const angle = Math.atan2(top.y - bottom.y, top.z - bottom.z);
  const sideMaterial = materials.darkMetal;
  for (const side of [-1, 1]) {
    const rail = box(group, [0.16, 0.42, length], [spec.x + side * 1.05, (bottom.y + top.y) / 2 + 0.18, (bottom.z + top.z) / 2], sideMaterial);
    rail.rotation.x = -angle;
  }
  const belt = box(group, [1.9, 0.18, length], [spec.x, (bottom.y + top.y) / 2 - 0.05, (bottom.z + top.z) / 2], materials.black);
  belt.rotation.x = -angle;
  for (const side of [-1, 1]) {
    addPipe(group, [
      new THREE.Vector3(spec.x + side * 1.02, bottom.y + 1.0, bottom.z),
      new THREE.Vector3(spec.x + side * 1.02, top.y + 1.0, top.z),
    ], 0.055, materials.metal);
  }
  const stepCount = 26;
  const steps = new THREE.InstancedMesh(new THREE.BoxGeometry(1.75, 0.16, 0.34), materials.metal, stepCount);
  steps.castShadow = true;
  group.add(steps);
  const matrix = new THREE.Matrix4();
  const position = new THREE.Vector3();
  const quaternion = new THREE.Quaternion();
  const scale = new THREE.Vector3(1, 1, 1);
  const axis = new THREE.Vector3(1, 0, 0);
  return {
    update(time) {
      for (let i = 0; i < stepCount; i++) {
        const u = ((i / stepCount + time * 0.075 * spec.direction) % 1 + 1) % 1;
        position.lerpVectors(bottom, top, u);
        position.y += 0.12;
        quaternion.setFromAxisAngle(axis, 0);
        matrix.compose(position, quaternion, scale);
        steps.setMatrixAt(i, matrix);
      }
      steps.instanceMatrix.needsUpdate = true;
    },
  };
}

export function createEscalators(scene: THREE.Scene, materials: CutawayMaterials): AnimatedLayer {
  const group = new THREE.Group();
  group.name = 'escalators';
  scene.add(group);
  const down = createOne(group, materials, { x: -6.0, z0: 3.9, z1: 9.0, direction: -1 });
  const up = createOne(group, materials, { x: -9.2, z0: 3.9, z1: 9.0, direction: 1 });
  for (const x of [-10.6, -4.6]) {
    cylinder(group, 0.06, 4.5, [x, GROUND_Y + 2.1, 6.4], materials.metal, 8);
  }
  mergeStaticMeshes(group);
  return {
    update(time, dt) {
      down.update(time, dt);
      up.update(time, dt);
    },
  };
}
