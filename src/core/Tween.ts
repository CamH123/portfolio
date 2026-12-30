import type { Stage } from "./Stage";

export function damp(current: number, target: number, lambda: number, dt: number): number {
  return current + (target - current) * (1 - Math.exp(-lambda * dt));
}

export const ease = {
  linear: (t: number) => t,
  inOutCubic: (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2),
  outCubic: (t: number) => 1 - Math.pow(1 - t, 3),
};

type TweenOptions = {
  duration: number;
  delay?: number;
  ease?: (t: number) => number;
  onUpdate: (t: number) => void;
  onComplete?: () => void;
  instantIfReducedMotion?: boolean;
};

export class Animator {
  private active = new Set<(dt: number) => boolean>();

  constructor(private stage: Stage) {
    stage.onFrame((dt) => {
      if (this.active.size) stage.invalidate();
      for (const step of [...this.active]) if (step(dt)) this.active.delete(step);
    });
  }

  to({ duration, delay = 0, ease: easing = ease.linear, onUpdate, onComplete, instantIfReducedMotion }: TweenOptions): () => void {
    if (instantIfReducedMotion && this.stage.reducedMotion) {
      onUpdate(1);
      this.stage.invalidate();
      onComplete?.();
      return () => {};
    }

    let time = -delay;
    const step = (dt: number) => {
      time += dt;
      if (time < 0) return false;
      const t = duration > 0 ? Math.min(time / duration, 1) : 1;
      onUpdate(easing(t));
      if (t < 1) return false;
      onComplete?.();
      return true;
    };
    this.active.add(step);
    return () => this.active.delete(step);
  }
}
