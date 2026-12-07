import { useEffect, useRef } from "react";
import type { MutableRefObject, PointerEvent } from "react";
import {
  HANDLE_NAMES,
  handlePoints,
  hitStroke,
  strokeBounds,
  transformStroke,
} from "../utils/canvasGeometry";
import type { Handle } from "../utils/canvasGeometry";
import type { BoardImage, Point, Stroke, Tool } from "../types/board";

type ActiveAction =
  | { type: "draw"; pointerId: number; strokeId: string }
  | { type: "move"; pointerId: number; stroke: Stroke; start: Point }
  | { type: "resize"; pointerId: number; stroke: Stroke; start: Point; handle: Handle }
  | { type: "pan"; pointerId: number; start: Point; pan: Point }
  | { type: "erase"; pointerId: number }
  | { type: "image-move"; pointerId: number; image: BoardImage; start: Point };

type ViewportRef = { current: HTMLElement | null };

type UseCanvasInteractionsOptions = {
  viewportRef: ViewportRef;
  strokes: Stroke[];
  images: BoardImage[];
  disabled: boolean;
  color: string;
  width: number;
  zoom: number;
  tool: Tool;
  onStrokeStart: (stroke: Stroke) => void;
  onStrokePoints: (strokeId: string, points: Point[]) => void;
  onStrokeEnd: (strokeId: string) => void;
  onStrokeUpdate: (stroke: Stroke) => void;
  onStrokesDelete: (strokeIds: string[]) => void;
  onEraseStart: () => void;
  onEraseEnd: () => void;
  onNoteCreate: (point: Point) => void;
  onTextCreate: (point: Point) => void;
  onImageSelect: (imageId: string | null) => void;
  onImagePreview: (image: BoardImage | null) => void;
  onImageUpdate: (image: BoardImage) => void;
  onZoomChange: (zoom: number) => void;
  onCursorMove: (point: Point) => void;
  onCursorLeave: () => void;
  requestRender: () => void;
};

export type CanvasInteractions = {
  zoomRef: MutableRefObject<number>;
  panRef: MutableRefObject<Point>;
  selectedIdRef: MutableRefObject<string | null>;
  previewStrokeRef: MutableRefObject<Stroke | null>;
  handlePointerDown: (event: PointerEvent<HTMLCanvasElement>) => void;
  handlePointerMove: (event: PointerEvent<HTMLCanvasElement>) => void;
  handlePointerUp: (event: PointerEvent<HTMLCanvasElement>) => void;
  handlePointerLeave: () => void;
};

const MIN_ZOOM = 0.2;
const MAX_ZOOM = 4;

