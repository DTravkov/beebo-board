import { useCallback, useEffect, useRef, useState } from "react";
import { useCanvasInteractions } from "../hooks/useCanvasInteractions";
import { useRemoteCursorInterpolation } from "../hooks/useRemoteCursorInterpolation";
import NoteOverlay from "./NoteOverlay";
import type { Note, Point, RemoteCursor, Stroke, Tool } from "../types/board";
import {
  boundsIntersect,
  handlePoints,
  strokeBounds,
} from "../utils/canvasGeometry";
import type { Bounds } from "../utils/canvasGeometry";

type CanvasStageProps = {
  strokes: Stroke[];
  notes: Note[];
  remoteCursors: RemoteCursor[];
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
  onNoteCreate: (note: Note) => void;
  onNoteUpdate: (note: Note) => void;
  onNoteDelete: (noteId: string) => void;
  onZoomChange: (zoom: number) => void;
  onCursorMove: (point: Point) => void;
  onCursorLeave: () => void;
};

type CanvasSize = { width: number; height: number };
type CachedStroke = { stroke: Stroke; path: Path2D; bounds: Bounds };

const CURSOR_COLORS = [
  "#c44f45",
  "#426fa8",
  "#8b5aa6",
  "#36836d",
  "#b0772e",
  "#bd4f82",
];
function cursorColor(id: string): string {
  let hash = 0;
  for (const character of id) {
    hash = (hash * 31 + character.charCodeAt(0)) >>> 0;
  }
  return CURSOR_COLORS[hash % CURSOR_COLORS.length];
}

function drawRemoteCursor(
  context: CanvasRenderingContext2D,
  cursor: RemoteCursor,
  zoom: number,
): void {
  const inverseZoom = 1 / zoom;
  const color = cursorColor(cursor.id);
  context.save();
  context.beginPath();
  context.moveTo(cursor.x, cursor.y);
  context.lineTo(cursor.x + 2 * inverseZoom, cursor.y + 17 * inverseZoom);
  context.lineTo(cursor.x + 6 * inverseZoom, cursor.y + 13 * inverseZoom);
  context.lineTo(cursor.x + 10 * inverseZoom, cursor.y + 22 * inverseZoom);
  context.lineTo(cursor.x + 14 * inverseZoom, cursor.y + 20 * inverseZoom);
  context.lineTo(cursor.x + 9 * inverseZoom, cursor.y + 12 * inverseZoom);
  context.lineTo(cursor.x + 16 * inverseZoom, cursor.y + 12 * inverseZoom);
  context.closePath();
  context.fillStyle = color;
  context.strokeStyle = "#ffffff";
  context.lineWidth = 1.5 * inverseZoom;
  context.fill();
  context.stroke();

  context.font = `600 ${11 * inverseZoom}px system-ui, sans-serif`;
  const labelX = cursor.x + 15 * inverseZoom;
  const labelY = cursor.y + 25 * inverseZoom;
  const labelPadding = 4 * inverseZoom;
  const labelHeight = 17 * inverseZoom;
  const labelWidth = context.measureText(cursor.name).width + labelPadding * 2;
  context.fillStyle = color;
  context.fillRect(labelX, labelY, labelWidth, labelHeight);
  context.fillStyle = "#ffffff";
  context.textBaseline = "middle";
  context.fillText(
    cursor.name,
    labelX + labelPadding,
    labelY + labelHeight / 2,
  );
  context.restore();
}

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
  remoteCursors: RemoteCursor[],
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
  if (selectedStroke) {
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

  for (const cursor of remoteCursors) {
    if (
      cursor.x >= viewportBounds.left &&
      cursor.x <= viewportBounds.right &&
      cursor.y >= viewportBounds.top &&
      cursor.y <= viewportBounds.bottom
    ) {
      drawRemoteCursor(context, cursor, zoom);
    }
  }
}

