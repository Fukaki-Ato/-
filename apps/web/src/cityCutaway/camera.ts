import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';

export interface CameraRig {
  controls: OrbitControls;
  update(dt: number): void;
  reset(): void;
  setAutoRotate(enabled: boolean): void;
  toggleAutoRotate(): boolean;
  isAutoRotate(): boolean;
  dispose(): void;
}

export function createCameraRig(camera: THREE.PerspectiveCamera, element: HTMLElement): CameraRig {
  const controls = new OrbitControls(camera, element);
  controls.target.set(0, -0.4, 0);
  controls.enableDamping = true;
  controls.dampingFactor = 0.055;
  controls.enablePan = false;
  controls.minDistance = 20;
  controls.maxDistance = 85;
  controls.minPolarAngle = 0.32;
  controls.maxPolarAngle = Math.PI * 0.49;
  controls.autoRotate = true;
  controls.autoRotateSpeed = 0.32;
  controls.rotateSpeed = 0.55;
  controls.zoomSpeed = 0.75;
  controls.touches.ONE = THREE.TOUCH.ROTATE;
  controls.touches.TWO = THREE.TOUCH.DOLLY_ROTATE;
  let autoEnabled = true;
  let idleTimer = 0;

  const scheduleResume = () => {
    window.clearTimeout(idleTimer);
    idleTimer = window.setTimeout(() => {
      if (autoEnabled) controls.autoRotate = true;
    }, 3200);
  };
  const onStart = () => {
    controls.autoRotate = false;
    scheduleResume();
  };
  const onEnd = () => scheduleResume();
  controls.addEventListener('start', onStart);
  controls.addEventListener('end', onEnd);
  element.addEventListener('wheel', onStart, { passive: true });

  return {
    controls,
    update(dt) {
      controls.update(dt);
    },
    reset() {
      const compact = element.clientWidth / element.clientHeight < 0.75;
      camera.fov = compact ? 60 : 38;
      camera.updateProjectionMatrix();
      camera.position.set(compact ? 36 : 28, compact ? 29 : 21, compact ? 42 : 31);
      controls.target.set(0, -0.4, 0);
      controls.update();
    },
    setAutoRotate(enabled) {
      autoEnabled = enabled;
      controls.autoRotate = enabled;
      if (!enabled) window.clearTimeout(idleTimer);
    },
    toggleAutoRotate() {
      this.setAutoRotate(!autoEnabled);
      return autoEnabled;
    },
    isAutoRotate() {
      return controls.autoRotate;
    },
    dispose() {
      window.clearTimeout(idleTimer);
      controls.removeEventListener('start', onStart);
      controls.removeEventListener('end', onEnd);
      element.removeEventListener('wheel', onStart);
      controls.dispose();
    },
  };
}