export function useCanvasInteractions({
  viewportRef,
  strokes,
  images,
  disabled,
  color,
  width,
  zoom,
  tool,
  onStrokeStart,
  onStrokePoints,
  onStrokeEnd,
  onStrokeUpdate,
  onStrokesDelete,
  onEraseStart,
  onEraseEnd,
  onNoteCreate,
  onTextCreate,
  onImageSelect,
  onImagePreview,
  onImageUpdate,
  onZoomChange,
  onCursorMove,
  onCursorLeave,
  requestRender,
}: UseCanvasInteractionsOptions): CanvasInteractions {
  const activeRef = useRef<ActiveAction | null>(null);
  const queuedPointsRef = useRef<Point[]>([]);
  const animationFrameRef = useRef<number | null>(null);
  const erasedIdsRef = useRef<Set<string>>(new Set());
  const zoomRef = useRef(zoom);
  const panRef = useRef<Point>({ x: 0, y: 0 });
  const selectedIdRef = useRef<string | null>(null);
  const previewStrokeRef = useRef<Stroke | null>(null);
  const previewImageRef = useRef<BoardImage | null>(null);
  zoomRef.current = zoom;

  useEffect(() => {
    const viewport = viewportRef.current;
    if (!viewport) return;
    const handleWheel = (event: WheelEvent) => {
      event.preventDefault();
      const bounds = viewport.getBoundingClientRect();
      const cursor = {
        x: event.clientX - bounds.left,
        y: event.clientY - bounds.top,
      };
      const currentZoom = zoomRef.current;
      const currentPan = panRef.current;
      const nextZoom = Math.min(
        MAX_ZOOM,
        Math.max(MIN_ZOOM, currentZoom * Math.exp(-event.deltaY * 0.001)),
      );
      const worldPoint = {
        x: (cursor.x - currentPan.x) / currentZoom,
        y: (cursor.y - currentPan.y) / currentZoom,
      };
      panRef.current = {
        x: cursor.x - worldPoint.x * nextZoom,
        y: cursor.y - worldPoint.y * nextZoom,
      };
      zoomRef.current = nextZoom;
      requestRender();
      onZoomChange(nextZoom);
    };
    viewport.addEventListener("wheel", handleWheel, { passive: false });
    return () => viewport.removeEventListener("wheel", handleWheel);
  }, [onZoomChange, requestRender, viewportRef]);

  useEffect(
    () => () => {
      if (animationFrameRef.current !== null) {
        cancelAnimationFrame(animationFrameRef.current);
      }
    },
    [],
  );

  const pointFromEvent = (event: PointerEvent<HTMLCanvasElement>): Point => {
    const bounds = event.currentTarget.getBoundingClientRect();
    const pan = panRef.current;
    const currentZoom = zoomRef.current;
    return {
      x: (event.clientX - bounds.left - pan.x) / currentZoom,
      y: (event.clientY - bounds.top - pan.y) / currentZoom,
    };
  };

  const flushQueuedPoints = () => {
    if (animationFrameRef.current !== null) {
      cancelAnimationFrame(animationFrameRef.current);
      animationFrameRef.current = null;
    }
    const action = activeRef.current;
    const points = queuedPointsRef.current.splice(0);
    if (action?.type === "draw" && points.length > 0) {
      onStrokePoints(action.strokeId, points);
    }
  };

  const eraseAt = (point: Point) => {
    const erased = strokes
      .filter((stroke) =>
        hitStroke(point, stroke, 10 / zoomRef.current),
      )
      .map((stroke) => stroke.id)
      .filter((id) => !erasedIdsRef.current.has(id));
    if (erased.length === 0) return;
    erased.forEach((id) => erasedIdsRef.current.add(id));
    onStrokesDelete(erased);
    if (
      selectedIdRef.current &&
      erased.includes(selectedIdRef.current)
    ) {
      selectedIdRef.current = null;
      requestRender();
    }
  };

  const handlePointerDown = (event: PointerEvent<HTMLCanvasElement>) => {
    if (event.button === 1) {
      event.preventDefault();
      event.currentTarget.setPointerCapture(event.pointerId);
      activeRef.current = {
        type: "pan",
        pointerId: event.pointerId,
        start: { x: event.clientX, y: event.clientY },
        pan: panRef.current,
      };
      return;
    }
    if (disabled || event.button !== 0) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    const point = pointFromEvent(event);

    if (tool === "pan") {
      activeRef.current = {
        type: "pan",
        pointerId: event.pointerId,
        start: { x: event.clientX, y: event.clientY },
        pan: panRef.current,
      };
      return;
    }
    if (tool === "note") {
      onNoteCreate(point);
      return;
    }
    if (tool === "text") {
      // Keep the browser from moving focus to the canvas, away from the new box.
      event.preventDefault();
      onTextCreate(point);
      return;
    }
    if (tool === "draw") {
      const strokeId = crypto.randomUUID();
      activeRef.current = { type: "draw", pointerId: event.pointerId, strokeId };
      onStrokeStart({
        id: strokeId,
        color,
        width,
        points: [point],
      });
      return;
    }
    if (tool === "eraser") {
      erasedIdsRef.current.clear();
      activeRef.current = { type: "erase", pointerId: event.pointerId };
      onEraseStart();
      eraseAt(point);
      return;
    }

    const selectedStroke = strokes.find(
      (stroke) => stroke.id === selectedIdRef.current,
    );
    const handle = selectedStroke
      ? HANDLE_NAMES.find((name) => {
          const handlePoint = handlePoints(strokeBounds(selectedStroke))[name];
          return (
            Math.hypot(
              point.x - handlePoint.x,
              point.y - handlePoint.y,
            ) <= 10 / zoomRef.current
          );
        })
      : undefined;
    if (selectedStroke && handle) {
      activeRef.current = {
        type: "resize",
        pointerId: event.pointerId,
        stroke: selectedStroke,
        start: point,
        handle,
      };
      return;
    }

    const hit = [...strokes].reverse().find((stroke) =>
      hitStroke(point, stroke, 6 / zoomRef.current),
    );
    if (!hit) {
      selectedIdRef.current = null;
      activeRef.current = null;
      requestRender();
      // Images lie under the canvas, so the canvas picks them: the last one is on top.
      const image = [...images].reverse().find(
        (item) =>
          point.x >= item.x &&
          point.x <= item.x + item.width &&
          point.y >= item.y &&
          point.y <= item.y + item.height,
      );
      onImageSelect(image?.id ?? null);
      if (image) {
        activeRef.current = {
          type: "image-move",
          pointerId: event.pointerId,
          image,
          start: point,
        };
      }
      return;
    }
    onImageSelect(null);
    selectedIdRef.current = hit.id;
    activeRef.current = {
      type: "move",
      pointerId: event.pointerId,
      stroke: hit,
      start: point,
    };
    requestRender();
  };

  const handlePointerMove = (event: PointerEvent<HTMLCanvasElement>) => {
    const action = activeRef.current;
    if (action && action.pointerId !== event.pointerId) return;
    if (action?.type === "pan") {
      panRef.current = {
        x: action.pan.x + event.clientX - action.start.x,
        y: action.pan.y + event.clientY - action.start.y,
      };
      requestRender();
    }
    onCursorMove(pointFromEvent(event));
    if (!action) return;
    if (action.type === "pan") {
      return;
    }
    if (action.type === "erase") {
      if (event.buttons !== 0) eraseAt(pointFromEvent(event));
      return;
    }
    if (action.type === "draw") {
      if (event.buttons === 0) return;
      queuedPointsRef.current.push(pointFromEvent(event));
      if (animationFrameRef.current === null) {
        animationFrameRef.current = requestAnimationFrame(() => {
          animationFrameRef.current = null;
          const points = queuedPointsRef.current.splice(0);
          if (points.length > 0) onStrokePoints(action.strokeId, points);
        });
      }
      return;
    }

    const point = pointFromEvent(event);
    if (action.type === "image-move") {
      previewImageRef.current = {
        ...action.image,
        x: action.image.x + point.x - action.start.x,
        y: action.image.y + point.y - action.start.y,
      };
      onImagePreview(previewImageRef.current);
      return;
    }
    if (action.type === "move") {
      const deltaX = point.x - action.start.x;
      const deltaY = point.y - action.start.y;
      previewStrokeRef.current = {
        ...action.stroke,
        points: action.stroke.points.map((item) => ({
          x: item.x + deltaX,
          y: item.y + deltaY,
        })),
      };
      requestRender();
      return;
    }

    const bounds = strokeBounds(action.stroke);
    const minimumSize = 6 / zoomRef.current;
    const nextBounds = { ...bounds };
    if (action.handle.includes("w")) {
      nextBounds.left = Math.min(point.x, bounds.right - minimumSize);
    }
    if (action.handle.includes("e")) {
      nextBounds.right = Math.max(point.x, bounds.left + minimumSize);
    }
    if (action.handle.includes("n")) {
      nextBounds.top = Math.min(point.y, bounds.bottom - minimumSize);
    }
    if (action.handle.includes("s")) {
      nextBounds.bottom = Math.max(point.y, bounds.top + minimumSize);
    }
    previewStrokeRef.current = transformStroke(
      action.stroke,
      bounds,
      nextBounds,
    );
    requestRender();
  };

  const handlePointerUp = (event: PointerEvent<HTMLCanvasElement>) => {
    const action = activeRef.current;
    if (!action || action.pointerId !== event.pointerId) return;
    if (action.type === "draw") {
      flushQueuedPoints();
      onStrokeEnd(action.strokeId);
    } else if (action.type === "erase") {
      onEraseEnd();
    } else if (action.type === "move" || action.type === "resize") {
      const previewStroke = previewStrokeRef.current;
      if (previewStroke) onStrokeUpdate(previewStroke);
      previewStrokeRef.current = null;
      requestRender();
    } else if (action.type === "image-move") {
      const previewImage = previewImageRef.current;
      if (previewImage) onImageUpdate(previewImage);
      previewImageRef.current = null;
      onImagePreview(null);
    }
    activeRef.current = null;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
  };

  const handlePointerLeave = () => onCursorLeave();

  return {
    zoomRef,
    panRef,
    selectedIdRef,
    previewStrokeRef,
    handlePointerDown,
    handlePointerMove,
    handlePointerUp,
    handlePointerLeave,
  };
}
