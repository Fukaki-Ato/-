import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { createSceneryProps } from '../packages/game/dist/render/sceneryProps.js';
import { cutawayDoorOpen, cutawayTrainZ } from '../packages/game/dist/render/cutaway/metro.js';
import { camTargets } from '../packages/game/dist/render/cameraRig.js';

function instances(scene) {
  const out = [];
  scene.traverse(object => { if (object.isInstancedMesh) out.push(object); });
  return out;
}

function matrixArray(mesh) {
  return Array.from(mesh.instanceMatrix.array);
}

test('城市脉动是正式可购买主题，并注册到跑酷侧景工厂', () => {
  const themes = JSON.parse(readFileSync(new URL('../config/themes.json', import.meta.url), 'utf8'));
  const theme = themes.items.find(item => item.id === 'theme_city_cutaway');
  assert.ok(theme);
  assert.equal(theme.status, 'live');
  assert.equal(theme.price.coin, 1000);
  assert.equal(theme.scenery, 'cutaway');
  const scene = new THREE.Scene();
  const props = createSceneryProps(scene, 'cutaway');
  const meshes = instances(scene);
  assert.ok(meshes.length >= 10, 'cutaway should keep static and animated geometry batched');
  assert.ok(meshes.some(mesh => mesh.name === 'cutaway:block'));
  assert.ok(meshes.some(mesh => mesh.name === 'cutaway:main-train'));
  assert.ok(meshes.some(mesh => mesh.name === 'cutaway:lower-train'));
  assert.ok(meshes.some(mesh => mesh.name === 'cutaway:cross-train'));
  props.dispose();
});

test('剖面模块不侵入三车道，长距离更新后仍稳定回绕', () => {
  const scene = new THREE.Scene();
  const props = createSceneryProps(scene, 'cutaway');
  const block = scene.getObjectsByProperty('name', 'cutaway:block')[0];
  assert.ok(block);
  block.geometry.computeBoundingBox();
  assert.ok(block.geometry.boundingBox.min.x >= 4.75, `near edge ${block.geometry.boundingBox.min.x}`);
  for (let i = 0; i < block.count; i++) {
    const matrix = new THREE.Matrix4();
    block.getMatrixAt(i, matrix);
    const bounds = new THREE.Box3().copy(block.geometry.boundingBox).applyMatrix4(matrix);
    assert.ok(bounds.min.x >= 4.75 || bounds.max.x <= -4.75, `block ${i} crosses runway: ${bounds.min.x}..${bounds.max.x}`);
  }
  props.update(0, 0);
  props.update(0.5, 0.5);
  props.update(1000, 12);
  for (const mesh of instances(scene)) {
    for (const value of mesh.instanceMatrix.array) assert.ok(Number.isFinite(value), `${mesh.name} matrix`);
    const z = mesh.instanceMatrix.array[14];
    assert.ok(z <= 50 && z >= -200, `${mesh.name} z=${z}`);
  }
  props.dispose();
});

test('同一时间轴得到相同列车与人群矩阵', () => {
  const a = new THREE.Scene(), b = new THREE.Scene();
  const pa = createSceneryProps(a, 'cutaway'), pb = createSceneryProps(b, 'cutaway');
  for (const [move, t] of [[0, 0], [3.2, 1.5], [18, 8], [44, 12]]) {
    pa.update(move, t);
    pb.update(move, t);
  }
  const am = a.getObjectsByProperty('name', 'cutaway:main-train')[0];
  const bm = b.getObjectsByProperty('name', 'cutaway:main-train')[0];
  assert.deepEqual(matrixArray(am), matrixArray(bm));
  pa.dispose();
  pb.dispose();
});

test('城市脉动使用更高的主题机位，保留赛道同时读取侧向剖面', () => {
  const normal = camTargets(0, false);
  const cutaway = camTargets(0, false, 1, 0, 'cutaway');
  assert.ok(cutaway.camY > normal.camY + 3);
  assert.ok(cutaway.lookY < normal.lookY);
  assert.equal(cutaway.fov, 58);
});

test('主列车按进站、停靠开门、离站循环', () => {
  assert.equal(cutawayTrainZ(0), -92);
  assert.equal(cutawayTrainZ(6), -18);
  assert.equal(cutawayTrainZ(9), -18);
  assert.equal(cutawayTrainZ(12), -18);
  assert.equal(cutawayTrainZ(18), 92);
  assert.equal(cutawayTrainZ(24), -92);
  assert.equal(cutawayDoorOpen(6), 0);
  assert.equal(cutawayDoorOpen(8), 1);
  assert.equal(cutawayDoorOpen(12), 0);
});
