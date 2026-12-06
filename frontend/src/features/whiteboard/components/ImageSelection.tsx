import { useRef } from "react";
import type { PointerEvent } from "react";
import type { BoardImage } from "../types/board";

type ImageSelectionProps = {
  image: BoardImage;
  zoom: number;
  onPreview: (image: BoardImage | null) => void;
  onUpdate: (image: BoardImage) => void;
  onDelete: (imageId: string) => void;
};

type ResizeAction = {
  startX: number;
  startY: number;
  image: BoardImage;
  preview: BoardImage | null;
};

const MIN_SIZE = 8;
const MAX_SIZE = 8000;


export default function ImageSelection({
  image,
  zoom,
  onPreview,
  onUpdate,
  onDelete,
}: ImageSelectionProps) {
  const resizeRef = useRef<ResizeAction | null>(null);

  const startResize = (event: PointerEvent<HTMLElement>) => {
    if (event.button !== 0) return;
    event.preventDefault();
    event.stopPropagation();
    event.currentTarget.setPointerCapture(event.pointerId);
    resizeRef.current = {
      startX: event.clientX,
      startY: event.clientY,
      image,
      preview: null,
    };
  };

  const updateResize = (event: PointerEvent<HTMLElement>) => {
    const action = resizeRef.current;
    if (!action) return;
    const deltaX = (event.clientX - action.startX) / zoom;
    const deltaY = (event.clientY - action.startY) / zoom;
    // Resize from the corner, keeping the picture's proportions.
    const ratio = action.image.height / action.image.width;
    const minWidth = Math.max(MIN_SIZE, MIN_SIZE / ratio);
    const maxWidth = Math.min(MAX_SIZE, MAX_SIZE / ratio);
    const width = Math.min(
      maxWidth,
      Math.max(minWidth, action.image.width + Math.max(deltaX, deltaY / ratio)),
    );
    action.preview = { ...action.image, width, height: width * ratio };
    onPreview(action.preview);
  };

  const finishResize = () => {
    const action = resizeRef.current;
    if (!action) return;
    resizeRef.current = null;
    if (action.preview) onUpdate(action.preview);
    onPreview(null);
  };

  return (
    <div
      className="board-image-frame"
      style={{
        left: image.x,
        top: image.y,
        width: image.width,
        height: image.height,
      }}
    >
      <button
        type="button"
        className="board-image-delete"
        aria-label="Delete image"
        title="Delete image (Del)"
        onPointerDown={(event) => event.stopPropagation()}
        onClick={() => onDelete(image.id)}
      >
        ×
      </button>
      <span
        className="board-image-resize"
        aria-hidden="true"
        onPointerDown={startResize}
        onPointerMove={updateResize}
        onPointerUp={finishResize}
        onPointerCancel={finishResize}
      />
    </div>
  );
}
