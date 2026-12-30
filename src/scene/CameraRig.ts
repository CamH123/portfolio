import * as THREE from "three";
import type { Stage } from "../core/Stage";
import { magazine } from "../state/magazine";

export type Rect = { center: THREE.Vector3; width: number; depth: number };
export type DeskLayout = { frame: Rect; header: Rect; cardHolder: Rect; book: Rect; isSinglePage: boolean };

const CAMERA_DISTANCE = 20;
const CAMERA_TILT = THREE.MathUtils.degToRad(24);
const HEADER_DEPTH_FRACTION = 0.24;
const CONTENT_WIDTH_FRACTION = 11 / 12;
const CARD_HOLDER_WIDTH_FRACTION = 0.2; // of header width
const CARD_HOLDER_OFFSET_FRACTION = 0.45; // of header width, right of its center
const CARD_HOLDER_MAX_OFFSET = 2.85; // of header depth, keeps it beside the nameplate on wide screens

const DESK_PLANE = new THREE.Plane(new THREE.Vector3(0, 1, 0));

const createRect = (): Rect => ({ center: new THREE.Vector3(), width: 0, depth: 0 });

export class CameraRig {
  readonly layout: DeskLayout = {
    frame: createRect(),
    header: createRect(),
    cardHolder: createRect(),
    book: createRect(),
    isSinglePage: magazine.state.isSinglePage,
  };

  private raycaster = new THREE.Raycaster();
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

  // desk point under a screen position given as fractions from the left and bottom of the viewport
  deskPoint(fromLeft: number, fromBottom: number): THREE.Vector3 {
    const { camera } = this.stage;
    camera.updateMatrixWorld();
    this.raycaster.setFromCamera(new THREE.Vector2(fromLeft * 2 - 1, fromBottom * 2 - 1), camera);
    return this.raycaster.ray.intersectPlane(DESK_PLANE, new THREE.Vector3())!;
  }

  private update(): void {
    const { frame, header, cardHolder, book } = this.layout;

    const topEdge = this.deskPoint(0.5, 1).z;
    const bottomEdge = this.deskPoint(0.5, 0).z;
    frame.depth = bottomEdge - topEdge;
    frame.width = this.deskPoint(1, 0.5).x - this.deskPoint(0, 0.5).x;
    frame.center.set(0, 0, (topEdge + bottomEdge) / 2);

    const contentWidth = frame.width * CONTENT_WIDTH_FRACTION;
    const headerDepth = frame.depth * HEADER_DEPTH_FRACTION;
    const bookDepth = frame.depth - headerDepth;
    const top = frame.center.z - frame.depth / 2;

    header.width = book.width = contentWidth;
    header.depth = headerDepth;
    book.depth = bookDepth;
    header.center.set(frame.center.x, 0, top + headerDepth / 2);
    cardHolder.width = header.width * CARD_HOLDER_WIDTH_FRACTION;
    cardHolder.depth = headerDepth;
    cardHolder.center.copy(header.center).x += Math.min(
      header.width * CARD_HOLDER_OFFSET_FRACTION,
      headerDepth * CARD_HOLDER_MAX_OFFSET,
    );
    book.center.set(frame.center.x, 0, top + headerDepth + bookDepth / 2);

    this.layout.isSinglePage = magazine.state.isSinglePage;
    this.listeners.forEach((cb) => cb(this.layout));
  }
}
