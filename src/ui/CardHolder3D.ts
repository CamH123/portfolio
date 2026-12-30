import * as THREE from "three";
import { toCreasedNormals } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { loadWood } from "../core/assets";
import type { Pointer } from "../core/Pointer";
import type { Stage } from "../core/Stage";
import { ease, type Animator } from "../core/Tween";
import { loadFonts } from "../layout/fonts";
import { box } from "../layout/nodes";
import { createSurface } from "../magazine/PageRenderer";
import type { CameraRig, DeskLayout } from "../scene/CameraRig";
import { colors } from "../theme";
import { buildBusinessCard, CARD_HEIGHT, CARD_WIDTH } from "./businessCardContent";

// wedge profile shared in look with the nameplate, as fractions of the header rect depth
const CLEARANCE = 0.04;
const BEVEL = 0.022;
const CORNER = 0.05;
const LEDGE_CORNER = 0.012;
const GRAIN_TILE = 2.6;
// as fractions of the sloped face's run
const SLOPE = THREE.MathUtils.degToRad(40);
const FRONT_LIP = 0.1;
const TOP_FLAT = 0.1;
const BACK_LEAN = 0.05;

const WALNUT_TINT = 0x7d6256;
const CREASE_ANGLE = THREE.MathUtils.degToRad(40);

const CARD_FACE_FILL = 0.91; // of the sloped face length
const WOOD_REVEAL = 0.035; // of card width, each side
const SCREEN_MARGIN = 0.015; // of the visible half width
// all of card width
const CARD_THICKNESS = 0.006;
const CARD_GAP = 0.0012;
const LEDGE_DEPTH = 1.1; // of card stack thickness
// [x (of card width), raise (of card height), yaw in degrees], bottom card first
const CARD_JITTER = [
  [0.012, 0.045, 0.5],
  [-0.016, 0.034, -0.9],
  [0.018, 0.027, 0.8],
  [-0.008, 0.019, -0.4],
  [0.014, 0.012, 1.1],
  [-0.012, 0.005, -0.7],
  [0, 0, 0.35],
];
const HOVER_LIFT_RATIO = 0.07; // of card height
// of card height; mostly forward, as the screen edge leaves little room above the holder
const SLIDE_UP = 0.14;
const SLIDE_OUT = 0.35;
const TEXTURE_HEIGHT_RATIO = 0.4; // of canvas height

const PAPER_ROUGHNESS = 0.9;
const EDGE_GLOW = 0.22;
const HOVER_DURATION = 0.2;

export type CardPose = {
  position: THREE.Vector3;
  quaternion: THREE.Quaternion;
  width: number;
  height: number;
  slide: THREE.Vector3; // up the slope and out of the ledge
};

// lit like the rest of the desk at flat = 0, the untouched artwork at flat = 1
export function createCardMaterial() {
  const material = new THREE.MeshStandardMaterial({ roughness: PAPER_ROUGHNESS });
  const flat = { value: 0 };
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uFlat = flat;
    shader.fragmentShader =
      "uniform float uFlat;\n" +
      shader.fragmentShader.replace(
        "#include <dithering_fragment>",
        `#include <dithering_fragment>
        #ifdef USE_MAP
          gl_FragColor.rgb = mix(gl_FragColor.rgb, linearToOutputTexel(texture2D(map, vMapUv)).rgb, uFlat);
        #endif`,
      );
  };
  return { material, flat };
}

export class CardHolder3D {
  private group = new THREE.Group();
  private face = new THREE.Group();
  private woodMaterial = new THREE.MeshStandardMaterial({ color: colors.brown });
  private wedge = new THREE.Mesh(new THREE.BufferGeometry(), this.woodMaterial);
  private cards: THREE.Mesh[];
  private faceMaterial = createCardMaterial().material;
  // emissive keeps the edges facing away from the sun reading as paper rather than black lines
  private edgeMaterial = new THREE.MeshStandardMaterial({
    color: colors.tan,
    emissive: colors.tan,
    emissiveIntensity: EDGE_GLOW,
    roughness: PAPER_ROUGHNESS,
  });
  private layout: DeskLayout | null = null;
  private cardWidth = 0;
  private restY = 0;
  private hover = 0;
  private cancelHover = () => {};
  private cardHidden = false;
  private unregister: (() => void) | null = null;

