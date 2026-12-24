import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { createMaterials } from './materials.js';
import { createStructure } from './structure.js';
import { createBuildings } from './buildings.js';
import { createStreet } from './street.js';
import { createStation } from './station.js';
import { createEscalators } from './escalator.js';
import { createTraffic } from './traffic.js';
import { createTrains } from './trains.js';
import { createPeople } from './people.js';
import { createCameraRig } from './camera.js';
import type { AnimatedLayer, CutawayStats } from './types.js';
import './cutaway.css';

const canvas = document.querySelector<HTMLCanvasElement>('#scene')!;
const loading = document.querySelector<HTMLElement>('#loading')!;
const pauseButton = document.querySelector<HTMLButtonElement>('#pause-button')!;
const orbitButton = document.querySelector<HTMLButtonElement>('#orbit-button')!;
const resetButton = document.querySelector<HTMLButtonElement>('#reset-button')!;
const clockLabel = document.querySelector<HTMLElement>('#clock')!;

function fail(message: string): void {
  loading.classList.remove('is-hidden');
  loading.innerHTML = `<strong>无法启动 3D 场景</strong><span>${message}</span>`;
}

function main(): void {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.65));
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.08;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.info.autoReset = false;

  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#05070b');
  scene.fog = new THREE.FogExp2('#05070b', 0.0045);
  const compactLayout = window.innerWidth / window.innerHeight < 0.75;
  const camera = new THREE.PerspectiveCamera(compactLayout ? 60 : 38, window.innerWidth / window.innerHeight, 0.1, 180);
  camera.position.set(compactLayout ? 36 : 28, compactLayout ? 29 : 21, compactLayout ? 42 : 31);

  const hemisphere = new THREE.HemisphereLight(0x9fc7e8, 0x24170f, 1.25);
  scene.add(hemisphere);
  const ambient = new THREE.AmbientLight(0x6f9fbd, 0.22);
  scene.add(ambient);
  const key = new THREE.DirectionalLight(0xffd2a1, 3.2);
  key.position.set(-14, 28, 20);
  key.castShadow = true;
  key.shadow.mapSize.set(2048, 2048);
  key.shadow.camera.left = -26;
  key.shadow.camera.right = 26;
  key.shadow.camera.top = 26;
  key.shadow.camera.bottom = -26;
  key.shadow.camera.near = 1;
  key.shadow.camera.far = 75;
  key.shadow.bias = -0.00025;
  key.shadow.normalBias = 0.035;
  scene.add(key);
  const rim = new THREE.DirectionalLight(0x6fbfff, 1.65);
  rim.position.set(20, 12, -22);
  scene.add(rim);

  const materials = createMaterials();
  createStructure(scene, materials);
  createBuildings(scene, materials);
  const { signals } = createStreet(scene, materials);
  createStation(scene, materials);
  const layers: AnimatedLayer[] = [
    createEscalators(scene, materials),
    createTraffic(scene, materials, signals),
    ...createTrains(scene, materials),
    createPeople(scene),
  ];

  const cameraRig = createCameraRig(camera, canvas);
  const composer = new EffectComposer(renderer);
  composer.addPass(new RenderPass(scene, camera));
  const bloom = new UnrealBloomPass(new THREE.Vector2(window.innerWidth, window.innerHeight), 0.34, 0.48, 0.84);
  composer.addPass(bloom);
  composer.addPass(new OutputPass());

  let paused = false;
  let simulationTime = 0;
  let lastHud = -1;
  const clock = new THREE.Clock();
  const stats = (): CutawayStats => ({
    time: simulationTime,
    paused,
    autoRotate: cameraRig.isAutoRotate(),
    drawCalls: renderer.info.render.calls,
    triangles: renderer.info.render.triangles,
    cameraDistance: camera.position.distanceTo(cameraRig.controls.target),
  });

  let wasCompact = compactLayout;
  function resize(): void {
    const width = window.innerWidth;
    const height = window.innerHeight;
    const compact = width / height < 0.75;
    camera.aspect = width / height;
    camera.fov = compact ? 60 : 38;
    camera.updateProjectionMatrix();
    if (compact !== wasCompact) {
      wasCompact = compact;
      cameraRig.reset();
    }
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.65));
    renderer.setSize(width, height);
    composer.setPixelRatio(Math.min(window.devicePixelRatio, 1.65));
    composer.setSize(width, height);
  }
  window.addEventListener('resize', resize);

  pauseButton.addEventListener('click', () => {
    paused = !paused;
    pauseButton.textContent = paused ? '继续城市' : '暂停城市';
    pauseButton.setAttribute('aria-pressed', String(paused));
  });
  orbitButton.addEventListener('click', () => {
    const enabled = cameraRig.toggleAutoRotate();
    orbitButton.textContent = enabled ? '自动环绕：开' : '自动环绕：关';
    orbitButton.setAttribute('aria-pressed', String(enabled));
  });
  resetButton.addEventListener('click', () => cameraRig.reset());

  function animate(): void {
    requestAnimationFrame(animate);
    const dt = Math.min(clock.getDelta(), 0.05);
    if (!paused) simulationTime += dt;
    for (const layer of layers) layer.update(simulationTime, paused ? 0 : dt);
    cameraRig.update(dt);
    renderer.info.reset();
    composer.render();
    const second = Math.floor(simulationTime);
    if (second !== lastHud) {
      lastHud = second;
      const total = 23 * 3600 + 48 * 60 + second;
      const h = String(Math.floor(total / 3600) % 24).padStart(2, '0');
      const m = String(Math.floor(total / 60) % 60).padStart(2, '0');
      const s = String(total % 60).padStart(2, '0');
      clockLabel.textContent = `${h}:${m}:${s}`;
    }
    if (!loading.classList.contains('is-hidden')) loading.classList.add('is-hidden');
  }

  canvas.addEventListener('webglcontextlost', event => {
    event.preventDefault();
    fail('WebGL 上下文已丢失，请刷新页面重试。');
  });
  (window as unknown as Record<string, unknown>).__cutaway = {
    getState: stats,
    setTime(value: number) { simulationTime = value; },
    setPaused(value: boolean) { paused = value; },
    resetCamera: () => cameraRig.reset(),
    project(x: number, y: number, z: number) {
      const point = new THREE.Vector3(x, y, z).project(camera);
      return { x: (point.x + 1) * window.innerWidth / 2, y: (1 - point.y) * window.innerHeight / 2 };
    },
    pick(x: number, y: number) {
      const ray = new THREE.Raycaster();
      ray.setFromCamera(new THREE.Vector2(x / window.innerWidth * 2 - 1, 1 - y / window.innerHeight * 2), camera);
      return ray.intersectObjects(scene.children, true).slice(0, 8).map(hit => ({
        name: hit.object.name,
        type: hit.object.type,
        parent: hit.object.parent?.name ?? '',
        distance: hit.distance,
        point: hit.point.toArray(),
      }));
    },
    scene,
    camera,
    renderer,
  };
  resize();
  animate();
}

try {
  main();
} catch (error) {
  fail(error instanceof Error ? error.message : String(error));
}
