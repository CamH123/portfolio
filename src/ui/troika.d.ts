declare module "troika-three-text" {
  import type * as THREE from "three";

  export type TextBounds = [minX: number, minY: number, maxX: number, maxY: number];

  export class Text extends THREE.Mesh {
    font: string | null;
    text: string;
    fontSize: number;
    anchorX: number | "left" | "center" | "right";
    anchorY: number | "top" | "top-baseline" | "middle" | "bottom-baseline" | "bottom";
    color: THREE.ColorRepresentation;
    outlineColor: THREE.ColorRepresentation;
    outlineBlur: number;
    outlineOpacity: number;
    outlineOffsetY: number | string;
    styleRanges: Record<number, { color?: THREE.ColorRepresentation | null } | null> | null;
    readonly textRenderInfo: { blockBounds: TextBounds } | null;
    sync(callback?: () => void): void;
    dispose(): void;
  }
}
