import type { BoardFile, Stroke } from "../types/board";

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

export async function readBoardFile(file: File): Promise<Stroke[]> {
  if (file.size > MAX_FILE_SIZE) throw new Error("Board file is too large.");

  let data: unknown;
  try {
    data = JSON.parse(await file.text());
  } catch {
    throw new Error("Invalid JSON board file.");
  }
  if (!data || typeof data !== "object") throw new Error("Invalid board file.");

  const board = data as Partial<BoardFile>;
  if (
    board.format !== "beebo-board" ||
    board.version !== 1 ||
    !Array.isArray(board.strokes) ||
    board.strokes.length > 10000 ||
    !board.strokes.every(isStroke)
  ) {
    throw new Error("Invalid or unsupported board file.");
  }

  const ids = new Set(board.strokes.map((stroke) => stroke.id));
  if (ids.size !== board.strokes.length) {
    throw new Error("Board has duplicate stroke IDs.");
  }
  return board.strokes;
}

export function downloadBoardFile(strokes: Stroke[], roomId: string): void {
  const board: BoardFile = { format: "beebo-board", version: 1, strokes };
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
