import * as THREE from "three";
import { Text } from "troika-three-text";
import { FONTS, loadTexture } from "../core/assets";
import type { Pointer } from "../core/Pointer";
import type { Stage } from "../core/Stage";
import { ease, type Animator } from "../core/Tween";
import type { CameraRig, DeskLayout } from "../scene/CameraRig";
import { colors } from "../theme";

const LEATHER_URL = "/desk/leather.jpg";
const PAPER_URL = "/desk/paper(2).jpg";

const HOLDER_WIDTH_RATIO = 0.05; // of viewport width
const HOLDER_HEIGHT_RATIO = 0.3; // of viewport height
const HOLDER_BOTTOM_RATIO = 0.13; // of viewport height
const LEATHER_WIDTH_RATIO = 0.45; // of holder width
const LEATHER_CORNER_RATIO = 0.17; // of holder width
const LEATHER_THICKNESS_RATIO = 0.06; // of holder width
const NOTCH_RADIUS_X_RATIO = 0.28; // of holder width
const NOTCH_RADIUS_Y_RATIO = 0.4; // of holder width
const CARD_WIDTH_RATIO = 0.9; // of holder width
const CARD_INSET_RATIO = 0.11; // of holder depth, top and bottom
const CARD_THICKNESS_RATIO = 0.02; // of holder width
const LABEL_SIZE_RATIO = 0.18; // of holder width
const LABEL_LINE_HEIGHT = 1.2;
const LABEL_RIGHT_PADDING_RATIO = 0.12; // of card width
const LABEL_LIFT_RATIO = 0.004; // of holder width
const LAYER_GAP_RATIO = 0.002; // of holder width
const HOVER_SLIDE_RATIO = 0.17; // of card width
const SETTLE_KEYFRAMES = [
  [0, 0],
  [0.35, 0.06],
  [0.7, -0.04],
  [1, 0],
] as const; // [progress, offset as a fraction of holder width]
const ENTRANCE_DELAY = 0.1;
const ENTRANCE_DURATION = 0.45;
const ENTRANCE_START_SCALE = 0.995;
const SETTLE_DELAY = 0.55;
const SETTLE_DURATION = 0.85;
const HOVER_DURATION = 0.2;
const CURVE_SEGMENTS = 24;

export type CardPose = { center: THREE.Vector3; length: number; width: number };

export class CardHolder3D {
  private group = new THREE.Group();
  private cardGroup = new THREE.Group();
  private leatherMaterial = new THREE.MeshStandardMaterial({ roughness: 0.85 });
  private paperMaterial = new THREE.MeshStandardMaterial({ roughness: 0.9 });
  private label = new Text();
  private leather: THREE.Mesh | null = null;
  private card: THREE.Mesh | null = null;
  private textures: { leather?: THREE.Texture; paper?: THREE.Texture } = {};
  private layout: DeskLayout | null = null;
  private holderWidth = 0;
  private cardWidth = 0;
  private cardLength = 0;
  private cardTop = 0;
  private settleOffset = 0;
  private hover = 0;
  private cancelHover = () => {};
  private interactive = false;
  private shown = false;
  private cardHidden = false;
  private unregister: (() => void) | null = null;

  constructor(
    private stage: Stage,
    private pointer: Pointer,
    rig: CameraRig,
    private animator: Animator,
    private onOpen: () => void,
  ) {
    this.group.add(this.cardGroup);
    stage.scene.add(this.group);

    this.label.text = "Business Card";
    this.label.font = FONTS.serifBold;
    this.label.color = colors.black;
    this.label.anchorX = "center";
    this.label.anchorY = "middle";
    this.label.rotation.set(-Math.PI / 2, 0, -Math.PI / 2);
    this.cardGroup.add(this.label);

    for (const material of [this.leatherMaterial, this.paperMaterial]) material.transparent = true;
    this.setOpacity(0);
    this.group.scale.setScalar(ENTRANCE_START_SCALE);

    rig.onLayout((layout) => {
      this.layout = layout;
      this.rebuild();
    });

    Promise.all([loadTexture(LEATHER_URL), loadTexture(PAPER_URL)]).then(([leather, paper]) => {
      this.textures = { leather, paper };
      this.leatherMaterial.map = leather;
      this.paperMaterial.map = paper;
      for (const material of [this.leatherMaterial, this.paperMaterial]) material.needsUpdate = true;
      this.rebuild();
      this.playEntrance();
    });
  }

  cardPose(): CardPose {
    const center = this.cardGroup.localToWorld(
      new THREE.Vector3(this.cardCenterX(), this.cardTop, 0),
    );
    return { center, length: this.cardLength, width: this.cardWidth };
  }

