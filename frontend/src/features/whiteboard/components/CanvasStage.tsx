import { useEffect, useRef, useState } from "react";
import type { PointerEvent } from "react";
import type { Point, Stroke, Tool } from "../types/board";

type CanvasStageProps = {
  strokes: Stroke[];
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
  onZoomChange: (zoom: number) => void;
};

type Bounds = { left: number; top: number; right: number; bottom: number };
type Handle =
  | "n" | "ne" | "e" | "se" | "s" | "sw" | "w" | "nw";
type ActiveAction =
  | { type: "draw"; pointerId: number; strokeId: string }
  | { type: "move"; pointerId: number; stroke: Stroke; start: Point }
  | { type: "resize"; pointerId: number; stroke: Stroke; start: Point; handle: Handle }
  | { type: "pan"; pointerId: number; start: Point; pan: Point }
  | { type: "erase"; pointerId: number; start: Point; pan: Point };

const MIN_ZOOM = 0.2;
const MAX_ZOOM = 4;
const HANDLE_NAMES: Handle[] = ["nw", "n", "ne", "e", "se", "s", "sw", "w"];

function strokeBounds(stroke: Stroke): Bounds {
  const radius = stroke.width / 2;
  return {
    left: Math.min(...stroke.points.map((point) => point.x)) - radius,
    top: Math.min(...stroke.points.map((point) => point.y)) - radius,
    right: Math.max(...stroke.points.map((point) => point.x)) + radius,
    bottom: Math.max(...stroke.points.map((point) => point.y)) + radius,
  };
}

function handlePoints(bounds: Bounds): Record<Handle, Point> {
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
  if (lengthSquared === 0) return Math.hypot(point.x - start.x, point.y - start.y);
  const projection = Math.max(
    0,
    Math.min(1, ((point.x - start.x) * dx + (point.y - start.y) * dy) / lengthSquared),
  );
  return Math.hypot(
    point.x - (start.x + projection * dx),
    point.y - (start.y + projection * dy),
  );
}

function hitStroke(point: Point, stroke: Stroke, tolerance: number): boolean {
  const threshold = stroke.width / 2 + tolerance;
  if (stroke.points.length === 1) {
    return Math.hypot(
      point.x - stroke.points[0].x,
      point.y - stroke.points[0].y,
    ) <= threshold;
  }
  return stroke.points.some((segmentEnd, index) =>
    index > 0 &&
    distanceToSegment(point, stroke.points[index - 1], segmentEnd) <= threshold,
  );
}

