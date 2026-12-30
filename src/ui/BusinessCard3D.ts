import * as THREE from "three";
import type { Pointer } from "../core/Pointer";
import type { Stage } from "../core/Stage";
import { ease, type Animator } from "../core/Tween";
import { loadFonts } from "../layout/fonts";
import { box } from "../layout/nodes";
import { createSurface, type Page } from "../magazine/PageRenderer";
import type { CameraRig } from "../scene/CameraRig";
import { colors } from "../theme";
import { BusinessCardA11y } from "./BusinessCardA11y";
import { buildBusinessCard, CARD_HEIGHT } from "./businessCardContent";
import { CardHolder3D, createCardMaterial, type CardPose } from "./CardHolder3D";

const VIEWPORT_WIDTH_RATIO = 0.75;
const VIEWPORT_HEIGHT_RATIO = 0.84;
const CARD_ASPECT = 16 / 9;
const CAMERA_DISTANCE_RATIO = 0.5; // dialog distance, of camera distance to the desk
const BACKDROP_GAP_RATIO = 0.01; // behind the card, of dialog distance
const BACKDROP_OPACITY = 0.6;
const BACKDROP_START = 0.45; // of flight progress
const OPEN_DURATION = 1.1;
const CLOSE_DURATION = 0.8;
const MIN_CLOSE_FRACTION = 0.4; // of close duration, when interrupted early
const SLIDE_END = 0.25; // of progress; before it the card only slides out of the holder
const LIFT_HANDLE = 0.5; // of the slide, carried on into the flight
const ARC_DRIFT = 0.8; // of the way to the dialog, for the upper handle
const MAX_TEXTURE_HEIGHT = 2048;
const RESOLUTION_TOLERANCE = 0.25;

type State = "closed" | "opening" | "open" | "closing";
type Pose = Omit<CardPose, "slide">;

export class BusinessCard3D {
  private holder: CardHolder3D;
  private a11y: BusinessCardA11y;
  private state: State = "closed";
  private progress = 0;
  private cancelTween = () => {};
  private surface: Page | null = null;
  private surfaceHeight = 0;
  private disposers: (() => void)[] = [];
  private from: CardPose | null = null;
  private to: Pose | null = null;
  private opening = false;

