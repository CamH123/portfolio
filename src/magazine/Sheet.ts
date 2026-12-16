import * as THREE from "three";
import { colors } from "../theme";

const WIDTH_SEGMENTS = 256;
const BLOCK_THICKNESS_RATIO = 0.025; // whole text block, of page height
const COVER_WEIGHT = 2; // cover sheets are this many times thicker than inner sheets
const COVER_STIFFNESS = 0.4; // fraction of the turning curl a cover keeps
const GUTTER_RISE_RATIO = 0.05; // of page width, the steep climb out of the gutter
const GUTTER_CREST_RATIO = 0.025; // of page height, how far the page arches above its flat stack height
const GUTTER_SETTLE_RATIO = 0.2; // of page width, the gentle descent from the crest to flat
const BINDING_LENGTH_RATIO = 0.08; // of page width, the glued section that keeps its gutter bend while turning
const HINGE_SPREAD = 0.1; // fraction of a sheet's stack offset kept at the hinge so converged sheets never share a surface
const DOME_FADE = 0.4; // turn progress over which a lifting page sheds the rest of the dome as it clears the stack
const MID_BOW = 0.8; // radians the free edge lags the hinge at mid-turn, so the page is never a flat slab seen edge-on
const MAX_CURL = 1.6; // radians of total bend along the page while turning
const EDGE_TEXTURE_SIZE = { width: 8, height: 32 };
const EDGE_LINE_RATIO = 0.18; // of sheet thickness, at each face of the edge

const FRONT = 2;
const BACK = 3;

export function sheetThicknesses(total: number, pageHeight: number): number[] {
  const weights = Array.from({ length: total }, (_, i) => (i === 0 || i === total - 1 ? COVER_WEIGHT : 1));
  const unit = (pageHeight * BLOCK_THICKNESS_RATIO) / weights.reduce((a, b) => a + b, 0);
  return weights.map((w) => w * unit);
}

let edgeMaterial: THREE.MeshStandardMaterial | null = null;
function getEdgeMaterial(): THREE.MeshStandardMaterial {
  if (edgeMaterial) return edgeMaterial;
  const { width, height } = EDGE_TEXTURE_SIZE;
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = colors.eggshell;
  ctx.fillRect(0, 0, width, height);
  ctx.fillStyle = colors.tan;
  const line = Math.max(1, Math.round(height * EDGE_LINE_RATIO));
  ctx.fillRect(0, 0, width, line);
  ctx.fillRect(0, height - line, width, line);
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  edgeMaterial = new THREE.MeshStandardMaterial({ map, roughness: 1 });
  return edgeMaterial;
}

export class Sheet extends THREE.Group {
  private mesh!: THREE.SkinnedMesh;
  private bones: THREE.Bone[] = [];
  private progress = 0;
  private floor = 0;
  private open = 0;
  private thickness = 0;
  private stackRight = 0;
  private stackLeft = 0;
  private segment = 0;
  private pageWidth = 0;
  private pageHeight = 0;
  private restRight = new Float32Array(WIDTH_SEGMENTS);
  private restLeft = new Float32Array(WIDTH_SEGMENTS);
  private bindRight = new Float32Array(WIDTH_SEGMENTS);
  private bindLeft = new Float32Array(WIDTH_SEGMENTS);
  private readonly materials: THREE.MeshStandardMaterial[];
  private readonly isCover: boolean;

  constructor(private index: number, private total: number, width: number, height: number) {
    super();
    const paper = () => new THREE.MeshStandardMaterial({ color: colors.white, roughness: 0.9 });
    const edge = getEdgeMaterial();
    this.materials = [edge, edge, paper(), paper(), edge, edge];
    this.isCover = index === 0 || index === total - 1;
    this.build(width, height);
  }

  get turn(): number {
    return this.progress;
  }

  resize(width: number, height: number): void {
    this.build(width, height);
  }

  setFaceTexture(side: "front" | "back", texture: THREE.Texture | null): void {
    const material = this.materials[side === "front" ? FRONT : BACK];
    material.map = texture;
    material.needsUpdate = true;
  }

  get faceMaterial(): { front: THREE.Material; back: THREE.Material } {
    return { front: this.materials[FRONT], back: this.materials[BACK] };
  }

  // floor is the shared hinge height every sheet's binding end converges to (glued spine), open is how open the book is
  setGutter(floor: number, open: number): void {
    this.floor = floor;
    this.open = open;
    this.updateRest();
    this.setProgress(this.progress);
  }

