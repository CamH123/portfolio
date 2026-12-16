import * as THREE from "three";
import type { Stage } from "../core/Stage";
import type { CameraRig } from "./CameraRig";

const SKY_COLOR = 0xffffff;
const GROUND_COLOR = 0x8f8478;
const HEMISPHERE_INTENSITY = 0.1;
const SUN_COLOR = 0xfff4e6;
const SUN_INTENSITY = 3.0;
const SUN_DIRECTION = new THREE.Vector3(-0.15, 1, -0.35).normalize();
const SUN_DISTANCE_FACTOR = 2;
const SHADOW_MAP_SIZE = 4096;
const SHADOW_RADIUS = 4;
const SHADOW_BIAS = -0.002;
const SHADOW_NORMAL_BIAS = 0.05;
const SHADOW_BOUNDS_MARGIN = 1.0;

export class Lights {
  readonly hemisphere = new THREE.HemisphereLight(SKY_COLOR, GROUND_COLOR, HEMISPHERE_INTENSITY);
  readonly sun = new THREE.DirectionalLight(SUN_COLOR, SUN_INTENSITY);

  constructor(stage: Stage, rig: CameraRig) {
    const { sun } = this;
    sun.castShadow = true;
    sun.shadow.mapSize.set(SHADOW_MAP_SIZE, SHADOW_MAP_SIZE);
    sun.shadow.radius = SHADOW_RADIUS;
    sun.shadow.bias = SHADOW_BIAS;
    sun.shadow.normalBias = SHADOW_NORMAL_BIAS;
    sun.target.position.set(0, 0, 0);

    stage.scene.add(this.hemisphere, sun, sun.target);

    rig.onLayout(({ frame }) => {
      const half = (Math.hypot(frame.width, frame.depth) / 2) * SHADOW_BOUNDS_MARGIN;
      const distance = half * SUN_DISTANCE_FACTOR;
      const camera = sun.shadow.camera;
      camera.left = camera.bottom = -half;
      camera.right = camera.top = half;
      camera.near = distance - half * 2;
      camera.far = distance + half * 2;
      camera.updateProjectionMatrix();

      sun.target.position.copy(frame.center);
      sun.position.copy(frame.center).addScaledVector(SUN_DIRECTION, distance);
    });
  }
}
