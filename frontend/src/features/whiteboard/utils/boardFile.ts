import type { BoardFile, Note, Stroke } from "../types/board";

const MAX_FILE_SIZE = 10 * 1024 * 1024;

function isPoint(value: unknown): value is { x: number; y: number } {
  if (!value || typeof value !== "object") return false;
  const point = value as Record<string, unknown>;
  return (
    typeof point.x === "number" &&
    Number.isFinite(point.x) &&
    point.x >= -100000 &&
    point.x <= 100000 &&
    typeof point.y === "number" &&
    Number.isFinite(point.y) &&
    point.y >= -100000 &&
    point.y <= 100000
  );
}

function isStroke(value: unknown): value is Stroke {
  if (!value || typeof value !== "object") return false;
  const stroke = value as Record<string, unknown>;
  return (
    typeof stroke.id === "string" &&
    stroke.id.length > 0 &&
    stroke.id.length <= 64 &&
    typeof stroke.color === "string" &&
    /^#[0-9a-fA-F]{6}$/.test(stroke.color) &&
    typeof stroke.width === "number" &&
    Number.isFinite(stroke.width) &&
    stroke.width >= 1 &&
    stroke.width <= 24 &&
    Array.isArray(stroke.points) &&
    stroke.points.length > 0 &&
    stroke.points.length <= 10000 &&
    stroke.points.every(isPoint)
  );
}

function isNote(value: unknown): value is Note {
  if (!value || typeof value !== "object") return false;
  const note = value as Record<string, unknown>;
  return (
    typeof note.id === "string" &&
    note.id.length > 0 &&
    note.id.length <= 64 &&
    typeof note.x === "number" &&
    Number.isFinite(note.x) &&
    note.x >= -100000 &&
    note.x <= 100000 &&
    typeof note.y === "number" &&
    Number.isFinite(note.y) &&
    note.y >= -100000 &&
    note.y <= 100000 &&
    typeof note.width === "number" &&
    Number.isFinite(note.width) &&
    note.width >= 80 &&
    note.width <= 2000 &&
    typeof note.height === "number" &&
    Number.isFinite(note.height) &&
    note.height >= 80 &&
    note.height <= 2000 &&
    typeof note.text === "string" &&
    note.text.length <= 10000 &&
    typeof note.color === "string" &&
    /^#[0-9a-fA-F]{6}$/.test(note.color)
  );
}

export type BoardContents = { strokes: Stroke[]; notes: Note[] };

export async function readBoardFile(file: File): Promise<BoardContents> {
  if (file.size > MAX_FILE_SIZE) throw new Error("Board file is too large.");

  let data: unknown;
  try {
    data = JSON.parse(await file.text());
  } catch {
    throw new Error("Invalid JSON board file.");
  }
  if (!data || typeof data !== "object") throw new Error("Invalid board file.");

  const board = data as Record<string, unknown>;
  if (
    board.format !== "beebo-board" ||
    !Array.isArray(board.strokes) ||
    board.strokes.length > 10000 ||
    !board.strokes.every(isStroke)
  ) {
    throw new Error("Invalid or unsupported board file.");
  }

  const strokes = board.strokes as Stroke[];
  const notes =
    board.version === 1
      ? []
      : board.version === 2 &&
          Array.isArray(board.notes) &&
          board.notes.length <= 10000 &&
          board.notes.every(isNote)
        ? board.notes
        : null;
  if (notes === null) throw new Error("Invalid or unsupported board file.");

  const ids = new Set([
    ...strokes.map((stroke) => stroke.id),
    ...notes.map((note) => note.id),
  ]);
  if (ids.size !== strokes.length + notes.length) {
    throw new Error("Board has duplicate item IDs.");
  }
  return { strokes, notes };
}

export function downloadBoardFile(
  strokes: Stroke[],
  notes: Note[],
  roomId: string,
): void {
  const board: BoardFile = { format: "beebo-board", version: 2, strokes, notes };
  const blob = new Blob([JSON.stringify(board, null, 2)], {
    type: "application/json",
  });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `beebo-board-${roomId || "board"}.json`;
  link.click();
  URL.revokeObjectURL(url);
}
