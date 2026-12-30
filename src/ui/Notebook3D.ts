import * as THREE from "three";
import type { Stage } from "../core/Stage";
import { Animator, ease } from "../core/Tween";
import { loadFonts } from "../layout/fonts";
import { box, text, withAlpha, type Node, type TextStyle } from "../layout/nodes";
import type { CameraRig, DeskLayout } from "../scene/CameraRig";
import { createSurface, type Page } from "../magazine/PageRenderer";
import { magazine } from "../state/magazine";
import { colors } from "../theme";

const CENTER_X_RATIO = 0.21; // of book rect width, from its left edge
const CENTER_Z_RATIO = 0.47; // of book rect depth, from its back edge
const WIDTH_RATIO = 0.22; // of book rect width
const MAX_DEPTH_RATIO = 0.66; // of book rect depth
const YAW = THREE.MathUtils.degToRad(5);

// all of page width
const PAGE_ASPECT = 1.4;
const CLEARANCE = 0.002;
const BOARD_THICKNESS = 0.018;
const LEAF_THICKNESS = 0.008;
const LEAF_COUNT = 7;
const LEAF_JITTER = 0.004;
const COVER_OVERHANG = 0.032;
const SPINE_WIDTH = 0.055;
const SPINE_OVERLAP = 0.008;
const PAGE_CORNER = 0.05;
const BOUND_CORNER = 0.022;
const SPINE_BEVEL = 0.022;

// page units: 100 = page width
const SURFACE_HEIGHT = 100 * PAGE_ASPECT;
const MARGIN_X = 8;
const MARGIN_TOP = 11;
const ROW = 11;
const ROW_COUNT = 11;
const RULE = 0.3;
const FONT_SIZE = 8.3;
const TITLE_SIZE = 12;
const BASELINE_DROP = 0.33; // of font size, baseline below the middle of its line box
const BASELINE_GAP = 1.2; // above the rule
const GUTTER_WIDTH = 9;
const PEN_WIDTH = 0.65;

const SUPERSAMPLE = 1.5;
const RESOLUTION_TOLERANCE = 0.25;
const PAPER_ROUGHNESS = 0.9;
const COVER_ROUGHNESS = 0.55;
const CURVE_SEGMENTS = 8;

const FADE_IN = 0.5;
const FADE_OUT = 0.2;
const ENTRANCE_DURATION = 0.45;
const ENTRANCE_DELAY = 0.1;
const ENTRANCE_SCALE = 0.995;

const DITHER_SHADOW = `
  float dither = fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453);
  if (dither > uFade) discard;
`;

const INK: TextStyle = { fontSize: FONT_SIZE, lineHeight: ROW / FONT_SIZE, font: "note", color: colors.black };
const TITLE: TextStyle = { ...INK, fontSize: TITLE_SIZE, lineHeight: ROW / TITLE_SIZE };

const LINES: ([string, TextStyle] | null)[] = [
  ["Welcome!", TITLE],
  null,
  ["Check out the magazine", INK],
  ["for projects, experiences,", INK],
  ["and a little more about me.", INK],
  null,
  null,
  ["In a hurry?", INK],
  ["Grab my business card!", INK],
];

type Point = [x: number, y: number];
type Stroke = { from: Point; bend: Point; to: Point };

// x in page units, y in rows below the top margin
const ARROWS: Stroke[] = [
  { from: [62, 5.55], bend: [76, 5.95], to: [90, 5.45] }, // right, to the magazine
  { from: [50, 7.75], bend: [70, 7.7], to: [83, 6.55] }, // up and right, to the card holder
];
const HEAD_LENGTH = 4.5;
const HEAD_SPREAD = THREE.MathUtils.degToRad(32);

function pageTree(): Node {
  const rows = Array.from({ length: ROW_COUNT }, (_, i) => {
    const line = LINES[i];
    const drop = line ? ROW / 2 - BASELINE_GAP - line[1].fontSize * BASELINE_DROP : 0;
    return box(
      { height: ROW, flexDirection: "column", borderBottom: RULE, borderColor: withAlpha(colors.brown, 0.3) },
      ...(line ? [text(line[0], line[1], { position: "relative", top: drop, paddingX: MARGIN_X })] : []),
    );
  });
  return box(
    { width: "100%", height: "100%", flexDirection: "column", paddingTop: MARGIN_TOP, backgroundColor: colors.eggshell },
    ...rows,
  );
}

