import * as THREE from "three";
import type { Stage } from "../core/Stage";
import type { Pointer, PointerHit } from "../core/Pointer";
import { Animator, damp, ease } from "../core/Tween";
import { magazine, type FlipDriver } from "../state/magazine";
import type { DeskLayout } from "../scene/CameraRig";
import { Sheet, sheetThicknesses } from "./Sheet";

const PAGE_ASPECT_RATIO = 1 / 1.25;
const WIDTH_SCALE = 0.8;
const HEIGHT_SCALE = 1;
const BOOK_SCALE = 0.9; // of the largest book that fits the layout

const FLIP_DURATION = 1.0;
const FLIP_STAGGER = 0.12;
const MAX_MULTI_FLIP_DURATION = 1.8;
const SLIDE_DAMPING = 8;
const DRAG_DAMPING = 25;
const DRAG_ZONE = 0.5; // fraction of page width from the spine where a drag may start
const DRAG_START_PROGRESS = 0.02;
const FLICK_VELOCITY = 1.5; // progress per second
const MIN_SETTLE_DURATION = 0.15;
const GUTTER_CONVERGENCE = 0.05; // fraction of the resting stack height left at the binding
const DESK_CLEARANCE_RATIO = 0.01; // of block thickness; keeps the gutter floor above the desk
const SPINE_OFFSET_RATIO = 1e-3; // of block thickness, keeps the spine wrap off the sheets' end faces
const SIZE_EPSILON = 1e-4;
const SLIDE_SETTLE_RATIO = 1e-4; // of page width
const DRAG_SETTLE_PROGRESS = 1e-4;
const FACE_FLIP_PROGRESS = 0.5; // past this the back face is the one seen from above

type Drag = {
  sheet: Sheet;
  side: 1 | -1;
  startProgress: number;
  grabX: number;
  started: boolean;
  lastProgress: number;
  lastTime: number;
  velocity: number;
};

const deskPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
const reportedPage = (turned: number) => (turned > 0 ? 2 * turned - 1 : 0);

function computePageSize({ book, isSinglePage }: DeskLayout) {
  const availableWidth = book.width * (isSinglePage ? 1 : WIDTH_SCALE);
  const availableHeight = book.depth * HEIGHT_SCALE;

  let width = isSinglePage ? availableWidth : availableWidth / 2;
  let height = width / PAGE_ASPECT_RATIO;
  if (height > availableHeight) {
    height = availableHeight;
    width = height * PAGE_ASPECT_RATIO;
  }
  return { width: width * BOOK_SCALE, height: height * BOOK_SCALE };
}

export class Book implements FlipDriver {
  readonly group = new THREE.Group();

  private sheets: Sheet[] = [];
  private frontSpine = new THREE.Mesh();
  private backSpine = new THREE.Mesh();
  private textures: (THREE.Texture | null)[];
  private linkResolver: ((page: number, uv: THREE.Vector2) => string | null) | null = null;
  private layout: DeskLayout | null = null;
  private pageWidth = 0;
  private pageHeight = 0;
  private sheetCount = magazine.pageCount / 2;
  private turned = Math.ceil(magazine.state.currentPage / 2);
  private shown = magazine.state.currentPage;
  private single = magazine.state.isSinglePage;
  private offsetX = 0;
  private flipping = false;
  private stale = true;
  private drag: Drag | null = null;
  private dragged = false;
  private dragCurrent = 0;
  private dragTarget = 0;
  private disposers: (() => void)[] = [];