  constructor(
    private stage: Stage,
    private pointer: Pointer,
    rig: CameraRig,
    private animator: Animator,
    private onOpen: () => void,
  ) {
    const edge = this.edgeMaterial;
    this.cards = CARD_JITTER.map(() => new THREE.Mesh(new THREE.BufferGeometry(), [edge, edge, edge, edge, this.faceMaterial, edge]));
    for (const mesh of [this.wedge, ...this.cards]) mesh.castShadow = mesh.receiveShadow = true;
    this.face.add(...this.cards);
    this.face.rotation.x = SLOPE - Math.PI / 2;
    this.group.add(this.wedge, this.face);
    stage.scene.add(this.group);
    this.faceMaterial.color.set(colors.eggshell);

    rig.onLayout((layout) => {
      this.layout = layout;
      this.rebuild();
    });

    loadWood("walnut").then((maps) => {
      Object.assign(this.woodMaterial, maps);
      this.woodMaterial.color.set(WALNUT_TINT);
      this.woodMaterial.needsUpdate = true;
      stage.invalidate();
    });

    loadFonts().then(() => this.printCards());
  }

  cardPose(): CardPose {
    const card = this.cards[this.cards.length - 1];
    card.updateWorldMatrix(true, false);
    const { width, height, depth } = (card.geometry as THREE.BoxGeometry).parameters;
    const quaternion = card.getWorldQuaternion(new THREE.Quaternion());
    return {
      position: card.localToWorld(new THREE.Vector3(0, 0, depth / 2)),
      quaternion,
      width,
      height,
      slide: new THREE.Vector3(0, SLIDE_UP, SLIDE_OUT).multiplyScalar(height).applyQuaternion(this.face.getWorldQuaternion(new THREE.Quaternion())),
    };
  }

  // the hover lift is held while hidden, so the returning card lands where it left and then settles
  setCardHidden(hidden: boolean): void {
    this.cardHidden = hidden;
    this.cards[this.cards.length - 1].visible = !hidden;
    if (hidden) this.cancelHover();
    this.syncRegistration();
    if (!hidden) this.setHovered(false);
    this.stage.invalidate();
  }

  private printCards(): void {
    const paper = box({ width: "100%", height: "100%", backgroundColor: colors.eggshell }, buildBusinessCard());
    const pixelHeight = this.stage.renderer.domElement.height * TEXTURE_HEIGHT_RATIO;
    this.faceMaterial.map = createSurface(paper, CARD_HEIGHT, pixelHeight).texture;
    this.faceMaterial.color.set("white");
    this.faceMaterial.needsUpdate = true;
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
        this.placeTopCard();
      },
    });
  }

  private syncRegistration(): void {
    const shouldRegister = !this.cardHidden && !this.layout?.isSinglePage;
    if (shouldRegister && !this.unregister) {
      this.unregister = this.pointer.register(this.group, {
        cursor: "pointer",
        onHoverChange: (hovered) => !this.cardHidden && this.setHovered(hovered),
        onClick: () => this.onOpen(),
      });
    } else if (!shouldRegister && this.unregister) {
      this.unregister();
      this.unregister = null;
    }
  }

  private rebuild(): void {
    const layout = this.layout;
    if (!layout) return;

    this.group.visible = !layout.isSinglePage;
    this.syncRegistration();
    if (!layout.isSinglePage) this.build(layout);
    this.stage.invalidate();
  }

  private build({ cardHolder }: DeskLayout): void {
    const { camera } = this.stage;
    const unit = cardHolder.depth;
    const frontZ = cardHolder.center.z + unit * (0.5 - CLEARANCE);

    // same sizing as the nameplate, so the two share their height and front edge
    const viewSlope = (camera.position.z - (cardHolder.center.z - unit / 2)) / camera.position.y;
    const rise = FRONT_LIP + Math.tan(SLOPE);
    const run = (unit * (1 - 2 * CLEARANCE)) / (1 + TOP_FLAT + BACK_LEAN + rise * viewSlope);
    const lip = FRONT_LIP * run;
    const top = rise * run;

    const stackRatio = CARD_JITTER.length * (CARD_THICKNESS + CARD_GAP);
    const aspect = CARD_WIDTH / CARD_HEIGHT;
    const faceFor = (ledge: number) => run / Math.cos(SLOPE) + ledge / Math.tan(SLOPE);
    const widthByHeight = faceFor(0) * CARD_FACE_FILL * aspect;

    // the slot, trimmed to what the camera can see at the holder's nearest point
    camera.updateMatrixWorld();
    const forward = camera.getWorldDirection(new THREE.Vector3());
    const viewDepth = (y: number, z: number) => new THREE.Vector3(0, y, z).sub(camera.position).dot(forward);
    const nearest = Math.min(viewDepth(lip, frontZ), viewDepth(top, frontZ - run));
    const visible = nearest * Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2) * camera.aspect * (1 - SCREEN_MARGIN);
    const left = cardHolder.center.x - cardHolder.width / 2;
    const right = Math.min(cardHolder.center.x + cardHolder.width / 2, visible);

    const width = Math.min((right - left) / (1 + 2 * WOOD_REVEAL), widthByHeight);
    const ledge = LEDGE_DEPTH * stackRatio * width;
    this.cardWidth = width;

    this.wedge.geometry.dispose();
    this.wedge.geometry = wedge(run, ledge, width * (1 + 2 * WOOD_REVEAL), unit);
    this.group.position.set((left + right) / 2, 0, frontZ);
    this.face.position.set(0, lip - ledge * Math.cos(SLOPE), -ledge * Math.sin(SLOPE));
    this.buildCards(LEDGE_CORNER * unit);
  }

  private buildCards(seat: number): void {
    const width = this.cardWidth;
    const height = (width * CARD_HEIGHT) / CARD_WIDTH;
    const thickness = CARD_THICKNESS * width;
    this.cards[0].geometry.dispose();
    const geometry = new THREE.BoxGeometry(width, height, thickness);
    this.cards.forEach((card, i) => {
      const [x, raise, yaw] = CARD_JITTER[i];
      const angle = THREE.MathUtils.degToRad(yaw);
      // a turned card rests on its lower corner
      const dip = (width / 2) * Math.abs(Math.sin(angle));
      card.geometry = geometry;
      card.rotation.z = angle;
      card.position.set(x * width, seat + height / 2 + dip + raise * height, thickness / 2 + i * (thickness + CARD_GAP * width));
    });
    this.restY = this.cards[this.cards.length - 1].position.y;
    this.placeTopCard();
  }

  private placeTopCard(): void {
    const height = (this.cardWidth * CARD_HEIGHT) / CARD_WIDTH;
    this.cards[this.cards.length - 1].position.y = this.restY + this.hover * HOVER_LIFT_RATIO * height;
  }
}

