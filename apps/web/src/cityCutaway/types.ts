import type * as THREE from 'three';

export interface AnimatedLayer {
  update(time: number, dt: number): void;
  dispose?(): void;
}

export interface CutawayMaterials {
  asphalt: THREE.MeshStandardMaterial;
  concrete: THREE.MeshStandardMaterial;
  paleConcrete: THREE.MeshStandardMaterial;
  brick: THREE.MeshStandardMaterial;
  roof: THREE.MeshStandardMaterial;
  soil: THREE.MeshStandardMaterial[];
  metal: THREE.MeshStandardMaterial;
  darkMetal: THREE.MeshStandardMaterial;
  glass: THREE.MeshPhysicalMaterial;
  warmGlow: THREE.MeshBasicMaterial;
  coolGlow: THREE.MeshBasicMaterial;
  redGlow: THREE.MeshBasicMaterial;
  amberGlow: THREE.MeshBasicMaterial;
  greenGlow: THREE.MeshBasicMaterial;
  windowWarm: THREE.MeshBasicMaterial;
  windowCool: THREE.MeshBasicMaterial;
  tile: THREE.MeshStandardMaterial;
  platform: THREE.MeshStandardMaterial;
  ballast: THREE.MeshStandardMaterial;
  white: THREE.MeshStandardMaterial;
  black: THREE.MeshStandardMaterial;
  yellow: THREE.MeshStandardMaterial;
  seat: THREE.MeshStandardMaterial;
}

export interface CutawayStats {
  time: number;
  paused: boolean;
  autoRotate: boolean;
  drawCalls: number;
  triangles: number;
  cameraDistance: number;
}
