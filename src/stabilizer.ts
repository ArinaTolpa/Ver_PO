import type { GestureType } from './types';

/** Постобработка координат и жестов: EMA alpha=0.35, окно подтверждения N=4. */
export class Stabilizer {
  private gestureWindow: GestureType[] = [];
  private cursorX: number | null = null;
  private cursorY: number | null = null;
  private readonly windowSize = 4;
  private readonly alpha = 0.35;

  stabilize(gesture: GestureType): GestureType | null {
    this.gestureWindow.push(gesture);
    if (this.gestureWindow.length > this.windowSize) this.gestureWindow.shift();
    if (this.gestureWindow.length === this.windowSize && gesture !== 'none' && this.gestureWindow.every(g => g === gesture)) {
      return gesture;
    }
    return null;
  }

  smoothCursor(x: number, y: number): { x: number; y: number } {
    if (this.cursorX === null || this.cursorY === null) {
      this.cursorX = x;
      this.cursorY = y;
    } else {
      this.cursorX = this.alpha * x + (1 - this.alpha) * this.cursorX;
      this.cursorY = this.alpha * y + (1 - this.alpha) * this.cursorY;
    }
    return { x: this.cursorX, y: this.cursorY };
  }

  reset(): void {
    this.gestureWindow = [];
    this.cursorX = null;
    this.cursorY = null;
  }
}
