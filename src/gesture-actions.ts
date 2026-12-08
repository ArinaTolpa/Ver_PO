import type { GestureType } from './types';

export type GestureActionHandlers = Partial<Record<GestureType, () => void>>;

/** Dispatches only confirmed actionable gestures; 'none' and index tracking are non-actions. */
export function dispatchGestureAction(gesture: GestureType | null, handlers: GestureActionHandlers): boolean {
  if (!gesture || gesture === 'none' || gesture === 'index_point') return false;
  const handler = handlers[gesture];
  if (!handler) return false;
  handler();
  return true;
}
