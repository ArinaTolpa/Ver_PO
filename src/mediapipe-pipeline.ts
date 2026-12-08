import type { Landmark } from './recorder';
import type { GestureType } from './types';

export type Prediction = { gesture: ('palm' | 'pinch' | 'fist' | 'index_point') | null; confidence: number };
export type HandResult = { multiHandLandmarks?: Landmark[][] | null };

export function firstHand(results: HandResult): Landmark[] | null {
  return results.multiHandLandmarks?.[0] ?? null;
}

export function toAppGesture(prediction: Prediction): GestureType {
  if (!prediction.gesture || prediction.confidence < 0.8) return 'none';
  return prediction.gesture === 'palm' ? 'open_palm' : prediction.gesture;
}

export function processHandFrame(
  results: HandResult,
  predict: (landmarks: Landmark[]) => Prediction,
  stabilize: (gesture: GestureType) => GestureType | null,
): { landmarks: Landmark[] | null; rawGesture: GestureType; stableGesture: GestureType | null } {
  const landmarks = firstHand(results);
  if (!landmarks) return { landmarks: null, rawGesture: 'none', stableGesture: null };
  const rawGesture = toAppGesture(predict(landmarks));
  return { landmarks, rawGesture, stableGesture: stabilize(rawGesture) };
}
