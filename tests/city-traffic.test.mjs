import test from 'node:test';
import assert from 'node:assert/strict';
import { loadContent } from '../tools/replay/runner.mjs';
import { trafficLightAt, stepTrafficObstacles } from '../packages/game/dist/core/sim/traffic.js';
import { buildObstacleEntity } from '../packages/game/dist/core/sim/trackDefs.js';
import { hitsRunner, isNearMiss } from '../packages/game/dist/core/sim/collision.js';
import { resolveHit } from '../packages/game/dist/core/sim/resolveHit.js';
import { initialRunnerState } from '../packages/game/dist/core/sim/simTypes.js';
import { contentForRunTheme } from '../packages/game/dist/core/sim/themeRules.js';
import { advanceMovingObstacles } from '../packages/game/dist/core/sim/entitySweep.js';
import * as THREE from 'three';
import { createObstacleLayer } from '../packages/game/dist/render/entityLayers.js';
import { TrackGen } from '../packages/game/dist/core/sim/trackGen.js';
import { RunRng } from '../packages/game/dist/core/rng.js';

function def(id) {
  const content = loadContent();
  return content.obstacles.defs.find(item => item.id === id);
}

function hitCtx(state) {
  return {
    s: state, fx: { invincible: false, duckPass: false, slideGuardCharges: 0, shieldLayers: 0, boardT: 0, helmetT: 0 },
    buffs: { consumeShield() { return 0; }, consumeSlideGuard() { return 0; }, remove() {} },
    events: [], lives: 1, invulnS: 1.4, hitStunS: 0.8,
    tutorial: { protectionS: 0, take() { return false; } },
  };
}

test('城市信号灯按绿 7s、黄 2s、红 9s 循环', () => {
  assert.equal(trafficLightAt(0), 'green');
  assert.equal(trafficLightAt(6.99), 'green');
  assert.equal(trafficLightAt(7), 'yellow');
  assert.equal(trafficLightAt(9), 'red');
  assert.equal(trafficLightAt(17.99), 'red');
  assert.equal(trafficLightAt(18), 'green');
});

test('城市模板只在 theme_city_cutaway 派生内容中保留', () => {
  const content = loadContent();
  const city = contentForRunTheme(content, 'theme_city_cutaway');
  const sea = contentForRunTheme(content, 'theme_seaside_day');
  assert.ok(city.obstacles.patterns.some(pattern => pattern.id === 'pat_city_walker_center'));
  assert.ok(city.obstacles.patterns.some(pattern => pattern.id === 'pat_city_rusher_center'));
  assert.ok(city.obstacles.patterns.some(pattern => pattern.id === 'pat_city_manhole_center'));
  assert.equal(sea.obstacles.patterns.some(pattern => pattern.id?.startsWith('pat_city_')), false);
  assert.equal(sea.obstacles.difficultyCurve.some(band => Object.keys(band.poolWeights).some(id => id.startsWith('pat_city_'))), false);
});

test('城市主题的生成器会实际产出三类路口障碍', () => {
  const content = contentForRunTheme(loadContent(), 'theme_city_cutaway');
  const cityPatterns = content.obstacles.patterns.filter(pattern => pattern.id.startsWith('pat_city_'));
  content.obstacles.patterns = cityPatterns;
  content.obstacles.difficultyCurve = [{ by: 0, poolWeights: Object.fromEntries(cityPatterns.map(pattern => [pattern.id, 1])), coinDensity: 1, pickupRate: 0 }];
  const gen = new TrackGen(content, new RunRng(42));
  const obstacles = [];
  gen.ensure(0, 1800, obstacles, [], []);
  const refs = new Set(obstacles.map(obstacle => obstacle.obsRef));
  assert.ok(refs.has('obs_crosswalk_walker'));
  assert.ok(refs.has('obs_cutaway_rusher'));
  assert.ok(refs.has('obs_manhole_open'));
});

test('红灯且距离足够时行人启动，未启动时不碰撞也不计近失', () => {
  const state = initialRunnerState();
  state.t = 10;
  state.distance = 100;
  const walker = buildObstacleEntity(def('obs_crosswalk_walker'), 0, 150);
  const events = [];
  stepTrafficObstacles([walker], state, events);
  assert.equal(walker.active, true);
  assert.equal(events[0]?.type, 'traffic');
  state.distance = 150;
  state.t = 3.2;
  assert.equal(hitsRunner(walker, state, 2.2), true);
  assert.equal(isNearMiss(walker, state, 2.2), false);

  const waiting = buildObstacleEntity(def('obs_crosswalk_walker'), 0, 150);
  state.t = 2;
  state.distance = 150;
  stepTrafficObstacles([waiting], state, events);
  assert.equal(waiting.active, undefined);
  assert.equal(hitsRunner(waiting, state, 2.2), false);
  assert.equal(isNearMiss(waiting, state, 2.2), false);
});

test('绿灯且距离足够时汽车启动，启动后才纵向逼近', () => {
  const state = initialRunnerState();
  state.t = 2;
  state.distance = 100;
  const car = buildObstacleEntity(def('obs_cutaway_rusher'), 0, 170);
  const events = [];
  stepTrafficObstacles([car], state, events);
  assert.equal(car.active, true);
  assert.equal(events[0]?.role, 'car');
  const before = car.worldZ;
  advanceMovingObstacles([car], [], state.t);
  assert.ok(car.worldZ < before);

  const waiting = buildObstacleEntity(def('obs_cutaway_rusher'), 0, 170);
  state.t = 10;
  stepTrafficObstacles([waiting], state, events);
  const still = waiting.worldZ;
  advanceMovingObstacles([waiting], [], state.t);
  assert.equal(waiting.worldZ, still);
});

test('行人绊倒只硬直减速，不计受击、不死亡', () => {
  const state = initialRunnerState();
  const ctx = hitCtx(state);
  resolveHit(buildObstacleEntity(def('obs_crosswalk_walker'), 0, 0), ctx);
  assert.equal(state.alive, true);
  assert.equal(state.hits, 0);
  assert.ok(state.stunT >= 1);
  assert.equal(ctx.events[0]?.type, 'hit');
  assert.equal(ctx.events[0]?.kind, 'stumble');
});

test('城市皮肤接管三类障碍，井盖不会残留默认紫色电弧带', () => {
  const scene = new THREE.Scene();
  const layer = createObstacleLayer(scene, 2.2, 'cutaway');
  const hole = buildObstacleEntity(def('obs_manhole_open'), 0, 20);
  layer.update([hole], 0, 1);
  let instanced = 0;
  scene.traverse(child => { if (child.isInstancedMesh) instanced++; });
  assert.ok(instanced >= 8);
  let purpleBandVisible = false;
  scene.traverse(object => {
    const material = object.material;
    if (object.visible && material?.color?.getHex() === 0xb48cff) purpleBandVisible = true;
  });
  assert.equal(purpleBandVisible, false);
});

test('未盖井盖脚底命中会坠落，跳跃可避开', () => {
  const state = initialRunnerState();
  const hole = buildObstacleEntity(def('obs_manhole_open'), 0, 0);
  assert.equal(hitsRunner(hole, state, 2.2), true);
  state.y = 0.5;
  assert.equal(hitsRunner(hole, state, 2.2), false);
  state.y = 0;
  const ctx = hitCtx(state);
  resolveHit(hole, ctx);
  assert.equal(state.alive, false);
  assert.equal(ctx.events[0]?.type, 'death');
  assert.equal(ctx.events[0]?.cause, 'fall');
});
