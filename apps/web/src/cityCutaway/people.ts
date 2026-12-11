import * as THREE from 'three';
import type { AnimatedLayer } from './types.js';
import { CONCOURSE_Y, GROUND_Y, PLATFORM_Y } from './structure.js';
import { pathLength, samplePath, trainDoorOpen } from './motion.js';
import { mulberry32 } from './utils.js';

interface Person {
  points: THREE.Vector3[];
  speed: number;
  offset: number;
  scale: number;
  phase: number;
  color: THREE.Color;
  skin: THREE.Color;
  mode?: 'board' | 'alight';
  wait?: THREE.Vector3;
  door?: THREE.Vector3;
  eventStart?: number;
}

const UP = new THREE.Vector3(0, 1, 0);

function v(x: number, y: number, z: number): THREE.Vector3 {
  return new THREE.Vector3(x, y, z);
}

function buildPeople(): Person[] {
  const random = mulberry32(481);
  const people: Person[] = [];
  const clothes = ['#d7d2c4', '#315b6b', '#9b4f43', '#5b6f52', '#d0a13f', '#4b4f6b', '#7d5570'];
  const skins = ['#e8b98f', '#c98d68', '#8d5d44', '#f0c9a5'];
  const make = (points: THREE.Vector3[], speed: number, extra: Partial<Person> = {}): Person => {
    const person: Person = {
      points, speed, offset: random() * pathLength(points), scale: 0.9 + random() * 0.18,
      phase: random() * Math.PI * 2,
      color: new THREE.Color(clothes[Math.floor(random() * clothes.length)]),
      skin: new THREE.Color(skins[Math.floor(random() * skins.length)]),
      ...extra,
    };
    people.push(person);
    return person;
  };
  const streetY = GROUND_Y + 0.32;
  make([v(-15, streetY, 6.35), v(15, streetY, 6.35)], 1.0 + random() * 0.45);
  make([v(15, streetY, -2.25), v(-15, streetY, -2.25)], 0.9 + random() * 0.4);
  make([v(-14, streetY, -2.25), v(4.8, streetY, -2.25), v(4.8, streetY, 6.35), v(15, streetY, 6.35)], 0.9 + random() * 0.35);
  make([v(15, streetY, 6.35), v(5.6, streetY, 6.35), v(5.6, streetY, -2.25), v(-15, streetY, -2.25)], 0.85 + random() * 0.35);
  for (let i = 0; i < 28; i++) {
    const points = i % 2 === 0
      ? [v(-15, streetY, 6.35), v(15, streetY, 6.35)]
      : [v(15, streetY, -2.25), v(-15, streetY, -2.25)];
    make(points, 0.85 + random() * 0.5);
  }

  const concourseY = CONCOURSE_Y + 0.28;
  const platformY = PLATFORM_Y + 0.3;
  const downPath = [v(-6.0, GROUND_Y + 0.3, 8.7), v(-6.0, concourseY, 4.0), v(-1.0, concourseY, 0.0)];
  const toPlatform = [v(-1.0, concourseY, 0.0), v(11.8, concourseY, -1.0), v(11.8, platformY, -3.0), v(4.0, platformY, -0.2)];
  for (let i = 0; i < 22; i++) make([...downPath, ...toPlatform.slice(1)], 0.75 + random() * 0.4);

  const doorXs = [-8.2, -5.7, -2.65, -0.15, 2.9, 5.4];
  for (let i = 0; i < 10; i++) {
    const wait = v(doorXs[i % doorXs.length] + (random() - 0.5) * 0.5, platformY, 0.15 + random() * 0.5);
    const door = v(doorXs[i % doorXs.length], platformY, 4.95);
    make([v(11.8, platformY, -3.0), wait], 0.8, {
      mode: 'board', wait, door, eventStart: 10.4 + random() * 3.6,
    });
  }
  for (let i = 0; i < 8; i++) {
    const door = v(doorXs[(i + 2) % doorXs.length], platformY, 4.95);
    const exit = v(11.8, platformY, -3.0);
    make([door, exit, v(11.8, concourseY, -1.0), v(2.0, concourseY, 0.0)], 0.9, {
      mode: 'alight', door, wait: exit, eventStart: 10.0 + random() * 2.2,
    });
  }
  return people;
}

