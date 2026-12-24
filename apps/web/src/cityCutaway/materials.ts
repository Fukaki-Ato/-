import * as THREE from 'three';
import type { CutawayMaterials } from './types.js';
import { mulberry32 } from './utils.js';

function noiseTexture(
  base: string,
  speck: string,
  seed: number,
  size = 128,
  density = 0.22,
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const random = mulberry32(seed);
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, size, size);
  ctx.fillStyle = speck;
  for (let i = 0; i < size * size * density; i++) {
    const alpha = 0.08 + random() * 0.28;
    ctx.globalAlpha = alpha;
    ctx.fillRect(random() * size, random() * size, 1 + random() * 2, 1 + random() * 2);
  }
  ctx.globalAlpha = 1;
  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

function brickTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  const random = mulberry32(41);
  ctx.fillStyle = '#6f4a3d';
  ctx.fillRect(0, 0, 256, 256);
  const colors = ['#815848', '#765043', '#8b6050', '#66453c', '#936755'];
  for (let y = 0; y < 256; y += 24) {
    const offset = (y / 24) % 2 === 0 ? 0 : -24;
    for (let x = offset; x < 256; x += 48) {
      ctx.fillStyle = colors[Math.floor(random() * colors.length)];
      ctx.fillRect(x + 2, y + 2, 44, 20);
    }
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(2, 3);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

function standard(
  color: THREE.ColorRepresentation,
  roughness: number,
  metalness = 0,
  map?: THREE.Texture,
): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({ color, roughness, metalness, map });
}

export function createMaterials(): CutawayMaterials {
  const asphaltMap = noiseTexture('#30343a', '#aeb4bb', 3, 128, 0.5);
  asphaltMap.repeat.set(10, 3);
  const concreteMap = noiseTexture('#9b9a94', '#dedbd2', 7, 128, 0.32);
  concreteMap.repeat.set(3, 3);
  const roofMap = noiseTexture('#55575a', '#a3a19a', 11, 128, 0.45);
  roofMap.repeat.set(3, 3);
  const tileMap = noiseTexture('#b8c5c8', '#f4f7f5', 17, 128, 0.18);
  tileMap.repeat.set(4, 2);
  const soilMaps = ['#3c2d26', '#4a352a', '#584032', '#644a39'].map((color, index) =>
    noiseTexture(color, '#9a7658', 30 + index, 128, 0.28));
  return {
    asphalt: standard('#5b6068', 0.72, 0.05, asphaltMap),
    concrete: standard('#a7a49b', 0.86, 0, concreteMap),
    paleConcrete: standard('#d1cec4', 0.82, 0, concreteMap),
    brick: standard('#b47b64', 0.88, 0, brickTexture()),
    roof: standard('#777a7d', 0.9, 0.02, roofMap),
    soil: soilMaps.map(map => standard('#8a6a55', 0.96, 0, map)),
    metal: standard('#8d999f', 0.32, 0.82),
    darkMetal: standard('#252d34', 0.38, 0.72),
    glass: new THREE.MeshPhysicalMaterial({
      color: '#7ea6b8', roughness: 0.12, metalness: 0.12,
      transparent: true, opacity: 0.52, transmission: 0.18, thickness: 0.2,
    }),
    warmGlow: new THREE.MeshBasicMaterial({ color: '#ffd29a', toneMapped: false }),
    coolGlow: new THREE.MeshBasicMaterial({ color: '#bfe8ff', toneMapped: false }),
    redGlow: new THREE.MeshBasicMaterial({ color: '#ff3b30', toneMapped: false }),
    amberGlow: new THREE.MeshBasicMaterial({ color: '#ffb02e', toneMapped: false }),
    greenGlow: new THREE.MeshBasicMaterial({ color: '#54ff9a', toneMapped: false }),
    windowWarm: new THREE.MeshBasicMaterial({ color: '#ffd7a0', toneMapped: false }),
    windowCool: new THREE.MeshBasicMaterial({ color: '#9edcff', toneMapped: false }),
    tile: standard('#c7d4d5', 0.58, 0.04, tileMap),
    platform: standard('#727c80', 0.78, 0.05, concreteMap),
    ballast: standard('#3f4245', 0.95, 0, asphaltMap),
    white: standard('#e9e6dc', 0.62, 0.02),
    black: standard('#15191e', 0.5, 0.25),
    yellow: standard('#e7ad32', 0.48, 0.18),
    seat: standard('#315b6b', 0.52, 0.28),
  };
}