// a triangular block with a groove-like ledge along its front to seat the cards
function wedge(run: number, ledge: number, width: number, unit: number): THREE.BufferGeometry {
  const lip = FRONT_LIP * run;
  const top = lip + run * Math.tan(SLOPE);
  const faceEnd = run + ledge / Math.sin(SLOPE);
  const topEnd = Math.max(run * (1 + TOP_FLAT), faceEnd + LEDGE_CORNER * unit);
  // profile x runs from the front edge backwards
  const profile: [number, number, number][] = [
    [0, 0, CORNER],
    [0, lip, LEDGE_CORNER],
    [ledge * Math.sin(SLOPE), lip - ledge * Math.cos(SLOPE), LEDGE_CORNER],
    [faceEnd, top, CORNER],
    [topEnd, top, CORNER],
    [topEnd + run * BACK_LEAN, 0, CORNER],
  ];
  const corners = profile.map(([x, y]) => new THREE.Vector2(x, y));
  const shape = new THREE.Shape();
  corners.forEach((corner, i) => {
    const toward = (other: THREE.Vector2) => {
      const reach = Math.min(profile[i][2] * unit, corner.distanceTo(other) / 2);
      return corner.clone().add(other.clone().sub(corner).setLength(reach));
    };
    const from = toward(corners[(i + corners.length - 1) % corners.length]);
    const to = toward(corners[(i + 1) % corners.length]);
    if (i === 0) shape.moveTo(from.x, from.y);
    else shape.lineTo(from.x, from.y);
    shape.quadraticCurveTo(corner.x, corner.y, to.x, to.y);
  });
  shape.closePath();

  const bevel = BEVEL * unit;
  const raw = new THREE.ExtrudeGeometry(shape, {
    depth: width - 2 * bevel,
    bevelThickness: bevel,
    bevelSize: bevel,
    bevelOffset: -bevel,
    bevelSegments: 4,
    curveSegments: 8,
  });
  raw.translate(0, 0, bevel - width / 2);
  const geometry = toCreasedNormals(raw, CREASE_ANGLE);
  if (geometry !== raw) raw.dispose();
  geometry.rotateY(Math.PI / 2);
  mapGrain(geometry, GRAIN_TILE * unit);
  return geometry;
}

// box-projects UVs per triangle so the grain runs along the block's width
function mapGrain(geometry: THREE.BufferGeometry, tile: number): void {
  const position = geometry.getAttribute("position") as THREE.BufferAttribute;
  const uv = new Float32Array(position.count * 2);
  const triangle = new THREE.Triangle();
  const normal = new THREE.Vector3();
  for (let i = 0; i < position.count; i += 3) {
    triangle.setFromAttributeAndIndices(position, i, i + 1, i + 2);
    triangle.getNormal(normal);
    const [ax, ay, az] = [Math.abs(normal.x), Math.abs(normal.y), Math.abs(normal.z)];
    [triangle.a, triangle.b, triangle.c].forEach((p, k) => {
      const u = ax > ay && ax > az ? p.z : p.x;
      const v = ax > ay && ax > az ? p.y : ay > az ? p.z : p.y;
      uv.set([u / tile, v / tile], (i + k) * 2);
    });
  }
  geometry.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
}
