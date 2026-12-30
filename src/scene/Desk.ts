import * as THREE from "three";
import type { Stage } from "../core/Stage";
import { loadWood, type WoodMaps } from "../core/assets";
import type { CameraRig, DeskLayout } from "./CameraRig";

const DESK_SCALE = 2.6;
const TILE_PER_DEPTH = 0.6;
const WALNUT_COLOR = 0x7d6248;
const ENV_INTENSITY = 0.4;

export class Desk {
  readonly mesh: THREE.Mesh;
  private material: THREE.MeshStandardMaterial;
  private layout: DeskLayout | null = null;

  constructor(private stage: Stage, rig: CameraRig) {
    this.material = new THREE.MeshStandardMaterial({
      color: WALNUT_COLOR,
      envMap: stage.environment,
      envMapIntensity: ENV_INTENSITY,
    });
    this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), this.material);
    this.mesh.rotation.x = -Math.PI / 2;
    this.mesh.receiveShadow = true;
    stage.scene.add(this.mesh);

    rig.onLayout((layout) => {
      this.layout = layout;
      this.fit();
    });

    loadWood("walnut").then((maps) => this.applyMaps(maps));
  }

  private applyMaps({ map, normalMap, roughnessMap }: WoodMaps): void {
    Object.assign(this.material, { map, normalMap, roughnessMap });
    this.material.needsUpdate = true;
    this.fit();
    this.stage.invalidate();
  }

  private fit(): void {
    if (!this.layout) return;
    const { frame } = this.layout;
    const width = frame.width * DESK_SCALE;
    const depth = frame.depth * DESK_SCALE;
    this.mesh.geometry.dispose();
    const geometry = new THREE.PlaneGeometry(width, depth);
    const uv = geometry.attributes.uv;
    const tile = frame.depth * TILE_PER_DEPTH;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * width / tile, uv.getY(i) * depth / tile);
    this.mesh.geometry = geometry;
    this.mesh.position.set(frame.center.x, 0, frame.center.z);
  }
}
