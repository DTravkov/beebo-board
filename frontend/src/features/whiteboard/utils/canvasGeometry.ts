import type { Point, Stroke } from "../types/board";

export type Bounds = {
  left: number;
  top: number;
  right: number;
  bottom: number;
};

export type Handle = "n" | "ne" | "e" | "se" | "s" | "sw" | "w" | "nw";

export const HANDLE_NAMES: Handle[] = [
  "nw",
  "n",
  "ne",
  "e",
  "se",
  "s",
  "sw",
  "w",
];

export function strokeBounds(stroke: Stroke): Bounds {
  const radius = stroke.width / 2;
  return {
    left: Math.min(...stroke.points.map((point) => point.x)) - radius,
    top: Math.min(...stroke.points.map((point) => point.y)) - radius,
    right: Math.max(...stroke.points.map((point) => point.x)) + radius,
    bottom: Math.max(...stroke.points.map((point) => point.y)) + radius,
  };
}

export function handlePoints(bounds: Bounds): Record<Handle, Point> {
  const middleX = (bounds.left + bounds.right) / 2;
  const middleY = (bounds.top + bounds.bottom) / 2;
  return {
    nw: { x: bounds.left, y: bounds.top },
    n: { x: middleX, y: bounds.top },
    ne: { x: bounds.right, y: bounds.top },
    e: { x: bounds.right, y: middleY },
    se: { x: bounds.right, y: bounds.bottom },
    s: { x: middleX, y: bounds.bottom },
    sw: { x: bounds.left, y: bounds.bottom },
    w: { x: bounds.left, y: middleY },
  };
}

function distanceToSegment(point: Point, start: Point, end: Point): number {
  const dx = end.x - start.x;
  const dy = end.y - start.y;
  const lengthSquared = dx * dx + dy * dy;
  if (lengthSquared === 0) {
    return Math.hypot(point.x - start.x, point.y - start.y);
  }
  const projection = Math.max(
    0,
    Math.min(
      1,
      ((point.x - start.x) * dx + (point.y - start.y) * dy) / lengthSquared,
    ),
  );
  return Math.hypot(
    point.x - (start.x + projection * dx),
    point.y - (start.y + projection * dy),
  );
}

export function hitStroke(
  point: Point,
  stroke: Stroke,
  tolerance: number,
): boolean {
  const threshold = stroke.width / 2 + tolerance;
  if (stroke.points.length === 1) {
    return (
      Math.hypot(
        point.x - stroke.points[0].x,
        point.y - stroke.points[0].y,
      ) <= threshold
    );
  }
  return stroke.points.some(
    (segmentEnd, index) =>
      index > 0 &&
      distanceToSegment(point, stroke.points[index - 1], segmentEnd) <=
        threshold,
  );
}

export function transformStroke(
  stroke: Stroke,
  initialBounds: Bounds,
  nextBounds: Bounds,
): Stroke {
  const sourceWidth = Math.max(initialBounds.right - initialBounds.left, 1);
  const sourceHeight = Math.max(initialBounds.bottom - initialBounds.top, 1);
  const scaleX = (nextBounds.right - nextBounds.left) / sourceWidth;
  const scaleY = (nextBounds.bottom - nextBounds.top) / sourceHeight;
  return {
    ...stroke,
    points: stroke.points.map((point) => ({
      x: nextBounds.left + (point.x - initialBounds.left) * scaleX,
      y: nextBounds.top + (point.y - initialBounds.top) * scaleY,
    })),
  };
}

export function boundsIntersect(first: Bounds, second: Bounds): boolean {
  return (
    first.left <= second.right &&
    first.right >= second.left &&
    first.top <= second.bottom &&
    first.bottom >= second.top
  );
}
