import * as THREE from "three";
import type { Stage } from "../core/Stage";
import { loadTexture } from "../core/assets";
import type { CameraRig, DeskLayout } from "./CameraRig";

const DESK_URL = "/desk/wood.jpg";
const DESK_SCALE = 1.6;
const DESK_ROUGHNESS = 0.9;

export class Desk {
  readonly mesh: THREE.Mesh;
  private material = new THREE.MeshStandardMaterial({ roughness: DESK_ROUGHNESS });
  private texture: THREE.Texture | null = null;
  private layout: DeskLayout | null = null;

  constructor(stage: Stage, rig: CameraRig) {
    this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), this.material);
    this.mesh.rotation.x = -Math.PI / 2;
    this.mesh.receiveShadow = true;
    stage.scene.add(this.mesh);

    rig.onLayout((layout) => {
      this.layout = layout;
      this.fit();
    });

    loadTexture(DESK_URL).then((texture) => {
      this.texture = texture;
      texture.wrapS = texture.wrapT = THREE.ClampToEdgeWrapping;
      this.material.map = texture;
      this.material.needsUpdate = true;
      this.fit();
    });
  }

  private fit(): void {
    if (!this.layout) return;
    const { frame } = this.layout;
    const width = frame.width * DESK_SCALE;
    const depth = frame.depth * DESK_SCALE;
    this.mesh.scale.set(width, depth, 1);
    this.mesh.position.set(frame.center.x, 0, frame.center.z);

    const image = this.texture?.image as { width: number; height: number } | undefined;
    if (!this.texture || !image) return;
    const relativeAspect = width / depth / (image.width / image.height);
    const repeatX = Math.min(1, 1 / relativeAspect);
    const repeatY = Math.min(1, relativeAspect);
    this.texture.repeat.set(repeatX, repeatY);
    this.texture.offset.set((1 - repeatX) / 2, (1 - repeatY) / 2);
  }
}
