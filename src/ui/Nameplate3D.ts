import * as THREE from "three";
import { toCreasedNormals } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { Text } from "troika-three-text";
import { FONTS, loadWood } from "../core/assets";
import type { Pointer } from "../core/Pointer";
import type { Stage } from "../core/Stage";
import { box } from "../layout/nodes";
import { computeLayout, type LayoutBox } from "../layout/yoga";
import type { DeskLayout } from "../scene/CameraRig";
import { magazine } from "../state/magazine";
import { colors } from "../theme";
import { isSectionActive, NAV_ITEMS, type NavItem } from "./navState";

const NAME = "Cameron Huang";

// fractions of the header rect depth
const CLEARANCE = 0.04;
const WOOD_REVEAL = 0.035;
const PLATE_THICKNESS = 0.022;
const BEVEL = 0.022;
const CORNER = 0.05;
const GRAIN_TILE = 2.6;
const MAX_WIDTH = 0.66; // of header rect width, clear of the card holder beside it
const SINGLE_MAX_WIDTH = 0.98;

// wedge profile, as fractions of the sloped face's run
const SLOPE = THREE.MathUtils.degToRad(40);
const FRONT_LIP = 0.1;
const TOP_FLAT = 0.1;
const BACK_LEAN = 0.05;

// plate face layout, in nav font sizes
const NAME_EM = 2.4;
const SINGLE_NAME_EM = 2.2;
const NAME_LINE = 1.15; // of name font size
const NAV_LINE = 1.75;
const NAV_PAD = 0.7;
const PLATE_PAD_X = 1.3;
const PLATE_PAD_Y = 0.35;

const UNDERLINE_DROP = 0.64;
const UNDERLINE_HEIGHT = 0.09;
const HIGHLIGHT_OFFSET = 0.06;
const HIGHLIGHT_OPACITY = 0.6;
const LIFT = 0.004; // of header rect depth

const BRASS = { color: 0xb38c4a, metalness: 0.95, roughness: 0.4 };
const WALNUT_TINT = 0x7d6256;
const CREASE_ANGLE = THREE.MathUtils.degToRad(40);

type Label = { group: THREE.Group; hit: THREE.Mesh; texts: Text[] };
type NavLabel = Label & {
  item: NavItem;
  plain: Text;
  bold: Text;
  underline: THREE.Group;
  hovered: boolean;
};

export class Nameplate3D {
  private group = new THREE.Group();
  private face = new THREE.Group();
  private brass: THREE.MeshStandardMaterial;
  private wood = new THREE.MeshStandardMaterial({ color: WALNUT_TINT });
  private base = createSolid(this.wood);
  private plate: THREE.Mesh;
  private name: Label;
  private nav: NavLabel[];
  private layout: DeskLayout | null = null;
  private ready = false;

  constructor(
    private stage: Stage,
    pointer: Pointer,
  ) {
    this.brass = new THREE.MeshStandardMaterial({ ...BRASS, envMap: stage.environment });
    this.plate = createSolid(this.brass);
    this.face.add(this.plate);
    this.group.add(this.base, this.face);
    this.group.visible = false;
    stage.scene.add(this.group);

    const nameText = createText(FONTS.serif, NAME);
    this.name = createLabel([nameText]);
    this.face.add(this.name.group, this.name.hit);
    pointer.register(this.name.hit, { cursor: "pointer", onClick: () => magazine.flipToPage(0) });

    this.nav = NAV_ITEMS.map((item) => {
      const content = `${item.number} ${item.title}`;
      const plain = createText(FONTS.serif, content);
      const bold = createText(FONTS.serifBold, content);
      const label: NavLabel = {
        ...createLabel([plain, bold]),
        item,
        plain,
        bold,
        underline: createUnderline(),
        hovered: false,
      };
      label.group.add(label.underline);
      this.face.add(label.group, label.hit);
      pointer.register(label.hit, {
        cursor: "pointer",
        onHoverChange: (hovered) => {
          label.hovered = hovered;
          this.showState();
        },
        onClick: () => {
          const range = magazine.sections[item.title];
          if (range) magazine.flipToPage(range.start);
        },
      });
      return label;
    });

    magazine.subscribe(() => this.showState());

    loadWood("walnut").then((maps) => {
      Object.assign(this.wood, maps);
      this.wood.needsUpdate = true;
      this.stage.invalidate();
    });

    const texts = [this.name, ...this.nav].flatMap((label) => label.texts);
    void Promise.all(texts.map((text) => new Promise<void>((resolve) => text.sync(resolve)))).then(() => {
      this.ready = true;
      this.build();
    });
  }

