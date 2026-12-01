export type Point = { x: number; y: number };

export type Stroke = {
  id: string;
  color: string;
  width: number;
  points: Point[];
};

export type BoardFile = {
  format: "beebo-board";
  version: 1;
  strokes: Stroke[];
};

export type Tool = "select" | "pan" | "draw" | "eraser";

export type Peer = {
  id: string;
  name: string;
};

export type RemoteCursor = {
  id: string;
  name: string;
  x: number;
  y: number;
  lastSeen: number;
};

export type ServerEvent =
  | { type: "room:snapshot"; strokes: Stroke[]; peers: Peer[] }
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
  | { type: "board:clear"; client_id: string }
  | { type: "board:replace"; strokes: Stroke[]; client_id: string }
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
