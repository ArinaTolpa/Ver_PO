import type { Point } from './types';

export type SwipeGesture = 'swipe_left' | 'swipe_right';
type Sample = { x: number; y: number; t: number };

export type SwipeOptions = {
  windowMs: number; cooldownMs: number; minSamples: number;
  threshold: number; maxVerticalShift: number; minSpeed: number;
};

const DEFAULTS: SwipeOptions = {
  windowMs: 650, cooldownMs: 900, minSamples: 4,
  threshold: 0.09, maxVerticalShift: 0.18, minSpeed: 0.00028,
};

/** Temporal swipe detector. Parameters match the application's original detector. */
export class SwipeDetector {
  private trail: Sample[] = [];
  private lastSwipeTime = -Infinity;
  private readonly options: SwipeOptions;
  constructor(options: SwipeOptions = DEFAULTS) { this.options = options; }

  update(wrist: Point, now: number, paused = false): SwipeGesture | null {
    if (paused) return null;
    this.trail.push({ x: wrist.x, y: wrist.y, t: now });
    this.trail = this.trail.filter(p => now - p.t < this.options.windowMs);
    if (this.trail.length < this.options.minSamples ||
        now - this.lastSwipeTime < this.options.cooldownMs) return null;
    const first = this.trail[0], last = this.trail[this.trail.length - 1];
    const dx = last.x - first.x, dy = last.y - first.y;
    const dt = Math.max(1, last.t - first.t);
    if (Math.abs(dx) < this.options.threshold ||
        Math.abs(dy) > this.options.maxVerticalShift ||
        Math.abs(dx) / dt < this.options.minSpeed) return null;
    this.lastSwipeTime = now;
    this.trail = [];
    return dx > 0 ? 'swipe_right' : 'swipe_left';
  }

  reset(): void { this.trail = []; }
  get sampleCount(): number { return this.trail.length; }
}
