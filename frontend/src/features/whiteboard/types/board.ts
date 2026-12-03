export type Point = { x: number; y: number };

export type Stroke = {
  id: string;
  color: string;
  width: number;
  points: Point[];
};

export type Note = {
  id: string;
  x: number;
  y: number;
  width: number;
  height: number;
  text: string;
  color: string;
};

export type BoardFile = {
  format: "beebo-board";
  version: 2;
  strokes: Stroke[];
  notes: Note[];
};

export type Tool = "select" | "pan" | "draw" | "eraser" | "note";

export type Peer = {
  id: string;
  user_id: string;
  name: string;
  is_admin: boolean;
};

export type RemoteCursor = {
  id: string;
  name: string;
  x: number;
  y: number;
  lastSeen: number;
};

export type ServerEvent =
  | { type: "room:snapshot"; strokes: Stroke[]; notes?: Note[]; peers: Peer[] }
  | { type: "board:stroke_start"; stroke: Stroke; client_id: string }
  | {
      type: "board:stroke_point";
      stroke_id: string;
      point: Point;
      client_id: string;
    }
  | {
      type: "board:stroke_points";
      stroke_id: string;
      points: Point[];
      client_id: string;
    }
  | { type: "board:stroke_update"; stroke: Stroke; client_id: string }
  | { type: "board:stroke_delete"; stroke_ids: string[]; client_id: string }
  | { type: "board:stroke_end"; stroke_id: string; client_id: string }
  | { type: "board:replace"; strokes: Stroke[]; notes?: Note[]; client_id: string }
  | { type: "board:note_create"; note: Note; client_id: string }
  | { type: "board:note_update"; note: Note; client_id: string }
  | { type: "board:note_delete"; note_id: string; client_id: string }
  | { type: "presence:sync"; peers: Peer[] }
  | {
      type: "presence:cursor";
      client_id: string;
      name: string;
      x: number;
      y: number;
    }
  | { type: "presence:cursor_leave"; client_id: string }
  | { type: "error"; message: string };

export type ConnectionStatus =
  | "connecting"
  | "connected"
  | "disconnected"
  | "error";