  setCardHidden(hidden: boolean): void {
    this.cardHidden = hidden;
    this.cardGroup.visible = !hidden;
    this.syncRegistration();
  }

  private cardCenterX(): number {
    return -this.holderWidth / 2 + this.cardWidth / 2;
  }

  private setOpacity(opacity: number): void {
    this.leatherMaterial.opacity = this.paperMaterial.opacity = opacity;
    (this.label as unknown as { fillOpacity: number }).fillOpacity = opacity;
  }

  private playEntrance(): void {
    const { animator, stage } = this;
    const finishEntrance = () => {
      this.leatherMaterial.transparent = this.paperMaterial.transparent = false;
      this.leatherMaterial.needsUpdate = this.paperMaterial.needsUpdate = true;
      this.group.scale.setScalar(1);
    };
    const enableInteraction = () => {
      this.interactive = true;
      this.syncRegistration();
    };

    if (stage.reducedMotion) {
      this.show();
      this.setOpacity(1);
      finishEntrance();
      enableInteraction();
      return;
    }

    animator.to({
      delay: ENTRANCE_DELAY,
      duration: ENTRANCE_DURATION,
      ease: ease.outCubic,
      onUpdate: (t) => {
        this.show();
        this.setOpacity(t);
        this.group.scale.setScalar(THREE.MathUtils.lerp(ENTRANCE_START_SCALE, 1, t));
      },
      onComplete: finishEntrance,
    });
    animator.to({
      delay: SETTLE_DELAY,
      duration: SETTLE_DURATION,
      onUpdate: (t) => {
        this.settleOffset = settleAt(t) * this.holderWidth;
        this.applyCardOffset();
      },
      onComplete: enableInteraction,
    });
  }

  private show(): void {
    this.shown = true;
    this.group.visible = !this.layout?.isSinglePage;
  }

  private applyCardOffset(): void {
    this.cardGroup.position.x = this.settleOffset + this.hover * HOVER_SLIDE_RATIO * this.cardWidth;
  }

  private setHovered(hovered: boolean): void {
    this.cancelHover();
    const from = this.hover;
    const to = hovered ? 1 : 0;
    this.cancelHover = this.animator.to({
      duration: HOVER_DURATION,
      ease: ease.outCubic,
      instantIfReducedMotion: true,
      onUpdate: (t) => {
        this.hover = THREE.MathUtils.lerp(from, to, t);
        this.applyCardOffset();
      },
    });
  }

  private syncRegistration(): void {
    const shouldRegister = this.interactive && !this.cardHidden && !this.layout?.isSinglePage;
    if (shouldRegister && !this.unregister) {
      this.unregister = this.pointer.register(this.cardGroup, {
        cursor: "pointer",
        onHoverChange: (hovered) => this.setHovered(hovered),
        onClick: () => this.onOpen(),
      });
    } else if (!shouldRegister && this.unregister) {
      this.unregister();
      this.unregister = null;
      this.setHovered(false);
    }
  }

  private rebuild(): void {
    const layout = this.layout;
    if (!layout) return;

    this.group.visible = this.shown && !layout.isSinglePage;
    this.syncRegistration();

    // the desk is tilted, so the viewport's left edge lies inside the frame rect; place by screen fractions instead
    const bottomLeft = this.deskPoint(0, HOLDER_BOTTOM_RATIO);
    const topLeft = this.deskPoint(0, HOLDER_BOTTOM_RATIO + HOLDER_HEIGHT_RATIO);
    const bottomRight = this.deskPoint(HOLDER_WIDTH_RATIO, HOLDER_BOTTOM_RATIO);
    const deskLeft = Math.max(bottomLeft.x, topLeft.x);
    const width = (this.holderWidth = bottomRight.x - bottomLeft.x);
    const depth = bottomLeft.z - topLeft.z;
    this.group.position.set(deskLeft + width / 2, 0, (bottomLeft.z + topLeft.z) / 2);

    const cardThickness = width * CARD_THICKNESS_RATIO;
    const leatherThickness = width * LEATHER_THICKNESS_RATIO;
    const left = -width / 2;

    this.cardWidth = width * CARD_WIDTH_RATIO;
    this.cardLength = depth * (1 - 2 * CARD_INSET_RATIO);
    this.cardTop = cardThickness;
    const cardShape = rectShape(left, -this.cardLength / 2, this.cardWidth, this.cardLength);
    this.swap(
      "card",
      extrude(cardShape, cardThickness),
      this.paperMaterial,
      this.textures.paper,
      { x: left, y: -this.cardLength / 2, width: this.cardWidth, height: this.cardLength },
      this.cardGroup,
    );

    const leatherWidth = width * LEATHER_WIDTH_RATIO;
    const leatherShape = pocketShape(
      left,
      depth,
      leatherWidth,
      width * LEATHER_CORNER_RATIO,
      width * NOTCH_RADIUS_X_RATIO,
      width * NOTCH_RADIUS_Y_RATIO,
    );
    this.swap(
      "leather",
      extrude(leatherShape, leatherThickness),
      this.leatherMaterial,
      this.textures.leather,
      { x: left, y: -depth / 2, width: leatherWidth, height: depth },
      this.group,
    );
    this.leather!.position.y = cardThickness + width * LAYER_GAP_RATIO;

    const fontSize = width * LABEL_SIZE_RATIO;
    this.label.fontSize = fontSize;
    this.label.position.set(
      left + this.cardWidth * (1 - LABEL_RIGHT_PADDING_RATIO) - (fontSize * LABEL_LINE_HEIGHT) / 2,
      cardThickness + width * LABEL_LIFT_RATIO,
      0,
    );
    this.label.sync();
    this.applyCardOffset();
  }

