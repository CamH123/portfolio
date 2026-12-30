import * as THREE from "three";
import type { Stage } from "./Stage";

export type PointerHit = { object: THREE.Object3D; point: THREE.Vector3; uv?: THREE.Vector2 };
export type Interactive = {
  cursor?: string;
  onHoverChange?: (hovered: boolean) => void;
  onClick?: (hit: PointerHit) => void;
  onPointerDown?: (hit: PointerHit, e: PointerEvent) => void;
  onPointerMove?: (e: PointerEvent) => void;
  onPointerUp?: (e: PointerEvent) => void;
};

const CLICK_TOLERANCE = 0.005; // fraction of canvas diagonal

type Registrant = { object: THREE.Object3D; handlers: Interactive };
type Pressed = { registrant: Registrant; hit: PointerHit; x: number; y: number };

export class Pointer {
  private canvas: HTMLCanvasElement;
  private camera: THREE.PerspectiveCamera;
  private raycaster = new THREE.Raycaster();
  private registrants = new Set<Registrant>();
  private hovered: Registrant | null = null;
  private pressed: Pressed | null = null;
  private ndc = new THREE.Vector2();
  private hoverFrame = 0;
  private hoverEvent: PointerEvent | null = null;

  constructor(stage: Stage) {
    this.canvas = stage.renderer.domElement;
    this.camera = stage.camera;
    this.canvas.addEventListener("pointerdown", this.handleDown);
    this.canvas.addEventListener("pointermove", this.handleMove);
    this.canvas.addEventListener("pointerup", this.handleUp);
    this.canvas.addEventListener("pointerleave", this.handleLeave);
  }

  register(object: THREE.Object3D, handlers: Interactive): () => void {
    const registrant = { object, handlers };
    this.registrants.add(registrant);
    return () => {
      this.registrants.delete(registrant);
      if (this.hovered === registrant) this.setHovered(null);
      if (this.pressed?.registrant === registrant) this.pressed = null;
    };
  }

  toNdc(clientX: number, clientY: number): THREE.Vector2 {
    const rect = this.canvas.getBoundingClientRect();
    return this.ndc.set(
      ((clientX - rect.left) / rect.width) * 2 - 1,
      -((clientY - rect.top) / rect.height) * 2 + 1,
    );
  }

  intersectPlane(clientX: number, clientY: number, plane: THREE.Plane): THREE.Vector3 | null {
    this.raycaster.setFromCamera(this.toNdc(clientX, clientY), this.camera);
    return this.raycaster.ray.intersectPlane(plane, new THREE.Vector3());
  }

  private pick(e: PointerEvent): { registrant: Registrant; hit: PointerHit } | null {
    this.raycaster.setFromCamera(this.toNdc(e.clientX, e.clientY), this.camera);
    let best: { registrant: Registrant; hit: PointerHit; distance: number } | null = null;
    for (const registrant of this.registrants) {
      const [first] = this.raycaster.intersectObject(registrant.object, true);
      if (first && (!best || first.distance < best.distance)) {
        best = {
          registrant,
          distance: first.distance,
          hit: { object: first.object, point: first.point, uv: first.uv },
        };
      }
    }
    return best;
  }

  private setHovered(registrant: Registrant | null): void {
    if (this.hovered === registrant) return;
    this.hovered?.handlers.onHoverChange?.(false);
    this.hovered = registrant;
    registrant?.handlers.onHoverChange?.(true);
    this.canvas.style.cursor = registrant?.handlers.cursor ?? "";
  }

  // picking raycasts every registrant, so hover runs at most once per frame
  private queueHover(e: PointerEvent): void {
    this.hoverEvent = e;
    this.hoverFrame ||= requestAnimationFrame(() => {
      this.hoverFrame = 0;
      if (this.hoverEvent && !this.pressed) this.setHovered(this.pick(this.hoverEvent)?.registrant ?? null);
    });
  }

  private handleDown = (e: PointerEvent): void => {
    this.hoverEvent = null;
    const picked = this.pick(e);
    if (!picked) return;
    this.pressed = { ...picked, x: e.clientX, y: e.clientY };
    this.canvas.setPointerCapture(e.pointerId);
    picked.registrant.handlers.onPointerDown?.(picked.hit, e);
  };

  private handleMove = (e: PointerEvent): void => {
    if (this.pressed) {
      this.pressed.registrant.handlers.onPointerMove?.(e);
      return;
    }
    this.queueHover(e);
  };

  private handleUp = (e: PointerEvent): void => {
    const pressed = this.pressed;
    if (!pressed) return;
    this.pressed = null;
    if (this.canvas.hasPointerCapture(e.pointerId)) this.canvas.releasePointerCapture(e.pointerId);

    const { handlers } = pressed.registrant;
    handlers.onPointerUp?.(e);
    const moved = Math.hypot(e.clientX - pressed.x, e.clientY - pressed.y);
    const diagonal = Math.hypot(this.canvas.clientWidth, this.canvas.clientHeight);
    if (moved < diagonal * CLICK_TOLERANCE) handlers.onClick?.(pressed.hit);
    this.setHovered(this.pick(e)?.registrant ?? null);
  };

  private handleLeave = (): void => {
    this.hoverEvent = null;
    if (!this.pressed) this.setHovered(null);
  };
}