// drawn as pen strokes because the handwriting font has no matching arrow glyphs
function drawInk(canvas: HTMLCanvasElement): void {
  const ctx = canvas.getContext("2d")!;
  const scale = canvas.width / 100;
  ctx.setTransform(scale, 0, 0, scale, 0, 0);

  const gutter = ctx.createLinearGradient(0, 0, GUTTER_WIDTH, 0);
  gutter.addColorStop(0, withAlpha(colors.brown, 0.3));
  gutter.addColorStop(1, withAlpha(colors.brown, 0));
  ctx.fillStyle = gutter;
  ctx.fillRect(0, 0, GUTTER_WIDTH, SURFACE_HEIGHT);

  ctx.strokeStyle = colors.black;
  ctx.lineWidth = PEN_WIDTH;
  ctx.lineCap = ctx.lineJoin = "round";
  const onPage = ([x, row]: Point): Point => [x, MARGIN_TOP + row * ROW];
  for (const stroke of ARROWS) {
    const [from, bend, to] = [stroke.from, stroke.bend, stroke.to].map(onPage);
    const heading = Math.atan2(to[1] - bend[1], to[0] - bend[0]);
    const barb = (side: number): Point => [
      to[0] - HEAD_LENGTH * Math.cos(heading + side * HEAD_SPREAD),
      to[1] - HEAD_LENGTH * Math.sin(heading + side * HEAD_SPREAD),
    ];
    ctx.beginPath();
    ctx.moveTo(...from);
    ctx.quadraticCurveTo(...bend, ...to);
    ctx.moveTo(...barb(1));
    ctx.lineTo(...to);
    ctx.lineTo(...barb(-1));
    ctx.stroke();
  }
}

// flat on the desk plane; the left corners are the bound side
function outline(left: number, right: number, depth: number, corner: number): THREE.Shape {
  const half = depth / 2;
  const bound = Math.min(BOUND_CORNER, corner);
  return new THREE.Shape()
    .moveTo(left + bound, -half)
    .lineTo(right - corner, -half)
    .quadraticCurveTo(right, -half, right, -half + corner)
    .lineTo(right, half - corner)
    .quadraticCurveTo(right, half, right - corner, half)
    .lineTo(left + bound, half)
    .quadraticCurveTo(left, half, left, half - bound)
    .lineTo(left, -half + bound)
    .quadraticCurveTo(left, -half, left + bound, -half);
}

function slab(shape: THREE.Shape, bottom: number, thickness: number, bevel = 0): THREE.BufferGeometry {
  const geometry = new THREE.ExtrudeGeometry(shape, {
    depth: thickness - 2 * bevel,
    bevelEnabled: bevel > 0,
    bevelThickness: bevel,
    bevelSize: bevel,
    bevelOffset: -bevel,
    bevelSegments: 3,
    curveSegments: CURVE_SEGMENTS,
  });
  return geometry.rotateX(-Math.PI / 2).translate(0, bottom + bevel, 0);
}

function sheet(shape: THREE.Shape, height: number): THREE.BufferGeometry {
  const geometry = new THREE.ShapeGeometry(shape, CURVE_SEGMENTS);
  const position = geometry.getAttribute("position");
  const uv = geometry.getAttribute("uv");
  for (let i = 0; i < position.count; i++) {
    uv.setXY(i, position.getX(i) + 0.5, position.getY(i) / PAGE_ASPECT + 0.5);
  }
  return geometry.rotateX(-Math.PI / 2).translate(0, height, 0);
}

export class Notebook3D {
  private group = new THREE.Group();
  private materials: THREE.MeshStandardMaterial[] = [];
  private paper = this.createMaterial("#ffffff", PAPER_ROUGHNESS);
  private depthMaterial = new THREE.MeshDepthMaterial({ side: THREE.DoubleSide });
  private fade = { value: 1 };
  private surface: Page | null = null;
  private surfacePixelHeight = 0;
  private fontsReady = false;
  private layout: DeskLayout | null = null;
  private point = new THREE.Vector3();
  private width = 0;

  private entrance = 0;
  private visibility: number;
  private visibilityTarget: boolean;
  private stopVisibility: (() => void) | null = null;

  constructor(
    private stage: Stage,
    private rig: CameraRig,
    private animator: Animator,
  ) {
    this.depthMaterial.onBeforeCompile = (shader) => {
      shader.uniforms.uFade = this.fade;
      shader.fragmentShader = "uniform float uFade;\n" + shader.fragmentShader.replace(
        "#include <clipping_planes_fragment>",
        `#include <clipping_planes_fragment>\n${DITHER_SHADOW}`,
      );
    };
    this.build();
    stage.scene.add(this.group);
    this.group.rotation.y = YAW;

    this.visibilityTarget = magazine.state.isCoverNoteVisible;
    this.visibility = this.visibilityTarget ? 1 : 0;
    this.apply();

    magazine.subscribe((state) => {
      if (state.isCoverNoteVisible !== this.visibilityTarget) this.setVisible(state.isCoverNoteVisible);
    });

    loadFonts().then(() => {
      this.fontsReady = true;
      this.refresh();
      this.playEntrance();
    });
    this.rig.onLayout((layout) => {
      this.layout = layout;
      this.refresh();
    });
  }

  private createMaterial(color: string, roughness: number): THREE.MeshStandardMaterial {
    const material = new THREE.MeshStandardMaterial({ color, roughness });
    this.materials.push(material);
    return material;
  }

