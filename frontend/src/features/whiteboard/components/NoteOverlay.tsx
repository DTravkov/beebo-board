import { useEffect, useRef, useState } from "react";
import type { PointerEvent } from "react";
import type { Note } from "../types/board";

type NoteOverlayProps = {
  note: Note;
  zoom: number;
  autoFocus: boolean;
  onUpdate: (note: Note) => void;
  onDelete: (noteId: string) => void;
};

type ResizeAction = {
  mode: "move" | "resize";
  startX: number;
  startY: number;
  note: Note;
};

function isSameNote(first: Note, second: Note): boolean {
  return (
    first.x === second.x &&
    first.y === second.y &&
    first.width === second.width &&
    first.height === second.height &&
    first.text === second.text &&
    first.color === second.color
  );
}

export default function NoteOverlay({
  note,
  zoom,
  autoFocus,
  onUpdate,
  onDelete,
}: NoteOverlayProps) {
  const [draft, setDraft] = useState(note);
  const resizeActionRef = useRef<ResizeAction | null>(null);

  useEffect(() => setDraft(note), [note]);

  const startTransform = (
    event: PointerEvent<HTMLElement>,
    mode: ResizeAction["mode"],
  ) => {
    event.preventDefault();
    event.stopPropagation();
    event.currentTarget.setPointerCapture(event.pointerId);
    resizeActionRef.current = {
      mode,
      startX: event.clientX,
      startY: event.clientY,
      note: draft,
    };
  };

  const updateTransform = (event: PointerEvent<HTMLElement>) => {
    const action = resizeActionRef.current;
    if (!action) return;
    const deltaX = (event.clientX - action.startX) / zoom;
    const deltaY = (event.clientY - action.startY) / zoom;
    setDraft(
      action.mode === "move"
        ? { ...action.note, x: action.note.x + deltaX, y: action.note.y + deltaY }
        : {
            ...action.note,
            width: Math.max(80, Math.min(2000, action.note.width + deltaX)),
            height: Math.max(80, Math.min(2000, action.note.height + deltaY)),
          },
    );
  };

  const finishTransform = () => {
    resizeActionRef.current = null;
    if (!isSameNote(note, draft)) onUpdate(draft);
  };

  return (
    <article
      className="board-note"
      style={{
        left: draft.x,
        top: draft.y,
        width: draft.width,
        height: draft.height,
        backgroundColor: draft.color,
      }}
      aria-label="Whiteboard note"
    >
      <header
        className="board-note-header"
        onPointerDown={(event) => startTransform(event, "move")}
        onPointerMove={updateTransform}
        onPointerUp={finishTransform}
        onPointerCancel={finishTransform}
      >
        <span>Note</span>
        <button
          type="button"
          className="board-note-delete"
          aria-label="Delete note"
          title="Delete note"
          onPointerDown={(event) => event.stopPropagation()}
          onClick={() => onDelete(note.id)}
        >
          ×
        </button>
      </header>
      <textarea
        className="board-note-text"
        aria-label="Note text"
        placeholder="Write a note..."
        maxLength={10000}
        autoFocus={autoFocus}
        value={draft.text}
        onChange={(event) =>
          setDraft((current) => ({ ...current, text: event.target.value }))
        }
        onBlur={() => {
          if (!isSameNote(note, draft)) onUpdate(draft);
        }}
      />
      <button
        type="button"
        className="board-note-resize"
        aria-label="Resize note"
        title="Resize note"
        onPointerDown={(event) => startTransform(event, "resize")}
        onPointerMove={updateTransform}
        onPointerUp={finishTransform}
        onPointerCancel={finishTransform}
      />
    </article>
  );
}
