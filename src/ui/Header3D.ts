import * as THREE from "three";
import { Text } from "troika-three-text";
import { FONTS } from "../core/assets";
import type { Pointer } from "../core/Pointer";
import type { Stage } from "../core/Stage";
import type { DeskLayout, Rect } from "../scene/CameraRig";
import { magazine, type MagazineState } from "../state/magazine";
import { colors } from "../theme";
import { isSectionActive, NAV_ITEMS, type NavItem } from "./navState";

const NAME = "Cameron Huang";
const NAME_SIZE = 0.35;
const MOBILE_NAME_SIZE = 0.3;
const NAV_SIZE = 0.12;
const NAV_GAP = NAV_SIZE * 1.25;
const ROW_LEAD = 1.6;
const NAME_GAP = 0.1;
const EDGE_PAD = 0.12;
const SIDE_INSET = 0.03;
const LINE_THICKNESS = 0.01;
const LIFT = 0.02;
const SHADOW_BLUR = 0.03;
const SHADOW_OPACITY = 0.3;
const FIT_TOLERANCE = 0.01;

type Bounds = { x0: number; y0: number; x1: number; y1: number };
type NavLabel = {
  item: NavItem;
  plain: Text;
  bold: Text;
  hit: THREE.Mesh;
  hovered: boolean;
  width: number;
};

export class Header3D {
  private group = new THREE.Group();
  private name: Text;
  private nameHit: THREE.Mesh;
  private nav: NavLabel[];
  private layout: DeskLayout | null = null;
  private line: THREE.Mesh;
  private scale = 1;
  private signatures = new WeakMap<Text, string>();
  private syncing = false;
  private dirty = false;

  constructor(
    stage: Stage,
    private pointer: Pointer,
  ) {
    stage.scene.add(this.group);

    this.name = createText(FONTS.serif);
    this.nameHit = createHitPlane();
    this.group.add(this.name, this.nameHit);
    pointer.register(this.nameHit, {
      cursor: "pointer",
      onClick: () => magazine.flipToPage(0),
    });

    this.line = new THREE.Mesh(
      new THREE.PlaneGeometry(1, 1),
      new THREE.MeshBasicMaterial({ color: colors.white }),
    );
    this.line.rotation.x = -Math.PI / 2;
    this.group.add(this.line);

    this.nav = NAV_ITEMS.map((item) => {
      const label: NavLabel = {
        item,
        plain: createText(FONTS.serif),
        bold: createText(FONTS.serifBold),
        hit: createHitPlane(),
        hovered: false,
        width: 0,
      };
      this.group.add(label.plain, label.bold, label.hit);
      pointer.register(label.hit, {
        cursor: "pointer",
        onHoverChange: (hovered) => {
          label.hovered = hovered;
          this.update();
        },
        onClick: () => {
          const range = magazine.sections[item.title];
          if (range) magazine.flipToPage(range.start);
        },
      });
      return label;
    });

    magazine.subscribe(() => this.update());
  }

  applyLayout(layout: DeskLayout): void {
    this.layout = layout;
    this.scale = 1;
    this.update();
  }

  private update(): void {
    this.dirty = true;
    if (!this.syncing) this.flush();
  }

  private flush(): void {
    if (!this.layout) return;
    this.dirty = false;
    this.syncing = true;
    const { header, isSinglePage } = this.layout;
    const depth = header.depth * this.scale;

    this.name.text = NAME;
    this.name.fontSize = (isSinglePage ? MOBILE_NAME_SIZE : NAME_SIZE) * depth;
    styleText(this.name, colors.white);

    const active = magazine.state;
    for (const label of this.nav) {
      const isActive = isSectionActive(label.item.title, active, magazine.sections);
      const emphasized = isActive || label.hovered;
      const number = label.item.number;
      const title = label.item.title;
      const ranges = isActive
        ? { 0: { color: colors.amber }, 2: { color: colors.white }, 3: { color: colors.cerulean } }
        : null;

      for (const text of [label.plain, label.bold]) {
        text.text = `${number} ${title}`;
        text.fontSize = NAV_SIZE * depth;
        text.styleRanges = ranges;
        styleText(text, colors.white);
      }
      label.plain.visible = !emphasized;
      label.bold.visible = emphasized;
    }

    const changed = this.allTexts().filter((text) => this.setSignature(text));
    if (changed.length === 0) {
      this.afterSync();
      return;
    }
    void Promise.all(changed.map((text) => new Promise<void>((resolve) => text.sync(resolve)))).then(() =>
      this.afterSync(),
    );
  }

  private afterSync(): void {
    this.syncing = false;
    if (this.dirty) this.flush();
    else this.place();
  }

  private allTexts(): Text[] {
    return [this.name, ...this.nav.flatMap((label) => [label.plain, label.bold])];
  }

  // troika only calls sync callbacks when a property actually changed, so unchanged texts are skipped.
  private setSignature(text: Text): boolean {
    const signature = [text.text, text.fontSize, text.outlineBlur, text.color, JSON.stringify(text.styleRanges)].join("|");
    if (this.signatures.get(text) === signature) return false;
    this.signatures.set(text, signature);
    return true;
  }

