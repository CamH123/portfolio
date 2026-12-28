import * as THREE from "three";
import type { Stage } from "../core/Stage";
import { Animator, ease } from "../core/Tween";
import { loadFonts } from "../layout/fonts";
import { box, text, type Node, type TextStyle } from "../layout/nodes";
import type { CameraRig, DeskLayout } from "../scene/CameraRig";
import { createSurface, type Page } from "../magazine/PageRenderer";
import { magazine } from "../state/magazine";
import { colors } from "../theme";

const LEFT_RATIO = 0.08; // of book rect width
const TOP_RATIO = 0.1; // of book rect depth
const WIDTH_RATIO = 0.2; // of book rect width
const CLEARANCE_RATIO = 0.002; // of note width; lifts the paper off the desk to avoid z-fighting
const PADDING = 7.5; // p-[1.5cqw] on the book-sized container, in note units (1.5% of book width / 20%)
const ROUGHNESS = 0.9;
const RESOLUTION_TOLERANCE = 0.25;
const SURFACE_HEIGHT = 100;

const FADE_IN = 0.5;
const FADE_OUT = 0.2;
const ENTRANCE_DURATION = 0.45;
const ENTRANCE_DELAY = 0.1;
const ENTRANCE_SCALE = 0.995;

const FONT_SIZE = 5.5;
const NOTE_TEXT: TextStyle = { fontSize: FONT_SIZE, lineHeight: 1.1, font: "note", color: colors.black };

const DITHER_SHADOW = `
  float dither = fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453);
  if (dither > uFade) discard;
`;

function noteTree(): Node {
  return box(
    {
      width: "100%",
      height: "100%",
      flexDirection: "column",
      justifyContent: "space-between",
      padding: PADDING,
      backgroundColor: colors.amber,
      overflow: "hidden",
    },
    box(
      { flexDirection: "column", gap: FONT_SIZE },
      text("Welcome!", NOTE_TEXT),
      text("Check out the magazine\nfor projects, experiences,  →\nand a little more about me.", NOTE_TEXT),
    ),
    text("In a hurry?\nGrab my business card!\n←", NOTE_TEXT),
  );
}

export class StickyNote3D {
  private group = new THREE.Group();
  private mesh: THREE.Mesh;
  private material = new THREE.MeshStandardMaterial({
    transparent: true,
    roughness: ROUGHNESS,
    shadowSide: THREE.DoubleSide,
  });
  private depthMaterial = new THREE.MeshDepthMaterial();
  private fade = { value: 1 };
  private surface: Page | null = null;
  private surfacePixelHeight = 0;
  private fontsReady = false;
  private layout: DeskLayout | null = null;
  private point = new THREE.Vector3();

  private entrance = 0;
  private visibility: number;
  private visibilityTarget: boolean;
  private stopVisibility: (() => void) | null = null;

  constructor(
    private stage: Stage,
    private rig: CameraRig,
    private animator: Animator,
  ) {
    this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), this.material);
    this.mesh.rotation.x = -Math.PI / 2;
    this.mesh.castShadow = true;
    this.mesh.receiveShadow = true;
    this.mesh.customDepthMaterial = this.depthMaterial;
    this.group.add(this.mesh);
    stage.scene.add(this.group);

    this.depthMaterial.onBeforeCompile = (shader) => {
      shader.uniforms.uFade = this.fade;
      shader.fragmentShader = "uniform float uFade;\n" + shader.fragmentShader.replace(
        "#include <clipping_planes_fragment>",
        `#include <clipping_planes_fragment>\n${DITHER_SHADOW}`,
      );
    };

    this.visibilityTarget = magazine.state.isCoverNoteVisible;
    this.visibility = this.visibilityTarget ? 1 : 0;
    this.apply();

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

    magazine.subscribe((state) => {
      if (state.isCoverNoteVisible !== this.visibilityTarget) this.setVisible(state.isCoverNoteVisible);
    });

    loadFonts().then(() => {
      this.fontsReady = true;
      this.refresh();
    });
    this.rig.onLayout((layout) => {
      this.layout = layout;
      this.refresh();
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
    this.material.opacity = opacity;
    this.fade.value = opacity;
    this.group.scale.setScalar(ENTRANCE_SCALE + (1 - ENTRANCE_SCALE) * this.entrance);
    this.group.visible = !this.layout?.isSinglePage && opacity > 0;
  }

  private refresh(): void {
    if (!this.layout) return;
    const { book } = this.layout;
    const side = book.width * WIDTH_RATIO;
    const left = book.center.x - book.width / 2 + book.width * LEFT_RATIO;
    const top = book.center.z - book.depth / 2 + book.depth * TOP_RATIO;
    const center = new THREE.Vector3(left + side / 2, side * CLEARANCE_RATIO, top + side / 2);

    this.group.position.copy(center);
    this.mesh.scale.set(side, side, 1);
    this.ensureSurface(this.pixelSize(center, side));
    this.apply();
  }

  private pixelSize(center: THREE.Vector3, side: number): number {
    const { camera, renderer } = this.stage;
    camera.updateMatrixWorld();
    const project = (z: number) => this.point.set(center.x, center.y, z).project(camera).y;
    const ndcSpan = Math.abs(project(center.z + side / 2) - project(center.z - side / 2));
    return (ndcSpan / 2) * renderer.domElement.clientHeight * window.devicePixelRatio;
  }

  private ensureSurface(pixelHeight: number): void {
    if (!this.fontsReady || !pixelHeight) return;
    if (this.surface && Math.abs(pixelHeight / this.surfacePixelHeight - 1) <= RESOLUTION_TOLERANCE) return;

    this.surface?.dispose();
    this.surface = createSurface(noteTree(), SURFACE_HEIGHT, pixelHeight);
    this.surfacePixelHeight = pixelHeight;
    this.material.map = this.surface.texture;
    this.material.needsUpdate = true;
  }
}
