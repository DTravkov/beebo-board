import { useCallback, useRef } from "react";
import type { Point, RemoteCursor } from "../types/board";

const SMOOTHING_MS = 70;
const SNAP_DISTANCE = 0.5;

type InterpolationFrame = {
  cursors: RemoteCursor[];
  moving: boolean;
};

function interpolate(
  cursors: RemoteCursor[],
  positions: Map<string, Point>,
  elapsed: number,
): InterpolationFrame {
  const activeIds = new Set(cursors.map((cursor) => cursor.id));
  for (const id of positions.keys()) {
    if (!activeIds.has(id)) positions.delete(id);
  }

  const factor = 1 - Math.exp(-elapsed / SMOOTHING_MS);
  let moving = false;
  const displayedCursors = cursors.map((cursor) => {
    const position = positions.get(cursor.id);
    if (!position) {
      positions.set(cursor.id, { x: cursor.x, y: cursor.y });
      return cursor;
    }

    const dx = cursor.x - position.x;
    const dy = cursor.y - position.y;
    if (dx * dx + dy * dy <= SNAP_DISTANCE ** 2) {
      position.x = cursor.x;
      position.y = cursor.y;
    } else {
      position.x += dx * factor;
      position.y += dy * factor;
      moving = true;
    }
    return { ...cursor, x: position.x, y: position.y };
  });

  return { cursors: displayedCursors, moving };
}

export function useRemoteCursorInterpolation(
  cursors: RemoteCursor[],
): (time: number) => InterpolationFrame {
  const cursorsRef = useRef(cursors);
  const positionsRef = useRef(new Map<string, Point>());
  const lastFrameTimeRef = useRef<number | null>(null);
  cursorsRef.current = cursors;

  return useCallback((time: number) => {
    const elapsed =
      lastFrameTimeRef.current === null
        ? 16
        : Math.min(time - lastFrameTimeRef.current, 64);
    lastFrameTimeRef.current = time;

    const frame = interpolate(
      cursorsRef.current,
      positionsRef.current,
      elapsed,
    );
    if (!frame.moving) lastFrameTimeRef.current = null;
    return frame;
  }, []);
}