  private build(): void {
    const cover = this.createMaterial(colors.black, COVER_ROUGHNESS);
    const leaves = [colors.tan, colors.eggshell].map((color) => this.createMaterial(color, PAPER_ROUGHNESS));
    const depth = PAGE_ASPECT;
    const [left, right] = [-0.5, 0.5];
    const stackBottom = CLEARANCE + BOARD_THICKNESS;
    const stackTop = stackBottom + LEAF_COUNT * LEAF_THICKNESS;

    // ordered top down, so fading layers hide the ones beneath instead of ghosting through
    const add = (geometry: THREE.BufferGeometry, material: THREE.Material) => {
      const mesh = new THREE.Mesh(geometry, material);
      mesh.castShadow = mesh.receiveShadow = true;
      mesh.customDepthMaterial = this.depthMaterial;
      mesh.renderOrder = this.group.children.length / 100;
      this.group.add(mesh);
    };

    add(sheet(outline(left, right, depth, PAGE_CORNER), stackTop + CLEARANCE / 2), this.paper);
    const spine = outline(left - SPINE_WIDTH, left + SPINE_OVERLAP, depth + 2 * COVER_OVERHANG, SPINE_BEVEL);
    add(slab(spine, CLEARANCE, stackTop, SPINE_BEVEL), cover);
    for (let i = LEAF_COUNT - 1; i >= 0; i--) {
      const inset = i === LEAF_COUNT - 1 ? 0 : (i % 2) * LEAF_JITTER;
      const leaf = outline(left, right - inset, depth - 2 * inset, PAGE_CORNER);
      add(slab(leaf, stackBottom + i * LEAF_THICKNESS, LEAF_THICKNESS), leaves[i % 2]);
    }
    const board = outline(left - SPINE_WIDTH, right + COVER_OVERHANG, depth + 2 * COVER_OVERHANG, PAGE_CORNER + COVER_OVERHANG);
    add(slab(board, CLEARANCE, BOARD_THICKNESS), cover);
  }

  private playEntrance(): void {
    this.animator.to({
      duration: ENTRANCE_DURATION,
      delay: ENTRANCE_DELAY,
      ease: ease.outCubic,
      instantIfReducedMotion: true,
      onUpdate: (t) => {
        this.entrance = t;
        this.apply();
      },
    });
  }

  private setVisible(visible: boolean): void {
    this.visibilityTarget = visible;
    this.stopVisibility?.();
    const from = this.visibility;
    const to = visible ? 1 : 0;
    this.stopVisibility = this.animator.to({
      duration: visible ? FADE_IN : FADE_OUT,
      ease: ease.outCubic,
      instantIfReducedMotion: true,
      onUpdate: (t) => {
        this.visibility = from + (to - from) * t;
        this.apply();
      },
    });
  }

  private apply(): void {
    const opacity = this.entrance * this.visibility;
    const transparent = opacity < 1;
    for (const material of this.materials) {
      material.opacity = opacity;
      if (material.transparent !== transparent) {
        material.transparent = transparent;
        material.needsUpdate = true;
      }
    }
    this.fade.value = opacity;
    this.group.scale.setScalar(this.width * (ENTRANCE_SCALE + (1 - ENTRANCE_SCALE) * this.entrance));
    this.group.visible = !this.layout?.isSinglePage && opacity > 0;
  }

  private refresh(): void {
    if (!this.layout) return;
    const { book } = this.layout;
    this.width = Math.min(book.width * WIDTH_RATIO, (book.depth * MAX_DEPTH_RATIO) / PAGE_ASPECT);
    this.group.position.set(
      book.center.x + book.width * (CENTER_X_RATIO - 0.5),
      0,
      book.center.z + book.depth * (CENTER_Z_RATIO - 0.5),
    );
    this.ensureSurface(this.pixelHeight());
    this.apply();
    this.stage.invalidate();
  }

  private pixelHeight(): number {
    const { camera, renderer } = this.stage;
    const { x, y, z } = this.group.position;
    const half = (this.width * PAGE_ASPECT) / 2;
    camera.updateMatrixWorld();
    const project = (at: number) => this.point.set(x, y, at).project(camera).y;
    const ndcSpan = Math.abs(project(z + half) - project(z - half));
    return (ndcSpan / 2) * renderer.domElement.clientHeight * renderer.getPixelRatio() * SUPERSAMPLE;
  }

  private ensureSurface(pixelHeight: number): void {
    if (!this.fontsReady || !pixelHeight) return;
    if (this.surface && Math.abs(pixelHeight / this.surfacePixelHeight - 1) <= RESOLUTION_TOLERANCE) return;

    this.surface?.dispose();
    this.surface = createSurface(pageTree(), SURFACE_HEIGHT, pixelHeight);
    drawInk(this.surface.texture.image as HTMLCanvasElement);
    this.surfacePixelHeight = pixelHeight;
    this.paper.map = this.surface.texture;
    this.paper.needsUpdate = true;
  }
}