  applyLayout(layout: DeskLayout): void {
    this.layout = layout;
    this.build();
  }

  private showState(): void {
    for (const label of this.nav) {
      const isActive = isSectionActive(label.item.title, magazine.state, magazine.sections);
      label.bold.visible = isActive || label.hovered;
      label.plain.visible = !label.bold.visible;
      label.underline.visible = isActive;
    }
    this.stage.invalidate();
  }

  private build(): void {
    if (!this.ready || !this.layout) return;
    const { header, isSinglePage } = this.layout;
    const unit = header.depth;

    // on screen the wedge covers its depth plus its height cast onto the desk along the view ray
    const { position } = this.stage.camera;
    const viewSlope = (position.z - (header.center.z - unit / 2)) / position.y;
    const rise = FRONT_LIP + Math.tan(SLOPE);
    const depthPerRun = 1 + TOP_FLAT + BACK_LEAN;
    const run = (unit * (1 - 2 * CLEARANCE)) / (depthPerRun + rise * viewSlope);
    const faceLength = run / Math.cos(SLOPE);
    const plateHeight = faceLength - 2 * WOOD_REVEAL * unit;

    const content = this.arrange(isSinglePage);
    const maxPlateWidth = header.width * (isSinglePage ? SINGLE_MAX_WIDTH : MAX_WIDTH) - 2 * (WOOD_REVEAL + BEVEL) * unit;
    const em = Math.min(
      maxPlateWidth / (content.width + 2 * PLATE_PAD_X),
      plateHeight / (content.height + 2 * PLATE_PAD_Y),
    );
    const plateWidth = (content.width + 2 * PLATE_PAD_X) * em;

    replaceGeometry(this.base, wedge(run, plateWidth + 2 * WOOD_REVEAL * unit, unit));
    replaceGeometry(this.plate, slab(plateWidth, plateHeight, unit));

    this.group.position.set(header.center.x, 0, header.center.z + unit * (0.5 - CLEARANCE));
    this.face.position.set(0, run * (FRONT_LIP + Math.tan(SLOPE) / 2), -run / 2);
    this.face.rotation.x = SLOPE - Math.PI / 2;

    const surface = (PLATE_THICKNESS + LIFT) * unit;
    content.cells.forEach(({ label, cell }) => {
      const x = (cell.x + cell.width / 2 - content.width / 2) * em;
      const y = (content.height / 2 - cell.y - cell.height / 2) * em;
      label.group.position.set(x, y, surface);
      label.group.scale.setScalar(em);
      label.hit.position.set(x, y, surface);
      label.hit.scale.set(cell.width * em, cell.height * em, 1);
    });

    this.showState();
    this.group.visible = true;
  }

  // flex layout of the engraving, measured in nav font sizes
  private arrange(isSinglePage: boolean) {
    const nameEm = isSinglePage ? SINGLE_NAME_EM : NAME_EM;
    this.name.texts[0].scale.setScalar(nameEm);

    const nameCell = box({ width: widthOf(this.name.texts[0]) * nameEm, height: nameEm * NAME_LINE });
    const navCells = this.nav.map((label) => box({ width: widthOf(label.bold) + 2 * NAV_PAD, height: NAV_LINE }));
    const perRow = Math.ceil(navCells.length / (isSinglePage ? 2 : 1));
    const rows = [];
    for (let i = 0; i < navCells.length; i += perRow) {
      rows.push(box({ flexDirection: "row" }, ...navCells.slice(i, i + perRow)));
    }
    const column = box({ flexDirection: "column", alignItems: "center" }, nameCell, ...rows);
    const unbounded = 1000;
    const [laid] = computeLayout(box({ alignItems: "flex-start" }, column), unbounded, unbounded).children;

    const [name, ...rowBoxes] = laid.children;
    const navBoxes: LayoutBox[] = rowBoxes.flatMap((row) => row.children);
    const cells = [
      { label: this.name, cell: name },
      ...this.nav.map((label, i) => ({ label: label as Label, cell: navBoxes[i] })),
    ];
    for (const [i, label] of this.nav.entries()) {
      label.underline.scale.x = navBoxes[i].width - 2 * NAV_PAD;
    }
    return { width: laid.width, height: laid.height, cells };
  }
}

function createText(font: string, content: string): Text {
  const text = new Text();
  text.font = font;
  text.text = content;
  text.fontSize = 1;
  text.anchorX = "center";
  text.anchorY = "middle";
  text.color = colors.black;
  // a pale lip under each letter reads as an engraved groove catching the light
  text.outlineColor = colors.white;
  text.outlineOpacity = HIGHLIGHT_OPACITY;
  text.outlineOffsetY = HIGHLIGHT_OFFSET;
  return text;
}

