import * as THREE from "three";
import type { Stage } from "../core/Stage";
import { magazine } from "../state/magazine";

export type Rect = { center: THREE.Vector3; width: number; depth: number };
export type DeskLayout = { frame: Rect; header: Rect; book: Rect; isSinglePage: boolean };

const CAMERA_DISTANCE = 20;
const CAMERA_TILT = THREE.MathUtils.degToRad(18);
const HEADER_DEPTH_FRACTION = 0.15;
const CONTENT_WIDTH_FRACTION = 11 / 12;

const createRect = (): Rect => ({ center: new THREE.Vector3(), width: 0, depth: 0 });

export class CameraRig {
  readonly layout: DeskLayout = {
    frame: createRect(),
    header: createRect(),
    book: createRect(),
    isSinglePage: magazine.state.isSinglePage,
  };

  private listeners = new Set<(layout: DeskLayout) => void>();

  constructor(private stage: Stage) {
    const { camera } = stage;
    camera.position.set(0, CAMERA_DISTANCE * Math.cos(CAMERA_TILT), CAMERA_DISTANCE * Math.sin(CAMERA_TILT));
    camera.lookAt(0, 0, 0);

    stage.onResize(() => this.update());
    magazine.subscribe((state) => {
      if (state.isSinglePage !== this.layout.isSinglePage) this.update();
    });
  }

  onLayout(cb: (layout: DeskLayout) => void): () => void {
    this.listeners.add(cb);
    cb(this.layout);
    return () => this.listeners.delete(cb);
  }

  private update(): void {
    const { camera } = this.stage;
    const { frame, header, book } = this.layout;

    frame.depth = 2 * CAMERA_DISTANCE * Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2);
    frame.width = frame.depth * camera.aspect;

    const contentWidth = frame.width * CONTENT_WIDTH_FRACTION;
    const headerDepth = frame.depth * HEADER_DEPTH_FRACTION;
    const bookDepth = frame.depth - headerDepth;
    const top = frame.center.z - frame.depth / 2;

    header.width = book.width = contentWidth;
    header.depth = headerDepth;
    book.depth = bookDepth;
    header.center.set(frame.center.x, 0, top + headerDepth / 2);
    book.center.set(frame.center.x, 0, top + headerDepth + bookDepth / 2);

    this.layout.isSinglePage = magazine.state.isSinglePage;
    this.listeners.forEach((cb) => cb(this.layout));
  }
}
