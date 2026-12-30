import * as THREE from "three";
import type { Stage } from "../core/Stage";
import type { CameraRig, Rect } from "./CameraRig";

const SKY_COLOR = 0xffffff;
const GROUND_COLOR = 0x8f8478;
const HEMISPHERE_INTENSITY = 0.55; // enough fill that pages facing away from the sun stay grey
const SUN_COLOR = 0xffeedb;
const SUN_INTENSITY = 2.5;
const SUN_DIRECTION = new THREE.Vector3(-0.6, 1, 0.25).normalize();
const SHADOW_MAP_SIZE = 2048;
const SHADOW_RADIUS = 3;
const SHADOW_INTENSITY = 0.75; // lets some sun into shadows, so they never read as black cut-outs
const SHADOW_BIAS_TEXELS = 0.5;
const SHADOW_NORMAL_BIAS_TEXELS = 1.5;
const SHADOW_WIDTH_MARGIN = 1.15; // the far edge of the view is wider than the frame's middle
const RECEIVER_HEIGHT_FRACTION = 0.5; // of frame depth, the tallest a lifted page stands

export class Lights {
  readonly hemisphere = new THREE.HemisphereLight(SKY_COLOR, GROUND_COLOR, HEMISPHERE_INTENSITY);
  readonly sun = new THREE.DirectionalLight(SUN_COLOR, SUN_INTENSITY);

  constructor(stage: Stage, rig: CameraRig) {
    const { sun } = this;
    sun.castShadow = true;
    sun.shadow.mapSize.set(SHADOW_MAP_SIZE, SHADOW_MAP_SIZE);
    sun.shadow.radius = SHADOW_RADIUS;
    sun.shadow.intensity = SHADOW_INTENSITY;
    sun.target.position.set(0, 0, 0);

    stage.scene.add(this.hemisphere, sun, sun.target);

    rig.onLayout(({ frame }) => this.fitShadow(frame));
  }

  // fits the shadow camera tightly around the visible desk and whatever can stand on it
  private fitShadow({ center, width, depth }: Rect): void {
    const { sun } = this;
    const camera = sun.shadow.camera;
    const distance = Math.hypot(width, depth);
    const toLight = new THREE.Matrix4().lookAt(SUN_DIRECTION, new THREE.Vector3(), camera.up).transpose();
    const bounds = new THREE.Box3();
    const halfWidth = (width / 2) * SHADOW_WIDTH_MARGIN;
    for (const x of [-halfWidth, halfWidth]) {
      for (const y of [0, depth * RECEIVER_HEIGHT_FRACTION]) {
        for (const z of [-depth / 2, depth / 2]) bounds.expandByPoint(new THREE.Vector3(x, y, z).applyMatrix4(toLight));
      }
    }

    camera.left = bounds.min.x;
    camera.right = bounds.max.x;
    camera.bottom = bounds.min.y;
    camera.top = bounds.max.y;
    camera.near = 0;
    camera.far = distance - bounds.min.z;
    camera.updateProjectionMatrix();

    const texel = Math.max(camera.right - camera.left, camera.top - camera.bottom) / SHADOW_MAP_SIZE;
    sun.shadow.bias = (-texel * SHADOW_BIAS_TEXELS) / (camera.far - camera.near);
    sun.shadow.normalBias = texel * SHADOW_NORMAL_BIAS_TEXELS;

    sun.target.position.copy(center);
    sun.position.copy(center).addScaledVector(SUN_DIRECTION, distance);
  }
}
