import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { PointerEvent } from "react";
import type { BoardText } from "../types/board";

type TextOverlayProps = {
  text: BoardText;
  zoom: number;
  autoFocus: boolean;
  onUpdate: (text: BoardText) => void;
  onDelete: (textId: string) => void;
  onDiscard: (textId: string) => void;
};

type TransformAction = {
  mode: "move" | "resize";
  startX: number;
  startY: number;
  text: BoardText;
};

const MIN_WIDTH = 40;
const MAX_WIDTH = 4000;

function isSameText(first: BoardText, second: BoardText): boolean {
  return (
    first.x === second.x &&
    first.y === second.y &&
    first.width === second.width &&
    first.text === second.text &&
    first.color === second.color &&
    first.font_size === second.font_size
  );
}

export default function TextOverlay({
  text,
  zoom,
  autoFocus,
  onUpdate,
  onDelete,
  onDiscard,
}: TextOverlayProps) {
  const [draft, setDraft] = useState(text);
  const transformRef = useRef<TransformAction | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => setDraft(text), [text]);

  useEffect(() => {
    if (!autoFocus) return;
    const frame = requestAnimationFrame(() => textareaRef.current?.focus());
    return () => cancelAnimationFrame(frame);
  }, [autoFocus]);

  useLayoutEffect(() => {
    const textarea = textareaRef.current;
    if (!textarea) return;
    textarea.style.height = "auto";
    textarea.style.height = `${textarea.scrollHeight}px`;
  }, [draft.text, draft.width, draft.font_size]);

  const commit = (next: BoardText) => {
    if (next.text.trim() === "") {
      onDiscard(next.id);
      return;
    }
    if (!isSameText(text, next)) onUpdate(next);
  };

  const startTransform = (
    event: PointerEvent<HTMLElement>,
    mode: TransformAction["mode"],
  ) => {
    event.preventDefault();
    event.stopPropagation();
    event.currentTarget.setPointerCapture(event.pointerId);
    transformRef.current = {
      mode,
      startX: event.clientX,
      startY: event.clientY,
      text: draft,
    };
  };

  const updateTransform = (event: PointerEvent<HTMLElement>) => {
    const action = transformRef.current;
    if (!action) return;
    const deltaX = (event.clientX - action.startX) / zoom;
    const deltaY = (event.clientY - action.startY) / zoom;
    setDraft(
      action.mode === "move"
        ? { ...action.text, x: action.text.x + deltaX, y: action.text.y + deltaY }
        : {
            ...action.text,
            width: Math.max(
              MIN_WIDTH,
              Math.min(MAX_WIDTH, action.text.width + deltaX),
            ),
          },
    );
  };

  const finishTransform = () => {
    if (!transformRef.current) return;
    transformRef.current = null;
    if (document.activeElement === textareaRef.current) {
      if (draft.text.trim() !== "" && !isSameText(text, draft)) onUpdate(draft);
      return;
    }
    commit(draft);
  };

  return (
    <div
      className="board-text"
      style={{ left: draft.x, top: draft.y, width: draft.width }}
      aria-label="Whiteboard text"
    >
      <button
        type="button"
        className="board-text-move"
        aria-label="Move text"
        title="Move text"
        onPointerDown={(event) => startTransform(event, "move")}
        onPointerMove={updateTransform}
        onPointerUp={finishTransform}
        onPointerCancel={finishTransform}
      >
        ⠿
      </button>
      <button
        type="button"
        className="board-text-delete"
        aria-label="Delete text"
        title="Delete text"
        onPointerDown={(event) => event.stopPropagation()}
        onClick={() => onDelete(text.id)}
      >
        ×
      </button>
      <textarea
        ref={textareaRef}
        className="board-text-input"
        aria-label="Text"
        placeholder="Type something…"
        rows={1}
        maxLength={10000}
        spellCheck={false}
        value={draft.text}
        style={{ color: draft.color, fontSize: draft.font_size }}
        onChange={(event) =>
          setDraft((current) => ({ ...current, text: event.target.value }))
        }
        onKeyDown={(event) => {
          if (event.key === "Escape") event.currentTarget.blur();
        }}
        onBlur={() => commit(draft)}
      />
      <span
        className="board-text-resize"
        aria-hidden="true"
        onPointerDown={(event) => startTransform(event, "resize")}
        onPointerMove={updateTransform}
        onPointerUp={finishTransform}
        onPointerCancel={finishTransform}
      />
    </div>
  );
}
