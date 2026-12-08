export type RectLike = { left: number; top: number; width: number; height: number };
export type CursorPoint = { x: number; y: number };

export function mapIndexFingerToContainer(
  indexTip: { x: number; y: number }, videoRect: RectLike, wrapRect: RectLike,
  mirrored = true,
): CursorPoint {
  const x = mirrored ? 1 - indexTip.x : indexTip.x;
  return {
    x: videoRect.left - wrapRect.left + x * videoRect.width,
    y: videoRect.top - wrapRect.top + indexTip.y * videoRect.height,
  };
}

export function smoothCursor(previous: CursorPoint | null, next: CursorPoint, alpha = 0.35): CursorPoint {
  if (!previous) return { ...next };
  return {
    x: previous.x + (next.x - previous.x) * alpha,
    y: previous.y + (next.y - previous.y) * alpha,
  };
}

export function toScreenCoordinates(local: CursorPoint, wrapRect: Pick<RectLike, 'left' | 'top'>): CursorPoint {
  return { x: wrapRect.left + local.x, y: wrapRect.top + local.y };
}

/** Walks from a hit-tested node to the nearest supported interactive ancestor. */
export function findClickableAncestor<T extends { parentElement: T | null; matches(selector: string): boolean }>(
  element: T | null,
): T | null {
  let node = element;
  while (node) {
    if (node.matches('button, .action-btn, .ctrl-btn, .indicator, .slide, .close-tutorial')) return node;
    node = node.parentElement;
  }
  return null;
}

/** Resolve the first interactive ancestor among elements returned by elementsFromPoint. */
export function findClickableFromStack<T extends { parentElement: T | null; matches(selector: string): boolean }>(elements: T[]): T | null {
  for (const element of elements) {
    const clickable = findClickableAncestor(element);
    if (clickable) return clickable;
  }
  return null;
}
