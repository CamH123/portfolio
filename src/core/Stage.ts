import * as THREE from "three";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { setMaxAnisotropy } from "./assets";

const MAX_DELTA = 0.1;
const MAX_PIXEL_RATIO = 1.75; // fill cost grows with its square
const ENVIRONMENT_BLUR = 0.04;

export class Stage {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(35, 1, 0.1, 100);
  readonly environment: THREE.Texture; // opt in per material through envMap, so pages stay unaffected
  readonly reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  private frameListeners = new Set<(dt: number, elapsed: number) => void>();
  private resizeListeners = new Set<(width: number, height: number) => void>();
  private dirty = true;
  private timer = new THREE.Timer();

  constructor(private canvas: HTMLCanvasElement) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: "high-performance" });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, MAX_PIXEL_RATIO));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    setMaxAnisotropy(this.renderer.capabilities.getMaxAnisotropy());

    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.environment = pmrem.fromScene(new RoomEnvironment(), ENVIRONMENT_BLUR).texture;
    pmrem.dispose();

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

  // frames are only drawn on request, so anything that changes what is visible must call this
  invalidate(): void {
    this.dirty = true;
  }

  start(): void {
    let elapsed = 0;
    this.renderer.setAnimationLoop(() => {
      this.timer.update();
      const dt = Math.min(this.timer.getDelta(), MAX_DELTA);
      elapsed += dt;
      this.frameListeners.forEach((cb) => cb(dt, elapsed));
      if (!this.dirty) return;
      this.dirty = false;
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
    this.invalidate();
  }
}
