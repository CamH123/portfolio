import * as THREE from "three";
import { colors } from "../theme";

// page columns, densest across the gutter where the resting profile bends hardest; `until` is a fraction of page width
const SEGMENT_BANDS = [
  { until: 0.08, segments: 20 },
  { until: 0.25, segments: 16 },
  { until: 1, segments: 24 },
];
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

// material slots, which are also the geometry group order
const EDGE = 0;
const FRONT = 1;
const BACK = 2;
const BOX_EDGE_FACES = [0, 1, 4, 5];
const BOX_FRONT_FACE = 2;
const BOX_BACK_FACE = 3;

const columnFractions = SEGMENT_BANDS.reduce<number[]>((fractions, { until, segments }) => {
  const from = fractions[fractions.length - 1];
  for (let i = 1; i <= segments; i++) fractions.push(from + ((until - from) * i) / segments);
  return fractions;
}, [0]);
const COLUMN_SEGMENTS = columnFractions.length - 1;
// every column and the midpoint of every segment, so positions integrate accurately across wide segments
const sampleFractions = columnFractions.flatMap((f, i) => (i === COLUMN_SEGMENTS ? [f] : [f, (f + columnFractions[i + 1]) / 2]));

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
  private mesh!: THREE.Mesh<THREE.BoxGeometry, THREE.MeshStandardMaterial[]>;
  private progress = 0;
  private floor = 0;
  private open = 0;
  private thickness = 0;
  private stackRight = 0;
  private stackLeft = 0;
  private pageWidth = 0;
  private pageHeight = 0;
  private edgeIndexCount = 0;
  private dirty = true;
  private restStale = true;
  private restRight = new Float32Array(sampleFractions.length);
  private restLeft = new Float32Array(sampleFractions.length);
  private bindRight = new Float32Array(sampleFractions.length);
  private bindLeft = new Float32Array(sampleFractions.length);
  private columnX = new Float32Array(columnFractions.length);
  private columnY = new Float32Array(columnFractions.length);
  private columnSin = new Float32Array(columnFractions.length);
  private columnCos = new Float32Array(columnFractions.length);
  private vertexColumn = new Uint16Array(0);
  private vertexSide = new Float32Array(0);
  private baseNormals = new Float32Array(0);
  private readonly materials: THREE.MeshStandardMaterial[];
  private readonly isCover: boolean;

  constructor(private index: number, private total: number, width: number, height: number) {
    super();
    const paper = () => new THREE.MeshStandardMaterial({ color: colors.white, roughness: 0.9 });
    this.materials = [getEdgeMaterial(), paper(), paper()];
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
    if (floor === this.floor && open === this.open) return;
    this.floor = floor;
    this.open = open;
    this.restStale = this.dirty = true;
  }

  setProgress(t: number): void {
    if (t === this.progress) return;
    this.progress = t;
    this.dirty = true;
  }

  // a sheet lying flat under another one shows only its edges, and its shadow falls within the one above
  setCovered(covered: boolean): void {
    this.mesh.geometry.setDrawRange(0, covered ? this.edgeIndexCount : Infinity);
    this.mesh.castShadow = !covered;
    this.mesh.raycast = covered ? () => {} : THREE.Mesh.prototype.raycast;
  }

  commit(): void {
    if (!this.dirty) return;
    if (this.restStale) this.updateRest();
    this.dirty = this.restStale = false;

    const t = this.progress;
    this.rotation.z = Math.PI * t;
    this.position.y = THREE.MathUtils.lerp(this.hinge(this.stackRight), this.hinge(this.stackLeft), t);
    this.updateColumns();
    this.deform();
  }

  private updateColumns(): void {
    const t = this.progress;
    // edge leads while lifting and lags while settling; (1 - t) flattens the landing
    const stiffness = this.isCover ? COVER_STIFFNESS : 1;
    const bend = stiffness * (MAX_CURL * Math.sin(2 * Math.PI * t) * (1 - t) - MID_BOW * Math.sin(Math.PI * t) ** 2);
    // once lifted, only the glued binding section stays bent; the dome returns as the page lands
    const { smoothstep } = THREE.MathUtils;
    const domeRight = 1 - smoothstep(t, 0, DOME_FADE);
    const domeLeft = smoothstep(t, 1 - DOME_FADE, 1);
    const angleAt = (k: number) => {
      // resting curve is mirrored on the left because the turned sheet is upside down
      const right = this.bindRight[k] + domeRight * (this.restRight[k] - this.bindRight[k]);
      const left = this.bindLeft[k] + domeLeft * (this.restLeft[k] - this.bindLeft[k]);
      // the bend grows toward the free edge, so the tip carries most of it
      return (1 - t) * right - t * left + bend * sampleFractions[k] ** 2;
    };

    let x = 0;
    let y = 0;
    for (let i = 0; i <= COLUMN_SEGMENTS; i++) {
      this.columnX[i] = x;
      this.columnY[i] = y;
      const tangent = angleAt(2 * i);
      this.columnSin[i] = Math.sin(tangent);
      this.columnCos[i] = Math.cos(tangent);
      if (i === COLUMN_SEGMENTS) break;
      const length = (columnFractions[i + 1] - columnFractions[i]) * this.pageWidth;
      const angle = angleAt(2 * i + 1);
      x += length * Math.cos(angle);
      y += length * Math.sin(angle);
    }
  }

  private deform(): void {
    const { geometry } = this.mesh;
    const position = geometry.getAttribute("position");
    const normal = geometry.getAttribute("normal");
    for (let v = 0; v < position.count; v++) {
      const column = this.vertexColumn[v];
      const sin = this.columnSin[column];
      const cos = this.columnCos[column];
      const offset = this.vertexSide[v] * this.thickness;
      position.setXY(v, this.columnX[column] - sin * offset, this.columnY[column] + cos * offset);
      const nx = this.baseNormals[3 * v];
      const ny = this.baseNormals[3 * v + 1];
      normal.setXY(v, nx * cos - ny * sin, nx * sin + ny * cos);
    }
    position.needsUpdate = true;
    normal.needsUpdate = true;
  }

  private hinge(stack: number): number {
    return THREE.MathUtils.lerp(stack, this.floor + HINGE_SPREAD * (stack - this.floor), this.open);
  }

  // Same profile (mirrored) on both sides: steep quarter-sine rise from the sunken gutter to a crest,
  // smoothstep settle down to the flat stack height.
  // x is tracked along the page so the profile is measured horizontally.
  private updateRest(): void {
    const rise = this.pageWidth * GUTTER_RISE_RATIO;
    const crest = this.pageHeight * GUTTER_CREST_RATIO * this.open;
    const settle = this.pageWidth * GUTTER_SETTLE_RATIO;
    const bindLength = this.pageWidth * BINDING_LENGTH_RATIO;
    const fill = (target: Float32Array, binding: Float32Array, stack: number) => {
      const drop = stack - this.hinge(stack);
      const angleAt = (x: number) => {
        if (x < rise) return Math.atan(((drop + crest) * (Math.PI / 2) * Math.cos(((x / rise) * Math.PI) / 2)) / rise);
        if (x >= rise + settle) return 0;
        const u = (x - rise) / settle;
        return Math.atan((-crest * 6 * u * (1 - u)) / settle);
      };
      let x = 0;
      for (let k = 0; k < sampleFractions.length; k++) {
        const angle = angleAt(x);
        target[k] = angle;
        binding[k] = angle * (1 - THREE.MathUtils.smoothstep(x, 0, bindLength));
        if (k === sampleFractions.length - 1) break;
        const step = (sampleFractions[k + 1] - sampleFractions[k]) * this.pageWidth;
        x += step * Math.cos(angleAt(x + (step / 2) * Math.cos(angle)));
      }
    };
    fill(this.restRight, this.bindRight, this.stackRight);
    fill(this.restLeft, this.bindLeft, this.stackLeft);
  }

  private build(width: number, height: number): void {
    if (this.mesh) {
      this.remove(this.mesh);
      this.mesh.geometry.dispose();
    }

    const thicknesses = sheetThicknesses(this.total, height);
    this.thickness = thicknesses[this.index];
    const below = (from: number, to: number) => thicknesses.slice(from, to).reduce((a, b) => a + b, 0);
    this.stackRight = below(this.index + 1, this.total) + this.thickness / 2;
    this.stackLeft = below(0, this.index) + this.thickness / 2;

    this.pageWidth = width;
    this.pageHeight = height;

    this.mesh = new THREE.Mesh(this.buildGeometry(), this.materials);
    this.mesh.castShadow = true;
    this.mesh.receiveShadow = true;
    this.add(this.mesh);

    this.restStale = this.dirty = true;
    this.commit();
  }

  // a unit box whose columns are later bent into place by deform()
  private buildGeometry(): THREE.BoxGeometry {
    const geometry = new THREE.BoxGeometry(1, 1, 1, COLUMN_SEGMENTS, 1, 1);
    const position = geometry.getAttribute("position");
    const uv = geometry.getAttribute("uv");
    this.vertexColumn = new Uint16Array(position.count);
    this.vertexSide = new Float32Array(position.count);
    this.baseNormals = Float32Array.from(geometry.getAttribute("normal").array);
    for (let v = 0; v < position.count; v++) {
      this.vertexColumn[v] = Math.round((position.getX(v) + 0.5) * COLUMN_SEGMENTS);
      this.vertexSide[v] = position.getY(v);
      position.setZ(v, position.getZ(v) * this.pageHeight);
    }

    const index = Array.from(geometry.getIndex()!.array);
    const faces = geometry.groups.map(({ start, count }) => index.slice(start, start + count));
    for (const face of [BOX_FRONT_FACE, BOX_BACK_FACE]) {
      new Set(faces[face]).forEach((v) => uv.setX(v, columnFractions[this.vertexColumn[v]]));
    }
    // the back face is seen from above after the turn, so its UVs are rotated 180 degrees
    new Set(faces[BOX_BACK_FACE]).forEach((v) => uv.setXY(v, 1 - uv.getX(v), 1 - uv.getY(v)));

    const edges = BOX_EDGE_FACES.flatMap((face) => faces[face]);
    const groups = [
      [edges, EDGE],
      [faces[BOX_FRONT_FACE], FRONT],
      [faces[BOX_BACK_FACE], BACK],
    ] as const;
    geometry.setIndex(groups.flatMap(([indices]) => indices));
    geometry.clearGroups();
    let start = 0;
    for (const [indices, material] of groups) {
      geometry.addGroup(start, indices.length, material);
      start += indices.length;
    }
    this.edgeIndexCount = edges.length;
    // encloses every pose the page can bend into, so it never needs recomputing
    geometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(), Math.hypot(this.pageWidth, this.pageHeight) + this.thickness);
    return geometry;
  }
}
