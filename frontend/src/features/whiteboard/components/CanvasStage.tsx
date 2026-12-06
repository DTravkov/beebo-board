import { useCallback, useEffect, useRef, useState } from "react";
import { useCanvasInteractions } from "../hooks/useCanvasInteractions";
import { useRemoteCursorInterpolation } from "../hooks/useRemoteCursorInterpolation";
import NoteOverlay from "./NoteOverlay";
import ImageOverlay from "./ImageOverlay";
import ImageSelection from "./ImageSelection";
import TextOverlay from "./TextOverlay";
import type {
  BoardImage,
  BoardText,
  Note,
  Point,
  RemoteCursor,
  Stroke,
  Tool,
} from "../types/board";
import {
  boundsIntersect,
  handlePoints,
  strokeBounds,
} from "../utils/canvasGeometry";
import type { Bounds } from "../utils/canvasGeometry";
import {
  asWebUrl,
  clipboardImageFile,
  clipboardText,
  fitPastedImage,
  isEditableTarget,
  loadFileImageSize,
  loadImageSize,
  pastedTextWidth,
} from "../utils/clipboard";

type CanvasStageProps = {
  strokes: Stroke[];
  notes: Note[];
  texts: BoardText[];
  images: BoardImage[];
  remoteCursors: RemoteCursor[];
  disabled: boolean;
  color: string;
  width: number;
  textSize: number;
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
  onTextCreate: (text: BoardText) => void;
  onTextUpdate: (text: BoardText) => void;
  onTextDelete: (textId: string) => void;
  onTextDiscard: (textId: string) => void;
  onImageCreate: (image: BoardImage) => void;
  onImageUpdate: (image: BoardImage) => void;
  onImageDelete: (imageId: string) => void;
  /** Uploads a pasted image file and resolves with its src. */
  onImageUpload: (file: File) => Promise<string>;
  onPasteError: (message: string) => void;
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
  texts,
  images,
  remoteCursors,
  disabled,
  color,
  width,
  textSize,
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
  onTextCreate,
  onTextUpdate,
  onTextDelete,
  onTextDiscard,
  onImageCreate,
  onImageUpdate,
  onImageDelete,
  onImageUpload,
  onPasteError,
  onZoomChange,
  onCursorMove,
  onCursorLeave,
}: CanvasStageProps) {
  const interpolateCursors = useRemoteCursorInterpolation(remoteCursors);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const notesLayerRef = useRef<HTMLDivElement>(null);
  const imagesLayerRef = useRef<HTMLDivElement>(null);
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
  const [editingTextId, setEditingTextId] = useState<string | null>(null);
  const [selectedImageId, setSelectedImageId] = useState<string | null>(null);
  // The image being moved or resized, shown before the change is sent.
  const [imagePreview, setImagePreview] = useState<BoardImage | null>(null);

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
      const { x, y } = interactions.panRef.current;
      const transform = `translate(${x}px, ${y}px) scale(${interactions.zoomRef.current})`;
      for (const layer of [imagesLayerRef.current, notesLayerRef.current]) {
        if (layer) layer.style.transform = transform;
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

  const createCanvasText = useCallback(
    (point: Point) => {
      const text: BoardText = {
        id: crypto.randomUUID(),
        x: point.x,
        y: point.y - textSize * 0.7,
        width: Math.max(160, textSize * 12),
        text: "",
        color,
        font_size: textSize,
      };
      onTextCreate(text);
      setEditingTextId(text.id);
    },
    [color, onTextCreate, textSize],
  );

  const interactions = useCanvasInteractions({
    viewportRef: stageRef,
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
    onNoteCreate: createCanvasNote,
    onTextCreate: createCanvasText,
    onImageSelect: setSelectedImageId,
    onImagePreview: setImagePreview,
    onImageUpdate,
    onZoomChange,
    onCursorMove,
    onCursorLeave,
    requestRender,
  });
  interactionsRef.current = interactions;

 
  const lastPointerRef = useRef<Point | null>(null);

 
  useEffect(() => {
    // Where pasted content goes: under the pointer, or in the middle of the view.
    const pastePoint = (): Point => {
      const size = canvasSizeRef.current;
      const screenPoint = lastPointerRef.current ?? {
        x: size.width / 2,
        y: size.height / 2,
      };
      const pan = interactions.panRef.current;
      const currentZoom = interactions.zoomRef.current;
      return {
        x: (screenPoint.x - pan.x) / currentZoom,
        y: (screenPoint.y - pan.y) / currentZoom,
      };
    };

    const createImageAt = (point: Point, natural: { width: number; height: number }, src: string) => {
      const { width, height } = fitPastedImage(natural, interactions.zoomRef.current);
      onImageCreate({
        id: crypto.randomUUID(),
        x: point.x - width / 2,
        y: point.y - height / 2,
        width,
        height,
        src,
      });
    };

    const createTextAt = (point: Point, content: string) => {
      const stage = stageRef.current;
      const fontFamily = stage ? getComputedStyle(stage).fontFamily : "sans-serif";
      onTextCreate({
        id: crypto.randomUUID(),
        x: point.x,
        y: point.y,
        width: pastedTextWidth(content, textSize, fontFamily),
        text: content,
        color,
        font_size: textSize,
      });
    };

    // A copied image or screenshot: check it decodes, upload it, then place it.
    const pasteImageFile = async (point: Point, file: File) => {
      try {
        const natural = await loadFileImageSize(file);
        const src = await onImageUpload(file);
        createImageAt(point, natural, src);
      } catch (error) {
        onPasteError(
          error instanceof Error && error.message !== "Not an image"
            ? error.message
            : "Could not read the pasted image.",
        );
      }
    };

    // A link: if it opens as an image, place the image; otherwise keep the link as text.
    const pasteLink = async (point: Point, url: string) => {
      try {
        createImageAt(point, await loadImageSize(url), url);
      } catch {
        createTextAt(point, url);
      }
    };

    const handlePaste = (event: ClipboardEvent) => {
      if (disabled || isEditableTarget(event.target)) return;
      const file = clipboardImageFile(event.clipboardData);
      const content = clipboardText(event.clipboardData);
      if (!file && content.trim() === "") return;
      event.preventDefault();

      const point = pastePoint();
      if (file) {
        void pasteImageFile(point, file);
        return;
      }
      const url = asWebUrl(content);
      if (url) {
        void pasteLink(point, url);
        return;
      }
      createTextAt(point, content);
    };
    document.addEventListener("paste", handlePaste);
    return () => document.removeEventListener("paste", handlePaste);
  }, [
    color,
    disabled,
    interactions.panRef,
    interactions.zoomRef,
    onImageCreate,
    onImageUpload,
    onPasteError,
    onTextCreate,
    textSize,
  ]);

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
  }, [notes, texts, images, remoteCursors, requestRender]);

  const selectedImage =
    tool === "select" && !disabled
      ? images.find((image) => image.id === selectedImageId)
      : undefined;
  const shownImage = (image: BoardImage) =>
    imagePreview?.id === image.id ? imagePreview : image;

  useEffect(() => {
    if (!selectedImage) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Delete" && event.key !== "Backspace") return;
      if (isEditableTarget(event.target)) return;
      event.preventDefault();
      onImageDelete(selectedImage.id);
      setSelectedImageId(null);
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [onImageDelete, selectedImage]);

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
    <div
      className="canvas-stage"
      ref={stageRef}
      onPointerMove={(event) => {
        const bounds = event.currentTarget.getBoundingClientRect();
        lastPointerRef.current = {
          x: event.clientX - bounds.left,
          y: event.clientY - bounds.top,
        };
      }}
      onPointerLeave={() => {
        lastPointerRef.current = null;
      }}
    >
      <div className="images-layer" ref={imagesLayerRef}>
        {images.map((image) => (
          <ImageOverlay key={image.id} image={shownImage(image)} />
        ))}
      </div>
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
        className={`notes-layer${disabled ? " notes-layer-disabled" : ""}${
          tool === "draw" || tool === "eraser" || tool === "pan"
            ? " notes-layer-passive"
            : ""
        }`}
        ref={notesLayerRef}
      >
        {selectedImage && (
          <ImageSelection
            image={shownImage(selectedImage)}
            zoom={zoom}
            onPreview={setImagePreview}
            onUpdate={onImageUpdate}
            onDelete={(imageId) => {
              onImageDelete(imageId);
              setSelectedImageId(null);
            }}
          />
        )}
        {texts.map((text) => (
          <TextOverlay
            key={text.id}
            text={text}
            zoom={zoom}
            autoFocus={editingTextId === text.id}
            onUpdate={onTextUpdate}
            onDelete={onTextDelete}
            onDiscard={onTextDiscard}
          />
        ))}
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