  setProgress(t: number): void {
    this.progress = t;
    this.rotation.z = Math.PI * t;

    // edge leads while lifting and lags while settling; (1 - t) flattens the landing
    const stiffness = this.isCover ? COVER_STIFFNESS : 1;
    const bend = stiffness * (MAX_CURL * Math.sin(2 * Math.PI * t) * (1 - t) - MID_BOW * Math.sin(Math.PI * t) ** 2);
    // weights grow toward the free edge and sum to 1, so the tip carries most of the bend
    const weightSum = (WIDTH_SEGMENTS * (WIDTH_SEGMENTS + 1)) / 2;
    let previousRest = 0;
    // once lifted, only the glued binding section stays bent; the dome returns as the page lands
    const { smoothstep } = THREE.MathUtils;
    const domeRight = 1 - smoothstep(t, 0, DOME_FADE);
    const domeLeft = smoothstep(t, 1 - DOME_FADE, 1);
    for (let i = 0; i < WIDTH_SEGMENTS; i++) {
      // resting curve is mirrored on the left because the turned sheet is upside down
      const right = this.bindRight[i] + domeRight * (this.restRight[i] - this.bindRight[i]);
      const left = this.bindLeft[i] + domeLeft * (this.restLeft[i] - this.bindLeft[i]);
      const rest = (1 - t) * right - t * left;
      this.bones[i].rotation.z = rest - previousRest + (bend * (i + 1)) / weightSum;
      previousRest = rest;
    }

    this.position.y = THREE.MathUtils.lerp(this.hinge(this.stackRight), this.hinge(this.stackLeft), t);
  }

  private hinge(stack: number): number {
    return THREE.MathUtils.lerp(stack, this.floor + HINGE_SPREAD * (stack - this.floor), this.open);
  }

  // Same profile (mirrored) on both sides: steep quarter-sine rise from the sunken gutter to a crest,
  // smoothstep settle down to the flat stack height.
  // x is tracked along the chain so the profile is measured horizontally.
  private updateRest(): void {
    const rise = this.pageWidth * GUTTER_RISE_RATIO;
    const crest = this.pageHeight * GUTTER_CREST_RATIO * this.open;
    const settle = this.pageWidth * GUTTER_SETTLE_RATIO;
    const bindLength = this.pageWidth * BINDING_LENGTH_RATIO;
    const fill = (target: Float32Array, binding: Float32Array, stack: number) => {
      const drop = stack - this.hinge(stack);
      let x = 0;
      for (let i = 0; i < WIDTH_SEGMENTS; i++) {
        let slope = 0;
        if (x < rise) {
          const u = x / rise;
          slope += ((drop + crest) * (Math.PI / 2) * Math.cos((u * Math.PI) / 2)) / rise;
        } else if (x < rise + settle) {
          const u = (x - rise) / settle;
          slope -= (crest * 6 * u * (1 - u)) / settle;
        }
        const angle = Math.atan(slope);
        target[i] = angle;
        binding[i] = angle * (1 - THREE.MathUtils.smoothstep(x, 0, bindLength));
        x += this.segment * Math.cos(angle);
      }
    };
    fill(this.restRight, this.bindRight, this.stackRight);
    fill(this.restLeft, this.bindLeft, this.stackLeft);
  }

  private build(width: number, height: number): void {
    if (this.mesh) {
      this.remove(this.mesh);
      this.mesh.geometry.dispose();
      this.mesh.skeleton.dispose();
    }

    const thicknesses = sheetThicknesses(this.total, height);
    this.thickness = thicknesses[this.index];
    const below = (from: number, to: number) => thicknesses.slice(from, to).reduce((a, b) => a + b, 0);
    this.stackRight = below(this.index + 1, this.total) + this.thickness / 2;
    this.stackLeft = below(0, this.index) + this.thickness / 2;

    this.segment = width / WIDTH_SEGMENTS;
    this.pageWidth = width;
    this.pageHeight = height;
    this.updateRest();

    const geometry = new THREE.BoxGeometry(width, this.thickness, height, WIDTH_SEGMENTS, 1, 1);
    geometry.translate(width / 2, 0, 0);
    this.orientBackFaceUVs(geometry);

    const position = geometry.getAttribute("position");
    const skinIndex: number[] = [];
    const skinWeight: number[] = [];
    for (let v = 0; v < position.count; v++) {
      skinIndex.push(Math.round(position.getX(v) / this.segment), 0, 0, 0);
      skinWeight.push(1, 0, 0, 0);
    }
    geometry.setAttribute("skinIndex", new THREE.Uint16BufferAttribute(skinIndex, 4));
    geometry.setAttribute("skinWeight", new THREE.Float32BufferAttribute(skinWeight, 4));

    this.bones = Array.from({ length: WIDTH_SEGMENTS + 1 }, (_, i) => {
      const bone = new THREE.Bone();
      bone.position.x = i === 0 ? 0 : this.segment;
      return bone;
    });
    this.bones.forEach((bone, i) => i > 0 && this.bones[i - 1].add(bone));

    this.mesh = new THREE.SkinnedMesh(geometry, this.materials);
    this.mesh.add(this.bones[0]);
    this.mesh.castShadow = true;
    this.mesh.receiveShadow = true;
    this.mesh.frustumCulled = false;
    this.add(this.mesh);
    this.updateMatrixWorld(true);
    this.mesh.bind(new THREE.Skeleton(this.bones));

    this.setProgress(this.progress);
  }

  // -Y face is seen from above after the turn, so its UVs are rotated 180 degrees
  private orientBackFaceUVs(geometry: THREE.BoxGeometry): void {
    const { start, count } = geometry.groups[BACK];
    const index = geometry.getIndex()!;
    const uv = geometry.getAttribute("uv");
    const vertices = new Set<number>();
    for (let i = start; i < start + count; i++) vertices.add(index.getX(i));
    vertices.forEach((v) => uv.setXY(v, 1 - uv.getX(v), 1 - uv.getY(v)));
  }
}