  // desk point under a screen position given as fractions from the left and bottom of the viewport
  private deskPoint(fromLeft: number, fromBottom: number): THREE.Vector3 {
    const { camera } = this.stage;
    camera.updateMatrixWorld();
    const raycaster = new THREE.Raycaster();
    raycaster.setFromCamera(new THREE.Vector2(fromLeft * 2 - 1, fromBottom * 2 - 1), camera);
    return raycaster.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0)), new THREE.Vector3())!;
  }

  private swap(
    key: "leather" | "card",
    geometry: THREE.BufferGeometry,
    material: THREE.Material,
    texture: THREE.Texture | undefined,
    bounds: Bounds,
    parent: THREE.Object3D,
  ): void {
    const image = texture?.image as { width: number; height: number } | undefined;
    if (image) coverUv(geometry, bounds, image.width / image.height);

    const current = this[key];
    if (current) {
      current.geometry.dispose();
      current.geometry = geometry;
      return;
    }
    const mesh = new THREE.Mesh(geometry, material);
    mesh.rotation.x = -Math.PI / 2;
    mesh.castShadow = mesh.receiveShadow = true;
    parent.add(mesh);
    this[key] = mesh;
  }
}

type Bounds = { x: number; y: number; width: number; height: number };

function settleAt(progress: number): number {
  for (let i = 1; i < SETTLE_KEYFRAMES.length; i++) {
    const [t0, v0] = SETTLE_KEYFRAMES[i - 1];
    const [t1, v1] = SETTLE_KEYFRAMES[i];
    if (progress <= t1) return THREE.MathUtils.lerp(v0, v1, ease.inOutCubic((progress - t0) / (t1 - t0)));
  }
  return 0;
}

function rectShape(x: number, y: number, width: number, height: number): THREE.Shape {
  return new THREE.Shape().moveTo(x, y).lineTo(x + width, y).lineTo(x + width, y + height).lineTo(x, y + height).closePath();
}

// pocket with rounded right corners and an elliptical notch cut into the right edge at mid-height
function pocketShape(left: number, depth: number, width: number, corner: number, notchX: number, notchY: number): THREE.Shape {
  const right = left + width;
  const top = depth / 2;
  const bottom = -depth / 2;
  return new THREE.Shape()
    .moveTo(left, bottom)
    .lineTo(right - corner, bottom)
    .absarc(right - corner, bottom + corner, corner, -Math.PI / 2, 0, false)
    .lineTo(right, -notchY)
    .absellipse(right, 0, notchX, notchY, -Math.PI / 2, (-3 * Math.PI) / 2, true, 0)
    .lineTo(right, top - corner)
    .absarc(right - corner, top - corner, corner, 0, Math.PI / 2, false)
    .lineTo(left, top)
    .closePath();
}

function extrude(shape: THREE.Shape, depth: number): THREE.BufferGeometry {
  return new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: false, curveSegments: CURVE_SEGMENTS });
}

// texture cover-fit over the shape's bounds
function coverUv(geometry: THREE.BufferGeometry, bounds: Bounds, imageAspect: number): void {
  const shapeAspect = bounds.width / bounds.height;
  const scaleU = shapeAspect > imageAspect ? 1 : shapeAspect / imageAspect;
  const scaleV = shapeAspect > imageAspect ? imageAspect / shapeAspect : 1;
  const position = geometry.getAttribute("position");
  const uv = geometry.getAttribute("uv");
  for (let i = 0; i < position.count; i++) {
    const u = (position.getX(i) - bounds.x) / bounds.width;
    const v = (position.getY(i) - bounds.y) / bounds.height;
    uv.setXY(i, 0.5 + (u - 0.5) * scaleU, 0.5 + (v - 0.5) * scaleV);
  }
  uv.needsUpdate = true;
}