  private place(): void {
    if (!this.layout) return;
    const { header, isSinglePage } = this.layout;
    const { width, depth } = header;
    const fontDepth = depth * this.scale;
    const edgeZ = header.center.z + depth / 2;
    const bottomZ = edgeZ - EDGE_PAD * depth;
    const left = header.center.x - width / 2;
    const right = header.center.x + width / 2;
    const inset = SIDE_INSET * width;

    this.line.position.set(header.center.x, LIFT, edgeZ - (LINE_THICKNESS * depth) / 2);
    this.line.scale.set(width, LINE_THICKNESS * depth, 1);

    const nameBounds = boundsOf(this.name);
    const navBounds = this.nav.map((label) => boundsOf(label.bold));
    for (const [i, label] of this.nav.entries()) {
      label.width = navBounds[i].x1 - navBounds[i].x0;
    }

    if (isSinglePage && this.fitScale(nameBounds, header) < 1) return;

    if (!isSinglePage) {
      placeText(this.name, nameBounds, left + inset, bottomZ, this.nameHit);
      const gap = NAV_GAP * fontDepth;
      const total = this.nav.reduce((sum, label) => sum + label.width, 0) + gap * (this.nav.length - 1);
      let x = right - inset - total;
      for (const label of this.nav) {
        this.placeNav(label, x, bottomZ);
        x += label.width + gap;
      }
      return;
    }

    const gap = NAV_GAP * fontDepth;
    const rows = packRows(this.nav.map((label) => label.width), gap, width);
    const pitch = mobilePitch(fontDepth);
    const topRowZ = bottomZ - (rows.length - 1) * pitch;
    rows.forEach((row, r) => {
      const rowZ = topRowZ + r * pitch;
      const rowWidth = row.reduce((sum, i) => sum + this.nav[i].width, 0) + gap * (row.length - 1);
      let x = header.center.x - rowWidth / 2;
      for (const i of row) {
        this.placeNav(this.nav[i], x, rowZ);
        x += this.nav[i].width + gap;
      }
    });
    const nameWidth = nameBounds.x1 - nameBounds.x0;
    placeText(this.name, nameBounds, header.center.x - nameWidth / 2, topRowZ - pitch - NAME_GAP * fontDepth, this.nameHit);
  }

  // Mobile stack height is linear in font scale, so one proportional correction fits it to the band.
  private fitScale(nameBounds: Bounds, header: Rect): number {
    const fontDepth = header.depth * this.scale;
    const { width } = header;
    const gap = NAV_GAP * fontDepth;
    const rows = packRows(this.nav.map((label) => label.width), gap, width).length;
    const nameHeight = nameBounds.y1 - nameBounds.y0;
    const stackHeight = nameHeight + NAME_GAP * fontDepth + rows * mobilePitch(fontDepth);
    const available = header.depth * (1 - EDGE_PAD);
    const fit = Math.min(1, available / stackHeight);
    if (fit >= 1 - FIT_TOLERANCE) return 1;
    this.scale *= fit;
    this.flush();
    return fit;
  }

  private placeNav(label: NavLabel, x: number, bottomZ: number): void {
    placeText(label.plain, boundsOf(label.plain), x, bottomZ, null);
    placeText(label.bold, boundsOf(label.bold), x, bottomZ, label.hit);
  }
}

function mobilePitch(depth: number): number {
  return NAV_SIZE * depth * ROW_LEAD;
}

function createText(font: string): Text {
  const text = new Text();
  text.font = font;
  text.anchorX = "left";
  text.anchorY = "bottom";
  text.outlineColor = "#000000";
  text.outlineOpacity = SHADOW_OPACITY;
  text.rotation.x = -Math.PI / 2;
  return text;
}

function styleText(text: Text, color: THREE.ColorRepresentation): void {
  text.color = color;
  text.outlineBlur = text.fontSize * SHADOW_BLUR;
}

function createHitPlane(): THREE.Mesh {
  const material = new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), material);
  mesh.rotation.x = -Math.PI / 2;
  return mesh;
}

function boundsOf(text: Text): Bounds {
  const [x0, y0, x1, y1] = text.textRenderInfo?.blockBounds ?? [0, 0, 0, 0];
  return { x0, y0, x1, y1 };
}

function placeText(text: Text, bounds: Bounds, left: number, bottomZ: number, hit: THREE.Mesh | null): void {
  text.position.set(left - bounds.x0, LIFT, bottomZ + bounds.y0);
  if (!hit) return;
  const width = bounds.x1 - bounds.x0;
  const height = bounds.y1 - bounds.y0;
  hit.position.set(left + width / 2, LIFT, bottomZ - height / 2);
  hit.scale.set(width, height, 1);
}

function packRows(widths: number[], gap: number, maxWidth: number): number[][] {
  const rows: number[][] = [[]];
  let rowWidth = 0;
  widths.forEach((w, i) => {
    const next = rows[rows.length - 1].length === 0 ? w : rowWidth + gap + w;
    if (next > maxWidth && rows[rows.length - 1].length > 0) {
      rows.push([i]);
      rowWidth = w;
    } else {
      rows[rows.length - 1].push(i);
      rowWidth = next;
    }
  });
  return rows;
}