  private cardMaterial = createCardMaterial();
  private card = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), this.cardMaterial.material);
  private path = new THREE.CubicBezierCurve3();
  private backdropMaterial = new THREE.MeshBasicMaterial({
    color: colors.black,
    transparent: true,
    opacity: 0,
    depthWrite: false,
    toneMapped: false,
  });
  private backdrop = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), this.backdropMaterial);

  constructor(
    private stage: Stage,
    private pointer: Pointer,
    rig: CameraRig,
    private animator: Animator,
  ) {
    this.holder = new CardHolder3D(stage, pointer, rig, animator, () => this.open());
    this.a11y = new BusinessCardA11y(() => this.open());

    this.card.visible = this.backdrop.visible = false;
    this.cardMaterial.material.transparent = true; // sorts above the backdrop while still behind it
    this.card.castShadow = this.card.receiveShadow = true;
    this.card.renderOrder = 2;
    this.backdrop.renderOrder = 1;
    stage.scene.add(this.backdrop, this.card);

    rig.onLayout((layout) => this.a11y.setAvailable(!layout.isSinglePage));
    stage.onFrame(() => this.state !== "closed" && this.surface?.update());
    stage.onResize(() => this.relayout());
    window.addEventListener("keydown", (e) => {
      if (e.key === "Escape") this.close();
    });
  }

  private async open(): Promise<void> {
    if (this.state !== "closed" || this.opening) return;
    this.opening = true;
    await loadFonts();
    this.opening = false;
    if (this.state !== "closed") return;

    this.state = "opening";
    this.a11y.setOpen(true);
    this.buildSurface();
    this.from = this.holder.cardPose();
    this.to = this.dialogPose();
    this.holder.setCardHidden(true);
    this.card.visible = this.backdrop.visible = true;
    this.surface!.setActive(true);

    this.disposers.push(
      this.pointer.register(this.card, { onClick: (hit) => hit.uv && this.followLink(hit.uv) }),
      this.pointer.register(this.backdrop, { onClick: () => this.close() }),
    );

    this.progress = 0;
    this.applyPose();
    this.runLift(1, OPEN_DURATION, () => (this.state = "open"));
  }

  private close(): void {
    if (this.state !== "open" && this.state !== "opening") return;
    this.state = "closing";
    this.disposers.forEach((dispose) => dispose());
    this.disposers = [];
    this.surface?.setActive(false);
    this.runLift(0, CLOSE_DURATION * Math.max(this.progress, MIN_CLOSE_FRACTION), () => {
      this.card.visible = this.backdrop.visible = false;
      this.cardMaterial.material.map = null;
      this.surface?.dispose();
      this.surface = null;
      this.holder.setCardHidden(false);
      this.state = "closed";
      this.a11y.setOpen(false);
    });
  }

  private runLift(target: number, duration: number, onComplete: () => void): void {
    this.cancelTween();
    const start = this.progress;
    this.cancelTween = this.animator.to({
      duration,
      ease: ease.inOutCubic,
      instantIfReducedMotion: true,
      onUpdate: (t) => {
        this.progress = THREE.MathUtils.lerp(start, target, t);
        this.applyPose();
      },
      onComplete,
    });
  }

  private followLink(uv: THREE.Vector2): void {
    const href = this.surface?.hitTest(uv.x, uv.y);
    if (!href) return;
    if (href.startsWith("mailto:")) window.location.href = href;
    else window.open(href, "_blank", "noopener,noreferrer");
  }

  // fills min(75vw, 84dvh * 16/9) of the viewport, centered and flat to the screen
  private dialogPose(): Pose {
    const { camera } = this.stage;
    const distance = camera.position.length() * CAMERA_DISTANCE_RATIO;
    const viewHeight = 2 * distance * Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2);
    const viewWidth = viewHeight * camera.aspect;
    const widthFraction = Math.min(VIEWPORT_WIDTH_RATIO, VIEWPORT_HEIGHT_RATIO * CARD_ASPECT / camera.aspect);
    const width = viewWidth * widthFraction;
    const position = camera.getWorldDirection(new THREE.Vector3()).multiplyScalar(distance).add(camera.position);
    return { position, quaternion: camera.quaternion.clone(), width, height: width / CARD_ASPECT };
  }

  private applyPose(): void {
    const { from, to, progress, path } = this;
    if (!from || !to) return;

    const flight = Math.max(0, (progress - SLIDE_END) / (1 - SLIDE_END));
    if (progress < SLIDE_END) {
      this.card.position.copy(from.position).addScaledVector(from.slide, progress / SLIDE_END);
    } else {
      // the lower handle continues the slide's direction, so there is no kink between them
      path.v0.copy(from.position).add(from.slide);
      path.v1.copy(path.v0).addScaledVector(from.slide, LIFT_HANDLE);
      path.v2.lerpVectors(path.v0, to.position, ARC_DRIFT);
      path.v3.copy(to.position);
      path.getPoint(flight, this.card.position);
    }

    const turn = THREE.MathUtils.smoothstep(flight, 0, 1);
    this.card.quaternion.slerpQuaternions(from.quaternion, to.quaternion, turn);
    this.card.scale.set(THREE.MathUtils.lerp(from.width, to.width, turn), THREE.MathUtils.lerp(from.height, to.height, turn), 1);
    this.cardMaterial.flat.value = turn;
    this.backdropMaterial.opacity = BACKDROP_OPACITY * THREE.MathUtils.smoothstep(progress, BACKDROP_START, 1);
    this.placeBackdrop();
  }

  private placeBackdrop(): void {
    const { camera } = this.stage;
    const distance = camera.position.length() * CAMERA_DISTANCE_RATIO * (1 + BACKDROP_GAP_RATIO);
    const height = 2 * distance * Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2);
    this.backdrop.scale.set(height * camera.aspect, height, 1);
    this.backdrop.quaternion.copy(camera.quaternion);
    this.backdrop.position.copy(camera.getWorldDirection(new THREE.Vector3()).multiplyScalar(distance).add(camera.position));
  }

  private wantedPixelHeight(): number {
    const { renderer } = this.stage;
    const pixelHeight = (this.dialogPose().height / this.viewHeightAtDialog()) * renderer.domElement.clientHeight * renderer.getPixelRatio();
    return Math.min(Math.round(pixelHeight), MAX_TEXTURE_HEIGHT);
  }

  private viewHeightAtDialog(): number {
    const { camera } = this.stage;
    return 2 * camera.position.length() * CAMERA_DISTANCE_RATIO * Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2);
  }

  private buildSurface(): void {
    this.surface?.dispose();
    this.surfaceHeight = this.wantedPixelHeight();
    const paper = box({ width: "100%", height: "100%", backgroundColor: colors.eggshell }, buildBusinessCard());
    this.surface = createSurface(paper, CARD_HEIGHT, this.surfaceHeight);
    this.surface.setActive(this.state === "opening" || this.state === "open");
    this.cardMaterial.material.map = this.surface.texture;
    this.cardMaterial.material.needsUpdate = true;
  }

  private relayout(): void {
    if (this.state === "closed") return;
    this.from = this.holder.cardPose();
    this.to = this.dialogPose();
    this.applyPose();
    if (Math.abs(this.wantedPixelHeight() / this.surfaceHeight - 1) > RESOLUTION_TOLERANCE) this.buildSurface();
  }
}