function createLabel(texts: Text[]): Label {
  const group = new THREE.Group();
  group.add(...texts);
  const material = new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false });
  const hit = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), material);
  return { group, hit, texts };
}

function createUnderline(): THREE.Group {
  const group = new THREE.Group();
  const bar = (color: string, offset: number, opacity: number) => {
    const mesh = new THREE.Mesh(
      new THREE.PlaneGeometry(1, UNDERLINE_HEIGHT),
      new THREE.MeshBasicMaterial({ color, transparent: true, opacity }),
    );
    mesh.position.y = -UNDERLINE_DROP - offset;
    group.add(mesh);
  };
  bar(colors.white, HIGHLIGHT_OFFSET, HIGHLIGHT_OPACITY);
  bar(colors.black, 0, 1);
  return group;
}

function createSolid(material: THREE.Material): THREE.Mesh {
  const mesh = new THREE.Mesh(new THREE.BufferGeometry(), material);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

function replaceGeometry(mesh: THREE.Mesh, geometry: THREE.BufferGeometry): void {
  mesh.geometry.dispose();
  mesh.geometry = geometry;
}

function widthOf(text: Text): number {
  const [x0, , x1] = text.textRenderInfo?.blockBounds ?? [0, 0, 0, 0];
  return x1 - x0;
}

function roundedShape(points: THREE.Vector2[], radius: number): THREE.Shape {
  const shape = new THREE.Shape();
  points.forEach((corner, i) => {
    const toward = (other: THREE.Vector2) => {
      const reach = Math.min(radius, corner.distanceTo(other) / 2);
      return corner.clone().add(other.clone().sub(corner).setLength(reach));
    };
    const from = toward(points[(i + points.length - 1) % points.length]);
    const to = toward(points[(i + 1) % points.length]);
    if (i === 0) shape.moveTo(from.x, from.y);
    else shape.lineTo(from.x, from.y);
    shape.quadraticCurveTo(corner.x, corner.y, to.x, to.y);
  });
  shape.closePath();
  return shape;
}

function extrude(shape: THREE.Shape, length: number, bevel: number): THREE.BufferGeometry {
  const raw = new THREE.ExtrudeGeometry(shape, {
    depth: length - 2 * bevel,
    bevelThickness: bevel,
    bevelSize: bevel,
    bevelOffset: -bevel,
    bevelSegments: 4,
    curveSegments: 8,
  });
  raw.translate(0, 0, bevel - length / 2);
  const smooth = toCreasedNormals(raw, CREASE_ANGLE);
  if (smooth !== raw) raw.dispose();
  return smooth;
}

function wedge(run: number, width: number, unit: number): THREE.BufferGeometry {
  const lip = FRONT_LIP * run;
  const top = lip + run * Math.tan(SLOPE);
  // profile x runs from the front edge backwards
  const profile = [
    new THREE.Vector2(0, 0),
    new THREE.Vector2(0, lip),
    new THREE.Vector2(run, top),
    new THREE.Vector2(run * (1 + TOP_FLAT), top),
    new THREE.Vector2(run * (1 + TOP_FLAT + BACK_LEAN), 0),
  ];
  const geometry = extrude(roundedShape(profile, CORNER * unit), width, BEVEL * unit);
  geometry.rotateY(Math.PI / 2);
  mapGrain(geometry, GRAIN_TILE * unit);
  return geometry;
}

function slab(width: number, height: number, unit: number): THREE.BufferGeometry {
  const [x, y] = [width / 2, height / 2];
  const outline = [
    new THREE.Vector2(-x, -y),
    new THREE.Vector2(x, -y),
    new THREE.Vector2(x, y),
    new THREE.Vector2(-x, y),
  ];
  const bevel = (PLATE_THICKNESS * unit) / 2;
  // sunk by half so the lower bevel never floats above the wood
  return extrude(roundedShape(outline, CORNER * unit), PLATE_THICKNESS * unit * 2, bevel);
}

// box-projects UVs per triangle so the grain runs along the plate's width
function mapGrain(geometry: THREE.BufferGeometry, tile: number): void {
  const position = geometry.getAttribute("position");
  const uv = new Float32Array(position.count * 2);
  const triangle = new THREE.Triangle();
  const normal = new THREE.Vector3();
  for (let i = 0; i < position.count; i += 3) {
    triangle.setFromAttributeAndIndices(position as THREE.BufferAttribute, i, i + 1, i + 2);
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
