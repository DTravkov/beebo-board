import type { BoardFile, BoardImage, BoardText, Note, Stroke } from "../types/board";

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

function isText(value: unknown): value is BoardText {
  if (!value || typeof value !== "object") return false;
  const text = value as Record<string, unknown>;
  return (
    typeof text.id === "string" &&
    text.id.length > 0 &&
    text.id.length <= 64 &&
    typeof text.x === "number" &&
    Number.isFinite(text.x) &&
    text.x >= -100000 &&
    text.x <= 100000 &&
    typeof text.y === "number" &&
    Number.isFinite(text.y) &&
    text.y >= -100000 &&
    text.y <= 100000 &&
    typeof text.width === "number" &&
    Number.isFinite(text.width) &&
    text.width >= 40 &&
    text.width <= 4000 &&
    typeof text.text === "string" &&
    text.text.length <= 10000 &&
    typeof text.color === "string" &&
    /^#[0-9a-fA-F]{6}$/.test(text.color) &&
    typeof text.font_size === "number" &&
    Number.isFinite(text.font_size) &&
    text.font_size >= 8 &&
    text.font_size <= 200
  );
}

function isImageSrc(src: string): boolean {
  if (/^\/api\/images\/[0-9a-f]{32}\.(png|jpg|gif|webp)$/.test(src)) return true;
  if (src.length > 2048 || /\s/.test(src)) return false;
  try {
    const url = new URL(src);
    return url.protocol === "http:" || url.protocol === "https:";
  } catch {
    return false;
  }
}

function isImage(value: unknown): value is BoardImage {
  if (!value || typeof value !== "object") return false;
  const image = value as Record<string, unknown>;
  const inRange = (item: unknown, min: number, max: number) =>
    typeof item === "number" && Number.isFinite(item) && item >= min && item <= max;
  return (
    typeof image.id === "string" &&
    image.id.length > 0 &&
    image.id.length <= 64 &&
    inRange(image.x, -100000, 100000) &&
    inRange(image.y, -100000, 100000) &&
    inRange(image.width, 8, 8000) &&
    inRange(image.height, 8, 8000) &&
    typeof image.src === "string" &&
    isImageSrc(image.src)
  );
}

export type BoardContents = {
  strokes: Stroke[];
  notes: Note[];
  texts: BoardText[];
  images: BoardImage[];
};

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
      : (board.version === 2 || board.version === 3 || board.version === 4) &&
          Array.isArray(board.notes) &&
          board.notes.length <= 10000 &&
          board.notes.every(isNote)
        ? board.notes
        : null;
  const texts =
    board.version === 1 || board.version === 2
      ? []
      : (board.version === 3 || board.version === 4) &&
          Array.isArray(board.texts) &&
          board.texts.length <= 10000 &&
          board.texts.every(isText)
        ? board.texts
        : null;
  const images =
    board.version !== 4
      ? []
      : Array.isArray(board.images) &&
          board.images.length <= 10000 &&
          board.images.every(isImage)
        ? board.images
        : null;
  if (notes === null || texts === null || images === null) {
    throw new Error("Invalid or unsupported board file.");
  }

  const ids = new Set([
    ...strokes.map((stroke) => stroke.id),
    ...notes.map((note) => note.id),
    ...texts.map((text) => text.id),
    ...images.map((image) => image.id),
  ]);
  if (
    ids.size !==
    strokes.length + notes.length + texts.length + images.length
  ) {
    throw new Error("Board has duplicate item IDs.");
  }
  return { strokes, notes, texts, images };
}

export function downloadBoardFile(
  { strokes, notes, texts, images }: BoardContents,
  roomId: string,
): void {
  const board: BoardFile = {
    format: "beebo-board",
    version: 4,
    strokes,
    notes,
    texts,
    images,
  };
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