function personPosition(person: Person, time: number): { position: THREE.Vector3; direction: THREE.Vector3; hidden: boolean; walking: number } {
  if (!person.mode) {
    const sample = samplePath(person.points, person.offset + time * person.speed);
    return { ...sample, hidden: false, walking: 1 };
  }
  const t = time % 30;
  const start = person.eventStart ?? 10;
  if (person.mode === 'board') {
    if (t < 9) {
      const sample = samplePath(person.points, person.offset + t * person.speed);
      return { ...sample, hidden: false, walking: 1 };
    }
    if (t < start) return { position: person.wait!.clone(), direction: v(0, 0, 1), hidden: false, walking: 0 };
    if (t < start + 1.5) {
      const alpha = (t - start) / 1.5;
      return { position: person.wait!.clone().lerp(person.door!, alpha), direction: v(0, 0, 1), hidden: false, walking: 1 };
    }
    if (t < 26) return { position: person.door!.clone(), direction: v(0, 0, 1), hidden: true, walking: 0 };
    const sample = samplePath(person.points, person.offset + (t - 26) * person.speed);
    return { ...sample, hidden: false, walking: 1 };
  }
  if (t < start) return { position: person.door!.clone(), direction: v(0, 0, -1), hidden: true, walking: 0 };
  if (t < start + 1.4) {
    const alpha = (t - start) / 1.4;
    return { position: person.door!.clone().lerp(person.wait!, alpha), direction: v(0, 0, -1), hidden: false, walking: 1 };
  }
  if (t < 19) {
    const sample = samplePath(person.points, (t - start - 1.4) * person.speed);
    return { ...sample, hidden: false, walking: 1 };
  }
  return { position: person.points[person.points.length - 1].clone(), direction: v(1, 0, 0), hidden: true, walking: 0 };
}

export function createPeople(scene: THREE.Scene): AnimatedLayer {
  const people = buildPeople();
  const group = new THREE.Group();
  group.name = 'pedestrians';
  scene.add(group);
  const clothes = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.82 });
  const skin = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.78 });
  const trousers = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.86 });
  const torso = new THREE.InstancedMesh(new THREE.CapsuleGeometry(0.18, 0.42, 4, 8), clothes, people.length);
  const head = new THREE.InstancedMesh(new THREE.SphereGeometry(0.14, 8, 6), skin, people.length);
  const legs = new THREE.InstancedMesh(new THREE.BoxGeometry(0.12, 0.52, 0.12), trousers, people.length * 2);
  const arms = new THREE.InstancedMesh(new THREE.BoxGeometry(0.1, 0.48, 0.1), clothes, people.length * 2);
  for (const mesh of [torso, head, legs, arms]) {
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    mesh.castShadow = true;
    mesh.frustumCulled = false;
    group.add(mesh);
  }
  people.forEach((person, index) => {
    torso.setColorAt(index, person.color);
    head.setColorAt(index, person.skin);
    const pants = new THREE.Color(index % 3 === 0 ? '#3a4048' : '#252b33');
    legs.setColorAt(index * 2, pants);
    legs.setColorAt(index * 2 + 1, pants);
    arms.setColorAt(index * 2, person.color);
    arms.setColorAt(index * 2 + 1, person.color);
  });
  const dummy = new THREE.Object3D();
  const offset = new THREE.Vector3();
  const quaternion = new THREE.Quaternion();
  return {
    update(time) {
      const doorOpen = trainDoorOpen(time);
      people.forEach((person, index) => {
        const state = personPosition(person, time);
        const hidden = state.hidden || (person.mode === 'board' && doorOpen < 0.2 && time % 30 > 17 && time % 30 < 26);
        const scale = hidden ? 0 : person.scale;
        const yaw = Math.atan2(state.direction.x, state.direction.z);
        quaternion.setFromAxisAngle(UP, yaw);
        dummy.scale.setScalar(scale);
        dummy.rotation.set(0, yaw, 0);
        dummy.position.copy(state.position).add(new THREE.Vector3(0, 0.98, 0));
        dummy.updateMatrix();
        torso.setMatrixAt(index, dummy.matrix);
        dummy.position.copy(state.position).add(new THREE.Vector3(0, 1.48, 0));
        dummy.updateMatrix();
        head.setMatrixAt(index, dummy.matrix);
        const stride = Math.sin(time * 7.5 + person.phase) * 0.16 * state.walking;
        for (let side = 0; side < 2; side++) {
          const sign = side === 0 ? -1 : 1;
          offset.set(sign * 0.1, 0.34, stride * sign).applyQuaternion(quaternion);
          dummy.position.copy(state.position).add(offset);
          dummy.rotation.set(stride * sign * 2.2, yaw, 0);
          dummy.updateMatrix();
          legs.setMatrixAt(index * 2 + side, dummy.matrix);
          offset.set(sign * 0.24, 0.96, -stride * sign).applyQuaternion(quaternion);
          dummy.position.copy(state.position).add(offset);
          dummy.rotation.set(-stride * sign * 2.0, yaw, 0);
          dummy.updateMatrix();
          arms.setMatrixAt(index * 2 + side, dummy.matrix);
        }
      });
      for (const mesh of [torso, head, legs, arms]) mesh.instanceMatrix.needsUpdate = true;
    },
  };
}
