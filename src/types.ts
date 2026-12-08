export interface Point {
  x: number;
  y: number;
  z: number;
}

export type GestureType = 'fist' | 'open_palm' | 'pinch' | 'index_point' | 'swipe_left' | 'swipe_right' | 'none';

export interface SwipePoint {
  x: number;
  y: number;
  timestamp: number;
}

export interface HandFrame {
  gesture: GestureType;
  landmarks: Point[] | null;
  fps: number;
}