function transformStroke(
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

export default function CanvasStage({
  strokes,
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
  onZoomChange,
}: CanvasStageProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const activeRef = useRef<ActiveAction | null>(null);
  const queuedPointsRef = useRef<Point[]>([]);
  const animationFrameRef = useRef<number | null>(null);
  const erasedIdsRef = useRef<Set<string>>(new Set());
  const [canvasSize, setCanvasSize] = useState({ width: 0, height: 0 });
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [previewStroke, setPreviewStroke] = useState<Stroke | null>(null);
  const [pan, setPan] = useState<Point>({ x: 0, y: 0 });

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const resizeObserver = new ResizeObserver(([entry]) => {
      setCanvasSize({
        width: entry.contentRect.width,
        height: entry.contentRect.height,
      });
    });
    resizeObserver.observe(canvas);
    return () => resizeObserver.disconnect();
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || canvasSize.width === 0 || canvasSize.height === 0) return;

    const pixelRatio = window.devicePixelRatio || 1;
    canvas.width = Math.round(canvasSize.width * pixelRatio);
    canvas.height = Math.round(canvasSize.height * pixelRatio);
    const context = canvas.getContext("2d");
    if (!context) return;
    context.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0);
    context.clearRect(0, 0, canvasSize.width, canvasSize.height);
    context.translate(pan.x, pan.y);
    context.scale(zoom, zoom);

    const displayedStrokes = previewStroke
      ? strokes.map((stroke) =>
          stroke.id === previewStroke.id ? previewStroke : stroke,
        )
      : strokes;
    for (const stroke of displayedStrokes) {
      if (stroke.points.length === 0) continue;
      context.beginPath();
      context.lineCap = "round";
      context.lineJoin = "round";
      context.strokeStyle = stroke.color;
      context.fillStyle = stroke.color;
      context.lineWidth = stroke.width;
      context.moveTo(stroke.points[0].x, stroke.points[0].y);
      for (const point of stroke.points.slice(1)) {
        context.lineTo(point.x, point.y);
      }
      context.stroke();
      if (stroke.points.length === 1) {
        context.beginPath();
        context.arc(
          stroke.points[0].x,
          stroke.points[0].y,
          stroke.width / 2,
          0,
          Math.PI * 2,
        );
        context.fill();
      }
    }

    const selected = displayedStrokes.find((stroke) => stroke.id === selectedId);
    if (selected) {
      const bounds = strokeBounds(selected);
      context.save();
      context.strokeStyle = "#8aac4b";
      context.fillStyle = "#ffffff";
      context.lineWidth = 1.25 / zoom;
      context.setLineDash([5 / zoom, 4 / zoom]);
      context.strokeRect(
        bounds.left,
        bounds.top,
        bounds.right - bounds.left,
        bounds.bottom - bounds.top,
      );
      context.setLineDash([]);
      for (const point of Object.values(handlePoints(bounds))) {
        const handleSize = 8 / zoom;
        context.fillRect(
          point.x - handleSize / 2,
          point.y - handleSize / 2,
          handleSize,
          handleSize,
        );
        context.strokeRect(
          point.x - handleSize / 2,
          point.y - handleSize / 2,
          handleSize,
          handleSize,
        );
      }
      context.restore();
    }
  }, [canvasSize, pan, previewStroke, selectedId, strokes, zoom]);

  useEffect(
    () => () => {
      if (animationFrameRef.current !== null) {
        cancelAnimationFrame(animationFrameRef.current);
      }
    },
    [],
  );

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const handleWheel = (event: WheelEvent) => {
      event.preventDefault();
      const bounds = canvas.getBoundingClientRect();
      const cursor = { x: event.clientX - bounds.left, y: event.clientY - bounds.top };
      const nextZoom = Math.min(
        MAX_ZOOM,
        Math.max(MIN_ZOOM, zoom * Math.exp(-event.deltaY * 0.001)),
      );
      const worldPoint = {
        x: (cursor.x - pan.x) / zoom,
        y: (cursor.y - pan.y) / zoom,
      };
      setPan({
        x: cursor.x - worldPoint.x * nextZoom,
        y: cursor.y - worldPoint.y * nextZoom,
      });
      onZoomChange(nextZoom);
    };
    canvas.addEventListener("wheel", handleWheel, { passive: false });
    return () => canvas.removeEventListener("wheel", handleWheel);
  }, [onZoomChange, pan, zoom]);

  const pointFromEvent = (event: PointerEvent<HTMLCanvasElement>): Point => {
    const bounds = event.currentTarget.getBoundingClientRect();
    return {
      x: (event.clientX - bounds.left - pan.x) / zoom,
      y: (event.clientY - bounds.top - pan.y) / zoom,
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
      .filter((stroke) => hitStroke(point, stroke, 10 / zoom))
      .map((stroke) => stroke.id)
      .filter((id) => !erasedIdsRef.current.has(id));
    if (erased.length > 0) {
      erased.forEach((id) => erasedIdsRef.current.add(id));
      onStrokesDelete(erased);
      if (selectedId && erased.includes(selectedId)) setSelectedId(null);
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
        pan,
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
        pan,
      };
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
      activeRef.current = {
        type: "erase",
        pointerId: event.pointerId,
        start: { x: event.clientX, y: event.clientY },
        pan,
      };
      eraseAt(point);
      return;
    }

    const selectedStroke = strokes.find((stroke) => stroke.id === selectedId);
    const handle = selectedStroke
      ? HANDLE_NAMES.find((name) => {
          const handlePoint = handlePoints(strokeBounds(selectedStroke))[name];
          return Math.hypot(
            point.x - handlePoint.x,
            point.y - handlePoint.y,
          ) <= 10 / zoom;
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
      hitStroke(point, stroke, 6 / zoom),
    );
    if (!hit) {
      setSelectedId(null);
      activeRef.current = null;
      return;
    }
    setSelectedId(hit.id);
    activeRef.current = {
      type: "move",
      pointerId: event.pointerId,
      stroke: hit,
      start: point,
    };
  };

  const handlePointerMove = (event: PointerEvent<HTMLCanvasElement>) => {
    const action = activeRef.current;
    if (!action || action.pointerId !== event.pointerId) return;
    if (action.type === "pan") {
      setPan({
        x: action.pan.x + event.clientX - action.start.x,
        y: action.pan.y + event.clientY - action.start.y,
      });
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
    if (action.type === "move") {
      const deltaX = point.x - action.start.x;
      const deltaY = point.y - action.start.y;
      setPreviewStroke({
        ...action.stroke,
        points: action.stroke.points.map((item) => ({
          x: item.x + deltaX,
          y: item.y + deltaY,
        })),
      });
      return;
    }

    const bounds = strokeBounds(action.stroke);
    const minimumSize = 6 / zoom;
    const nextBounds = { ...bounds };
    if (action.handle?.includes("w")) {
      nextBounds.left = Math.min(point.x, bounds.right - minimumSize);
    }
    if (action.handle?.includes("e")) {
      nextBounds.right = Math.max(point.x, bounds.left + minimumSize);
    }
    if (action.handle?.includes("n")) {
      nextBounds.top = Math.min(point.y, bounds.bottom - minimumSize);
    }
    if (action.handle?.includes("s")) {
      nextBounds.bottom = Math.max(point.y, bounds.top + minimumSize);
    }
    setPreviewStroke(transformStroke(action.stroke, bounds, nextBounds));
  };

  const handlePointerUp = (event: PointerEvent<HTMLCanvasElement>) => {
    const action = activeRef.current;
    if (!action || action.pointerId !== event.pointerId) return;
    if (action.type === "draw") {
      flushQueuedPoints();
      onStrokeEnd(action.strokeId);
    } else if (action.type === "move" || action.type === "resize") {
      if (previewStroke) onStrokeUpdate(previewStroke);
      setPreviewStroke(null);
    }
    activeRef.current = null;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
  };

  return (
    <canvas
      ref={canvasRef}
      className={`board-canvas board-canvas-${tool}${disabled ? " board-canvas-disabled" : ""}`}
      style={{
        backgroundSize: `${22 * zoom}px ${22 * zoom}px`,
        backgroundPosition: `${pan.x}px ${pan.y}px`,
      }}
      aria-label="Shared whiteboard drawing area"
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={handlePointerUp}
      onContextMenu={(event) => event.preventDefault()}
    />
  );
}
