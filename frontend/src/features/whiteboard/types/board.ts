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

export type BoardText = {
  id: string;
  x: number;
  y: number;
  width: number;
  text: string;
  color: string;
  font_size: number;
};

export type BoardImage = {
  id: string;
  x: number;
  y: number;
  width: number;
  height: number;
  /** An http(s) link, or "/api/images/…" for an image uploaded to this server. */
  src: string;
};

export type BoardFile = {
  format: "beebo-board";
  version: 4;
  strokes: Stroke[];
  notes: Note[];
  texts: BoardText[];
  images: BoardImage[];
};

export type Tool = "select" | "pan" | "draw" | "eraser" | "note" | "text";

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
  | {
      type: "room:snapshot";
      strokes: Stroke[];
      notes?: Note[];
      texts?: BoardText[];
      images?: BoardImage[];
      peers: Peer[];
    }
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
  | {
      type: "board:replace";
      strokes: Stroke[];
      notes?: Note[];
      texts?: BoardText[];
      images?: BoardImage[];
      client_id: string;
    }
  | { type: "board:note_create"; note: Note; client_id: string }
  | { type: "board:note_update"; note: Note; client_id: string }
  | { type: "board:note_delete"; note_id: string; client_id: string }
  | { type: "board:text_create"; text: BoardText; client_id: string }
  | { type: "board:text_update"; text: BoardText; client_id: string }
  | { type: "board:text_delete"; text_id: string; client_id: string }
  | { type: "board:image_create"; image: BoardImage; client_id: string }
  | { type: "board:image_update"; image: BoardImage; client_id: string }
  | { type: "board:image_delete"; image_id: string; client_id: string }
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
