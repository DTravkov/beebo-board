import { useCallback, useEffect, useRef, useState } from "react";
import { useCanvasInteractions } from "../hooks/useCanvasInteractions";
import type { Point, Stroke, Tool } from "../types/board";
import {
  boundsIntersect,
  handlePoints,
  strokeBounds,
} from "../utils/canvasGeometry";
import type { Bounds } from "../utils/canvasGeometry";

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

type CanvasSize = { width: number; height: number };
type CachedStroke = { stroke: Stroke; path: Path2D; bounds: Bounds };

function createStrokePath(stroke: Stroke): Path2D {
  const path = new Path2D();
  if (stroke.points.length > 0) {
    path.moveTo(stroke.points[0].x, stroke.points[0].y);
    for (const point of stroke.points.slice(1)) {
      path.lineTo(point.x, point.y);
    }
  }
  return path;
}

function canAppendPoints(previous: Stroke, next: Stroke): boolean {
  const previousLength = previous.points.length;
  return (
    previous.color === next.color &&
    previous.width === next.width &&
    previousLength > 0 &&
    next.points.length > previousLength &&
    previous.points[0] === next.points[0] &&
    previous.points[previousLength - 1] === next.points[previousLength - 1]
  );
}

function updateStrokeCache(
  strokes: Stroke[],
  previousCache: Map<string, CachedStroke>,
): Map<string, CachedStroke> {
  const nextCache = new Map<string, CachedStroke>();
  for (const stroke of strokes) {
    const previous = previousCache.get(stroke.id);
    if (previous?.stroke === stroke) {
      nextCache.set(stroke.id, previous);
      continue;
    }

    if (previous && canAppendPoints(previous.stroke, stroke)) {
      const path = new Path2D(previous.path);
      for (const point of stroke.points.slice(previous.stroke.points.length)) {
        path.lineTo(point.x, point.y);
      }
      nextCache.set(stroke.id, {
        stroke,
        path,
        bounds: strokeBounds(stroke),
      });
      continue;
    }

    nextCache.set(stroke.id, {
      stroke,
      path: createStrokePath(stroke),
      bounds: strokeBounds(stroke),
    });
  }
  return nextCache;
}

function drawStroke(
  context: CanvasRenderingContext2D,
  stroke: Stroke,
  path: Path2D,
): void {
  if (stroke.points.length === 0) return;
  context.lineCap = "round";
  context.lineJoin = "round";
  context.strokeStyle = stroke.color;
  context.fillStyle = stroke.color;
  context.lineWidth = stroke.width;
  context.stroke(path);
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

function drawScene(
  canvas: HTMLCanvasElement,
  canvasSize: CanvasSize,
  strokes: Stroke[],
  cache: Map<string, CachedStroke>,
  zoom: number,
  pan: Point,
  selectedId: string | null,
  previewStroke: Stroke | null,
): void {
  canvas.style.backgroundSize = `${22 * zoom}px ${22 * zoom}px`;
  canvas.style.backgroundPosition = `${pan.x}px ${pan.y}px`;

  const pixelRatio = window.devicePixelRatio || 1;
  const context = canvas.getContext("2d");
  if (!context) return;
  context.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0);
  context.clearRect(0, 0, canvasSize.width, canvasSize.height);
  context.translate(pan.x, pan.y);
  context.scale(zoom, zoom);

  const viewportBounds = {
    left: -pan.x / zoom,
    top: -pan.y / zoom,
    right: (canvasSize.width - pan.x) / zoom,
    bottom: (canvasSize.height - pan.y) / zoom,
  };
  for (const stroke of strokes) {
    const isPreview = previewStroke?.id === stroke.id;
    const displayedStroke = isPreview ? previewStroke : stroke;
    const cached = cache.get(stroke.id);
    if (!cached) continue;
    const bounds = isPreview ? strokeBounds(displayedStroke) : cached.bounds;
    if (!boundsIntersect(bounds, viewportBounds)) continue;
    drawStroke(
      context,
      displayedStroke,
      isPreview ? createStrokePath(displayedStroke) : cached.path,
    );
  }

  const selectedStroke =
    previewStroke?.id === selectedId
      ? previewStroke
      : strokes.find((stroke) => stroke.id === selectedId);
  if (!selectedStroke) return;

  const bounds = strokeBounds(selectedStroke);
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
  const renderFrameRef = useRef<number | null>(null);
  const strokeCacheRef = useRef<Map<string, CachedStroke>>(new Map());
  const canvasSizeRef = useRef<CanvasSize>({ width: 0, height: 0 });
  const strokesRef = useRef(strokes);
  const zoomRef = useRef(zoom);
  const interactionsRef = useRef<ReturnType<typeof useCanvasInteractions> | null>(
    null,
  );
  const [canvasSize, setCanvasSize] = useState<CanvasSize>({
    width: 0,
    height: 0,
  });

  canvasSizeRef.current = canvasSize;
  strokesRef.current = strokes;
  zoomRef.current = zoom;

  const requestRender = useCallback(() => {
    if (renderFrameRef.current !== null) return;
    renderFrameRef.current = requestAnimationFrame(() => {
      renderFrameRef.current = null;
      const canvas = canvasRef.current;
      const interactions = interactionsRef.current;
      const size = canvasSizeRef.current;
      if (!canvas || !interactions || size.width === 0 || size.height === 0) {
        return;
      }
      drawScene(
        canvas,
        size,
        strokesRef.current,
        strokeCacheRef.current,
        zoomRef.current,
        interactions.panRef.current,
        interactions.selectedIdRef.current,
        interactions.previewStrokeRef.current,
      );
    });
  }, []);

  const interactions = useCanvasInteractions({
    canvasRef,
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
    requestRender,
  });
  interactionsRef.current = interactions;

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
    requestRender();
  }, [canvasSize, requestRender]);

  useEffect(() => {
    strokeCacheRef.current = updateStrokeCache(strokes, strokeCacheRef.current);
    requestRender();
  }, [requestRender, strokes]);

  useEffect(() => {
    requestRender();
  }, [requestRender, zoom]);

  useEffect(
    () => () => {
      if (renderFrameRef.current !== null) {
        cancelAnimationFrame(renderFrameRef.current);
        renderFrameRef.current = null;
      }
    },
    [],
  );

  return (
    <canvas
      ref={canvasRef}
      className={`board-canvas board-canvas-${tool}${disabled ? " board-canvas-disabled" : ""}`}
      aria-label="Shared whiteboard drawing area"
      onPointerDown={interactions.handlePointerDown}
      onPointerMove={interactions.handlePointerMove}
      onPointerUp={interactions.handlePointerUp}
      onPointerCancel={interactions.handlePointerUp}
      onContextMenu={(event) => event.preventDefault()}
    />
  );
}