export default function CanvasStage({
  strokes,
  notes,
  remoteCursors,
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
  onNoteUpdate,
  onNoteDelete,
  onZoomChange,
  onCursorMove,
  onCursorLeave,
}: CanvasStageProps) {
  const interpolateCursors = useRemoteCursorInterpolation(remoteCursors);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const notesLayerRef = useRef<HTMLDivElement>(null);
  const renderFrameRef = useRef<number | null>(null);
  const strokeCacheRef = useRef<Map<string, CachedStroke>>(new Map());
  const canvasSizeRef = useRef<CanvasSize>({ width: 0, height: 0 });
  const strokesRef = useRef(strokes);
  const interactionsRef = useRef<ReturnType<typeof useCanvasInteractions> | null>(
    null,
  );
  const [canvasSize, setCanvasSize] = useState<CanvasSize>({
    width: 0,
    height: 0,
  });
  const [editingNoteId, setEditingNoteId] = useState<string | null>(null);

  canvasSizeRef.current = canvasSize;
  strokesRef.current = strokes;

  const requestRender = useCallback(() => {
    if (renderFrameRef.current !== null) return;
    const render = (time: number) => {
      renderFrameRef.current = null;
      const canvas = canvasRef.current;
      const interactions = interactionsRef.current;
      const size = canvasSizeRef.current;
      if (!canvas || !interactions || size.width === 0 || size.height === 0) {
        return;
      }

      const { cursors: displayedCursors, moving } = interpolateCursors(time);

      drawScene(
        canvas,
        size,
        strokesRef.current,
        strokeCacheRef.current,
        interactions.zoomRef.current,
        interactions.panRef.current,
        interactions.selectedIdRef.current,
        interactions.previewStrokeRef.current,
        displayedCursors,
      );
      const notesLayer = notesLayerRef.current;
      if (notesLayer) {
        const { x, y } = interactions.panRef.current;
        notesLayer.style.transform = `translate(${x}px, ${y}px) scale(${interactions.zoomRef.current})`;
      }
      if (moving) renderFrameRef.current = requestAnimationFrame(render);
    };
    renderFrameRef.current = requestAnimationFrame(render);
  }, []);

  const createCanvasNote = useCallback(
    (point: Point) => {
      const note: Note = {
        id: crypto.randomUUID(),
        x: point.x,
        y: point.y,
        width: 220,
        height: 160,
        text: "",
        color: "#fff3b0",
      };
      onNoteCreate(note);
      setEditingNoteId(note.id);
    },
    [onNoteCreate],
  );

  const interactions = useCanvasInteractions({
    viewportRef: stageRef,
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
    onEraseStart,
    onEraseEnd,
    onNoteCreate: createCanvasNote,
    onZoomChange,
    onCursorMove,
    onCursorLeave,
    requestRender,
  });
  interactionsRef.current = interactions;

  useEffect(() => {
    const stage = stageRef.current;
    if (!stage) return;
    const resizeObserver = new ResizeObserver(([entry]) => {
      setCanvasSize({
        width: entry.contentRect.width,
        height: entry.contentRect.height,
      });
    });
    resizeObserver.observe(stage);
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

  useEffect(() => {
    requestRender();
  }, [notes, remoteCursors, requestRender]);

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
    <div className="canvas-stage" ref={stageRef}>
      <canvas
        ref={canvasRef}
        className={`board-canvas board-canvas-${tool}${disabled ? " board-canvas-disabled" : ""}`}
        aria-label="Shared whiteboard drawing area"
        onPointerDown={interactions.handlePointerDown}
        onPointerMove={interactions.handlePointerMove}
        onPointerUp={interactions.handlePointerUp}
        onPointerCancel={interactions.handlePointerUp}
        onPointerLeave={interactions.handlePointerLeave}
        onContextMenu={(event) => event.preventDefault()}
      />
      <div
        className={`notes-layer${disabled ? " notes-layer-disabled" : ""}`}
        ref={notesLayerRef}
      >
        {notes.map((note) => (
          <NoteOverlay
            key={note.id}
            note={note}
            zoom={zoom}
            autoFocus={editingNoteId === note.id}
            onUpdate={onNoteUpdate}
            onDelete={onNoteDelete}
          />
        ))}
      </div>
    </div>
  );
}