  constructor(private stage: Stage, private pointer: Pointer, private animator: Animator) {
    this.textures = Array.from({ length: magazine.pageCount }, () => null);
    this.group.add(this.frontSpine, this.backSpine);
    stage.scene.add(this.group);
    magazine.setDriver(this);

    this.disposers.push(pointer.register(this.group, {
      cursor: "pointer",
      onClick: (hit) => this.handleClick(hit),
      onPointerDown: (hit) => this.handleDown(hit),
      onPointerMove: (e) => this.handleMove(e),
      onPointerUp: () => this.handleUp(),
    }));

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "ArrowLeft") magazine.flipPrev();
      else if (e.key === "ArrowRight") magazine.flipNext();
    };
    window.addEventListener("keydown", onKeyDown);
    this.disposers.push(() => window.removeEventListener("keydown", onKeyDown));
    this.disposers.push(stage.onFrame((dt) => this.update(dt)));
  }

  dispose(): void {
    this.disposers.forEach((dispose) => dispose());
    this.stage.scene.remove(this.group);
  }

  applyLayout(layout: DeskLayout): void {
    const firstLayout = !this.layout;
    this.layout = layout;
    this.single = layout.isSinglePage;
    const { width, height } = computePageSize(layout);

    if (!this.sheets.length) this.createSheets(width, height);
    else if (Math.abs(width - this.pageWidth) > SIZE_EPSILON || Math.abs(height - this.pageHeight) > SIZE_EPSILON) {
      this.sheets.forEach((sheet) => sheet.resize(width, height));
    }
    this.pageWidth = width;
    this.pageHeight = height;
    this.syncSheets();

    if (firstLayout) this.offsetX = this.targetOffset();
    this.placeGroup();
  }

  get pageSize(): { width: number; height: number } {
    return { width: this.pageWidth, height: this.pageHeight };
  }

  setLinkResolver(resolver: (page: number, uv: THREE.Vector2) => string | null): void {
    this.linkResolver = resolver;
  }

  setPageTexture(page: number, texture: THREE.Texture | null): void {
    this.textures[page] = texture;
    this.sheets[page >> 1]?.setFaceTexture(page % 2 === 0 ? "front" : "back", texture);
    this.stage.invalidate();
  }

  flip(page: number): void {
    const target = Math.min(Math.max(page, 0), magazine.pageCount - 1);
    const turned = Math.ceil(target / 2);
    this.go(turned, this.single ? target : reportedPage(turned));
  }

  flipNext(): void {
    if (this.single) {
      if (this.shown < magazine.pageCount - 1) this.flip(this.shown + 1);
    } else if (this.turned < this.sheetCount) {
      this.go(this.turned + 1, reportedPage(this.turned + 1));
    }
  }

  flipPrev(): void {
    if (this.single) {
      if (this.shown > 0) this.flip(this.shown - 1);
    } else if (this.turned > 0) {
      this.go(this.turned - 1, reportedPage(this.turned - 1));
    }
  }

  private createSheets(width: number, height: number): void {
    for (let k = 0; k < this.sheetCount; k++) {
      const sheet = new Sheet(k, this.sheetCount, width, height);
      sheet.setFaceTexture("front", this.textures[2 * k]);
      sheet.setFaceTexture("back", this.textures[2 * k + 1]);
      sheet.setProgress(k < this.turned ? 1 : 0);
      this.sheets.push(sheet);
      this.group.add(sheet);
    }
    this.buildSpines();
  }

  // the covers wrap around the spine: a panel sampling the cover texture's binding-side edge column
  private buildSpines(): void {
    const build = (mesh: THREE.Mesh, side: 1 | -1, u: number, material: THREE.Material) => {
      const geometry = new THREE.PlaneGeometry(1, 1).rotateY((-side * Math.PI) / 2).translate(0, 0.5, 0);
      const position = geometry.getAttribute("position");
      const uv = geometry.getAttribute("uv");
      for (let v = 0; v < position.count; v++) uv.setXY(v, u, 1 - (position.getZ(v) + 0.5));
      mesh.geometry.dispose();
      mesh.geometry = geometry;
      mesh.material = material;
      mesh.castShadow = true;
      mesh.receiveShadow = true;
    };
    build(this.frontSpine, 1, 0, this.sheets[0].faceMaterial.front);
    build(this.backSpine, -1, 1, this.sheets[this.sheets.length - 1].faceMaterial.back);
  }

  private go(targetTurned: number, shownPage: number): void {
    if (this.flipping) return;
    this.flipping = true;
    this.shown = shownPage;
    magazine.handleFlipState(true);

    const forward = targetTurned > this.turned;
    const count = Math.abs(targetTurned - this.turned);
    const stagger = count > 1 ? Math.min(FLIP_STAGGER, (MAX_MULTI_FLIP_DURATION - FLIP_DURATION) / (count - 1)) : 0;
    let remaining = count;
    if (!count) return this.finish(targetTurned);

    for (let i = 0; i < count; i++) {
      const sheet = this.sheets[forward ? this.turned + i : this.turned - 1 - i];
      this.animator.to({
        duration: FLIP_DURATION,
        delay: i * stagger,
        ease: ease.inOutCubic,
        instantIfReducedMotion: true,
        onUpdate: (t) => this.turnSheet(sheet, forward ? t : 1 - t),
        onComplete: () => --remaining === 0 && this.finish(targetTurned),
      });
    }
  }

  private finish(turned: number): void {
    this.turned = turned;
    this.flipping = false;
    magazine.handleFlipState(false);
    magazine.handlePageFlip(this.single ? this.shown : reportedPage(turned));
  }

  private targetOffset(): number {
    if (!this.single) return 0;
    return (this.shown % 2 === 1 ? 1 : -1) * (this.pageWidth / 2);
  }

  private placeGroup(): void {
    if (!this.layout) return;
    const { center } = this.layout.book;
    this.group.position.set(center.x + this.offsetX, center.y, center.z);
  }

  private update(dt: number): void {
    if (!this.layout) return;
    this.slide(dt);
    this.followDrag(dt);
    if (this.stale) this.syncSheets();
  }

  private slide(dt: number): void {
    const target = this.targetOffset();
    if (this.offsetX === target) return;
    this.offsetX = this.stage.reducedMotion ? target : damp(this.offsetX, target, SLIDE_DAMPING, dt);
    if (Math.abs(target - this.offsetX) < this.pageWidth * SLIDE_SETTLE_RATIO) this.offsetX = target;
    this.placeGroup();
    this.stage.invalidate();
  }

  private followDrag(dt: number): void {
    if (!this.drag?.started || this.dragCurrent === this.dragTarget) return;
    this.dragCurrent = damp(this.dragCurrent, this.dragTarget, DRAG_DAMPING, dt);
    if (Math.abs(this.dragTarget - this.dragCurrent) < DRAG_SETTLE_PROGRESS) this.dragCurrent = this.dragTarget;
    this.turnSheet(this.drag.sheet, this.dragCurrent);
  }

  private turnSheet(sheet: Sheet, progress: number): void {
    sheet.setProgress(progress);
    this.stale = true;
  }

  private syncSheets(): void {
    if (!this.sheets.length) return;
    this.stale = false;
    this.updateGutter();
    this.sheets.forEach((sheet, i) => {
      sheet.commit();
      // the next sheet up its stack: the previous one on the right, the following one on the left
      const above = sheet.turn === 0 ? this.sheets[i - 1] : sheet.turn === 1 ? this.sheets[i + 1] : undefined;
      sheet.setCovered(above?.turn === sheet.turn);
    });
    this.stage.invalidate();
  }

  // resting stacks converge on the shared hinge only while the book is open
  private updateGutter(): void {
    const thicknesses = sheetThicknesses(this.sheetCount, this.pageHeight);
    const block = thicknesses.reduce((a, b) => a + b, 0);
    const first = this.sheets[0].turn;
    const last = this.sheets[this.sheets.length - 1].turn;

    const heightRight = this.sheets.reduce((sum, sheet, i) => sum + thicknesses[i] * (1 - sheet.turn), 0);
    const heightLeft = this.sheets.reduce((sum, sheet, i) => sum + thicknesses[i] * sheet.turn, 0);
    // both top surfaces meet at one shared gutter floor
    const open = Math.min(first, 1 - last);
    const shorter = Math.min(heightRight, heightLeft);
    const floor = Math.min(Math.max(shorter * GUTTER_CONVERGENCE, block * DESK_CLEARANCE_RATIO), shorter);
    this.sheets.forEach((sheet) => sheet.setGutter(floor, open));

    // spine wraps shut only while closed, hugging the block's binding edge
    const offset = block * SPINE_OFFSET_RATIO;
    const front = block * (1 - open) * (1 - first);
    const back = block * (1 - open) * last;
    this.frontSpine.visible = front > 0;
    this.backSpine.visible = back > 0;
    this.frontSpine.scale.set(1, front, this.pageHeight);
    this.backSpine.scale.set(1, back, this.pageHeight);
    this.frontSpine.position.x = -offset;
    this.backSpine.position.x = offset;
  }

  private handleClick(hit: PointerHit): void {
    if (this.dragged || !this.layout) return;
    const href = this.resolveLink(hit);
    if (href) return this.openLink(href);
    if (hit.point.x >= this.layout.book.center.x) magazine.flipNext();
    else magazine.flipPrev();
  }

  private resolveLink(hit: PointerHit): string | null {
    const sheet = hit.object.parent;
    const index = this.sheets.findIndex((candidate) => candidate === sheet);
    if (index < 0 || !hit.uv || this.flipping || !this.linkResolver) return null;
    const page = 2 * index + (this.sheets[index].turn > FACE_FLIP_PROGRESS ? 1 : 0);
    return this.linkResolver(page, hit.uv);
  }

  private openLink(href: string): void {
    if (href.startsWith("mailto:")) window.location.href = href;
    else window.open(href, "_blank", "noopener");
  }

  private handleDown(hit: PointerHit): void {
    this.dragged = false;
    if (this.flipping || this.single) return;

    const local = this.group.worldToLocal(hit.point.clone());
    if (Math.abs(local.x) < this.pageWidth * DRAG_ZONE) return;

    const side = local.x > 0 ? 1 : -1;
    const sheet = this.sheets[side > 0 ? this.turned : this.turned - 1];
    if (!sheet) return;

    const startProgress = side > 0 ? 0 : 1;
    this.drag = { sheet, side, startProgress, grabX: local.x, started: false, lastProgress: startProgress, lastTime: 0, velocity: 0 };
  }

  private handleMove(e: PointerEvent): void {
    const drag = this.drag;
    if (!drag) return;
    const point = this.pointer.intersectPlane(e.clientX, e.clientY, deskPlane);
    if (!point) return;

    const x = this.group.worldToLocal(point).x;
    // anchored at the grab point: 0 at the right-page grab, 1 at the left-page grab, full turn at the far edge
    const raw = drag.side > 0
      ? (drag.grabX - x) / (drag.grabX + this.pageWidth)
      : (this.pageWidth - x) / (this.pageWidth - drag.grabX);
    const progress = THREE.MathUtils.clamp(raw, 0, 1);

    if (!drag.started) {
      if (Math.abs(progress - drag.startProgress) < DRAG_START_PROGRESS) return;
      drag.started = true;
      this.dragged = true;
      this.flipping = true;
      this.dragCurrent = drag.startProgress;
      drag.lastProgress = drag.startProgress;
      drag.lastTime = e.timeStamp;
      magazine.handleFlipState(true);
    }

    const dt = (e.timeStamp - drag.lastTime) / 1000;
    if (dt > 0) {
      drag.velocity = THREE.MathUtils.lerp(drag.velocity, (progress - drag.lastProgress) / dt, 0.5);
      drag.lastProgress = progress;
      drag.lastTime = e.timeStamp;
    }
    this.dragTarget = progress;
  }

  private handleUp(): void {
    const drag = this.drag;
    this.drag = null;
    if (!drag?.started) return;

    const towardTarget = drag.velocity * drag.side;
    const pastHalf = drag.side > 0 ? this.dragTarget > 0.5 : this.dragTarget < 0.5;
    const complete = pastHalf || towardTarget > FLICK_VELOCITY;
    const endProgress = complete ? 1 - drag.startProgress : drag.startProgress;
    const from = this.dragCurrent;
    const turned = this.turned + (complete ? drag.side : 0);
    this.shown = reportedPage(turned);

    this.animator.to({
      duration: Math.max(FLIP_DURATION * Math.abs(endProgress - from), MIN_SETTLE_DURATION),
      ease: ease.outCubic,
      instantIfReducedMotion: true,
      onUpdate: (t) => this.turnSheet(drag.sheet, THREE.MathUtils.lerp(from, endProgress, t)),
      onComplete: () => this.finish(turned),
    });
  }
}
