import * as THREE from "three";
import { setMaxAnisotropy } from "./assets";

const MAX_DELTA = 0.1;
const MAX_PIXEL_RATIO = 2;

export class Stage {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(35, 1, 0.1, 100);
  readonly reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  private frameListeners = new Set<(dt: number, elapsed: number) => void>();
  private resizeListeners = new Set<(width: number, height: number) => void>();
  private timer = new THREE.Timer();

  constructor(private canvas: HTMLCanvasElement) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, MAX_PIXEL_RATIO));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    setMaxAnisotropy(this.renderer.capabilities.getMaxAnisotropy());

    this.resize();
    new ResizeObserver(() => this.resize()).observe(canvas);
  }

  onFrame(cb: (dt: number, elapsed: number) => void): () => void {
    this.frameListeners.add(cb);
    return () => this.frameListeners.delete(cb);
  }

  onResize(cb: (width: number, height: number) => void): () => void {
    this.resizeListeners.add(cb);
    cb(this.canvas.clientWidth, this.canvas.clientHeight);
    return () => this.resizeListeners.delete(cb);
  }

  start(): void {
    let elapsed = 0;
    this.renderer.setAnimationLoop(() => {
      this.timer.update();
      const dt = Math.min(this.timer.getDelta(), MAX_DELTA);
      elapsed += dt;
      this.frameListeners.forEach((cb) => cb(dt, elapsed));
      this.renderer.render(this.scene, this.camera);
    });
  }

  private resize(): void {
    const { clientWidth: width, clientHeight: height } = this.canvas;
    if (!width || !height) return;
    this.renderer.setSize(width, height, false);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.resizeListeners.forEach((cb) => cb(width, height));
  }
}
