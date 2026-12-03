import { useCallback, useEffect, useRef, useState } from "react";
import { websocketUrl } from "../../../lib/config";
import type {
  ConnectionStatus,
  Note,
  Peer,
  Point,
  RemoteCursor,
  ServerEvent,
  Stroke,
} from "../types/board";

type UseWhiteboardSocketOptions = {
  roomId: string;
  password: string | null;
  accessToken: string;
};

type UndoAction =
  | { type: "delete-strokes"; ids: string[] }
  | { type: "restore-strokes"; strokes: Stroke[] }
  | { type: "delete-notes"; ids: string[] }
  | { type: "restore-notes"; notes: Note[] };

const MAX_UNDO_ACTIONS = 100;
const MAX_POINTS_PER_MESSAGE = 100;

function sameStroke(first: Stroke, second: Stroke): boolean {
  return (
    first.color === second.color &&
    first.width === second.width &&
    first.points.length === second.points.length &&
    first.points.every(
      (point, index) =>
        point.x === second.points[index].x &&
        point.y === second.points[index].y,
    )
  );
}

function sameNote(first: Note, second: Note): boolean {
  return (
    first.x === second.x &&
    first.y === second.y &&
    first.width === second.width &&
    first.height === second.height &&
    first.text === second.text &&
    first.color === second.color
  );
}

export function useWhiteboardSocket({
  roomId,
  password,
  accessToken,
}: UseWhiteboardSocketOptions) {
  const socketRef = useRef<WebSocket | null>(null);
  const [strokes, setStrokes] = useState<Stroke[]>([]);
  const [notes, setNotes] = useState<Note[]>([]);
  const strokesRef = useRef(strokes);
  const notesRef = useRef(notes);
  const activeStrokesRef = useRef(new Map<string, Stroke>());
  const undoStackRef = useRef<UndoAction[]>([]);
  const activeEraseRef = useRef<Stroke[] | null>(null);
  const [peers, setPeers] = useState<Peer[]>([]);
  const [remoteCursors, setRemoteCursors] = useState<RemoteCursor[]>([]);
  const [status, setStatus] = useState<ConnectionStatus>("connecting");
  const [error, setError] = useState<string | null>(null);
  const clientIdRef = useRef(crypto.randomUUID());
  const lastCursorSentAtRef = useRef(0);
  const pendingCursorRef = useRef<Point | null>(null);
  const cursorTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const updateStrokes = useCallback(
    (update: Stroke[] | ((current: Stroke[]) => Stroke[])) => {
      const next =
        typeof update === "function" ? update(strokesRef.current) : update;
      strokesRef.current = next;
      setStrokes(next);
    },
    [],
  );
  const updateNotes = useCallback(
    (update: Note[] | ((current: Note[]) => Note[])) => {
      const next = typeof update === "function" ? update(notesRef.current) : update;
      notesRef.current = next;
      setNotes(next);
    },
    [],
  );
  const pushUndo = useCallback((action: UndoAction) => {
    undoStackRef.current.push(action);
    if (undoStackRef.current.length > MAX_UNDO_ACTIONS) {
      undoStackRef.current.shift();
    }
  }, []);

  const send = useCallback((message: Record<string, unknown>) => {
    const socket = socketRef.current;
    if (socket?.readyState === WebSocket.OPEN) {
      socket.send(JSON.stringify(message));
    }
  }, []);

  const clearPendingCursor = useCallback(() => {
    if (cursorTimerRef.current !== null) {
      clearTimeout(cursorTimerRef.current);
      cursorTimerRef.current = null;
    }
    pendingCursorRef.current = null;
  }, []);

  const sendCursorPosition = useCallback(
    (point: Point) => {
      const sendPosition = (position: Point) => {
        lastCursorSentAtRef.current = Date.now();
        send({ type: "presence:cursor", x: position.x, y: position.y });
      };
      const remaining = 50 - (Date.now() - lastCursorSentAtRef.current);
      if (remaining <= 0) {
        sendPosition(point);
        return;
      }

      pendingCursorRef.current = point;
      if (cursorTimerRef.current === null) {
        cursorTimerRef.current = setTimeout(() => {
          cursorTimerRef.current = null;
          const pending = pendingCursorRef.current;
          pendingCursorRef.current = null;
          if (pending) sendPosition(pending);
        }, remaining);
      }
    },
    [send],
  );

  const leaveCursor = useCallback(() => {
    clearPendingCursor();
    send({ type: "presence:cursor_leave" });
  }, [clearPendingCursor, send]);

  useEffect(() => {
    const expiryTimer = setInterval(() => {
      const oldestSeen = Date.now() - 5000;
      setRemoteCursors((current) => {
        const active = current.filter((cursor) => cursor.lastSeen >= oldestSeen);
        return active.length === current.length ? current : active;
      });
    }, 1000);
    return () => clearInterval(expiryTimer);
  }, []);

  useEffect(() => {
    if (!password || !accessToken) return;

    let active = true;
    let retryCount = 0;
    let initialTimer: ReturnType<typeof setTimeout>;
    let retryTimer: ReturnType<typeof setTimeout> | undefined;

    const connect = () => {
      if (!active) return;
      setStatus("connecting");
      setError(null);

      const socket = new WebSocket(websocketUrl(`/ws/rooms/${roomId}`));
      socketRef.current = socket;

      socket.onopen = () => {
        retryCount = 0;
        socket.send(
          JSON.stringify({
            type: "join",
            password,
            access_token: accessToken,
            client_id: clientIdRef.current,
          }),
        );
      };

      socket.onmessage = (message: MessageEvent<string>) => {
        try {
          const event: ServerEvent = JSON.parse(message.data);
          switch (event.type) {
            case "room:snapshot":
              undoStackRef.current = [];
              activeStrokesRef.current.clear();
              activeEraseRef.current = null;
              updateStrokes(event.strokes);
              updateNotes(event.notes ?? []);
              setPeers(event.peers);
              setStatus("connected");
              break;
            case "board:stroke_start":
              if (event.client_id !== clientIdRef.current) {
                updateStrokes((current) => [...current, event.stroke]);
              }
              break;
            case "board:stroke_point":
              if (event.client_id !== clientIdRef.current) {
                updateStrokes((current) =>
                  current.map((stroke) =>
                    stroke.id === event.stroke_id
                      ? { ...stroke, points: [...stroke.points, event.point] }
                      : stroke,
                  ),
                );
              }
              break;
            case "board:stroke_points":
              if (event.client_id !== clientIdRef.current) {
                updateStrokes((current) =>
                  current.map((stroke) =>
                    stroke.id === event.stroke_id
                      ? { ...stroke, points: [...stroke.points, ...event.points] }
                      : stroke,
                  ),
                );
              }
              break;
            case "board:stroke_update":
              if (event.client_id !== clientIdRef.current) {
                updateStrokes((current) =>
                  current.map((stroke) =>
                    stroke.id === event.stroke.id ? event.stroke : stroke,
                  ),
                );
              }
              break;
            case "board:stroke_delete":
              if (event.client_id !== clientIdRef.current) {
                const deletedIds = new Set(event.stroke_ids);
                updateStrokes((current) =>
                  current.filter((stroke) => !deletedIds.has(stroke.id)),
                );
              }
              break;
            case "board:replace":
              if (event.client_id !== clientIdRef.current) {
                undoStackRef.current = [];
                updateStrokes(event.strokes);
                updateNotes(event.notes ?? []);
              }
              break;
            case "board:note_create":
              if (event.client_id !== clientIdRef.current) {
                updateNotes((current) => [...current, event.note]);
              }
              break;
            case "board:note_update":
              if (event.client_id !== clientIdRef.current) {
                updateNotes((current) =>
                  current.map((note) =>
                    note.id === event.note.id ? event.note : note,
                  ),
                );
              }
              break;
            case "board:note_delete":
              if (event.client_id !== clientIdRef.current) {
                updateNotes((current) =>
                  current.filter((note) => note.id !== event.note_id),
                );
              }
              break;
            case "presence:sync":
              setPeers(event.peers);
              {
                const peerIds = new Set(event.peers.map((peer) => peer.id));
                setRemoteCursors((current) =>
                  current.filter(
                    (cursor) =>
                      cursor.id !== clientIdRef.current &&
                      peerIds.has(cursor.id),
                  ),
                );
              }
              break;
            case "presence:cursor":
              if (event.client_id !== clientIdRef.current) {
                setRemoteCursors((current) => [
                  ...current.filter(
                    (cursor) => cursor.id !== event.client_id,
                  ),
                  {
                    id: event.client_id,
                    name: event.name,
                    x: event.x,
                    y: event.y,
                    lastSeen: Date.now(),
                  },
                ]);
              }
              break;
            case "presence:cursor_leave":
              setRemoteCursors((current) =>
                current.filter((cursor) => cursor.id !== event.client_id),
              );
              break;
            case "board:stroke_end":
              break;
            case "error":
              setError(event.message);
              break;
          }
        } catch (caught) {
          console.error("Could not read a whiteboard server message", caught);
          setError("Received an invalid message from the room.");
        }
      };

      socket.onclose = (event) => {
        if (socketRef.current === socket) socketRef.current = null;
        clearPendingCursor();
        setRemoteCursors([]);
        if (!active) return;

        if ([4400, 4401, 4403, 4404, 4405, 4409].includes(event.code)) {
          setStatus("error");
          setError(
            event.code === 4401
              ? "Your sign-in has expired. Sign in again to continue."
              : event.code === 4403
              ? "That room password is incorrect."
              : event.code === 4404
                ? "This room does not exist."
                : event.code === 4405
                  ? "You are banned from this room."
                  : event.code === 4409
                    ? "This connection is already active. Reload to reconnect."
                : "The room could not accept this connection.",
          );
          return;
        }

        setStatus("disconnected");
        retryTimer = setTimeout(connect, Math.min(500 * 2 ** retryCount++, 5000));
      };
    };

    initialTimer = setTimeout(connect, 0);
    return () => {
      active = false;
      clearTimeout(initialTimer);
      if (retryTimer) clearTimeout(retryTimer);
      clearPendingCursor();
      socketRef.current?.close();
      socketRef.current = null;
    };
  }, [
    accessToken,
    clearPendingCursor,
    password,
    roomId,
    updateNotes,
    updateStrokes,
  ]);

  useEffect(() => {
    undoStackRef.current = [];
    activeStrokesRef.current.clear();
    activeEraseRef.current = null;
  }, [roomId]);

  const startStroke = useCallback(
    (stroke: Stroke) => {
      activeStrokesRef.current.set(stroke.id, stroke);
      updateStrokes((current) => [...current, stroke]);
      const firstPoint = stroke.points[0];
      send({
        type: "stroke:start",
        stroke_id: stroke.id,
        color: stroke.color,
        width: stroke.width,
        x: firstPoint.x,
        y: firstPoint.y,
      });
    },
    [send, updateStrokes],
  );

  const addPoints = useCallback(
    (strokeId: string, points: Point[]) => {
      if (points.length === 0) return;
      const activeStroke = activeStrokesRef.current.get(strokeId);
      if (activeStroke) {
        activeStrokesRef.current.set(strokeId, {
          ...activeStroke,
          points: [...activeStroke.points, ...points],
        });
      }
      updateStrokes((current) =>
        current.map((stroke) =>
          stroke.id === strokeId
            ? { ...stroke, points: [...stroke.points, ...points] }
            : stroke,
        ),
      );
      send({ type: "stroke:points", stroke_id: strokeId, points });
    },
    [send, updateStrokes],
  );

  const endStroke = useCallback(
    (strokeId: string) => {
      send({ type: "stroke:end", stroke_id: strokeId });
      const stroke = activeStrokesRef.current.get(strokeId);
      if (stroke) {
        pushUndo({ type: "delete-strokes", ids: [strokeId] });
        activeStrokesRef.current.delete(strokeId);
      }
    },
    [pushUndo, send],
  );

  const updateStroke = useCallback(
    (stroke: Stroke) => {
      const before = strokesRef.current.find((item) => item.id === stroke.id);
      if (before && !sameStroke(before, stroke)) {
        pushUndo({ type: "restore-strokes", strokes: [before] });
      }
      updateStrokes((current) =>
        current.map((item) => (item.id === stroke.id ? stroke : item)),
      );
      send({ type: "stroke:update", stroke });
    },
    [pushUndo, send, updateStrokes],
  );

  const deleteStrokes = useCallback(
    (strokeIds: string[]) => {
      if (strokeIds.length === 0) return;
      const deletedIds = new Set(strokeIds);
      const deleted = strokesRef.current.filter((stroke) =>
        deletedIds.has(stroke.id),
      );
      if (activeEraseRef.current) {
        activeEraseRef.current.push(...deleted);
      } else if (deleted.length > 0) {
        pushUndo({ type: "restore-strokes", strokes: deleted });
      }
      updateStrokes((current) => current.filter((stroke) => !deletedIds.has(stroke.id)));
      send({ type: "stroke:delete", stroke_ids: strokeIds });
    },
    [pushUndo, send, updateStrokes],
  );

  const beginErase = useCallback(() => {
    activeEraseRef.current = [];
  }, []);

  const endErase = useCallback(() => {
    const erased = activeEraseRef.current;
    activeEraseRef.current = null;
    if (erased && erased.length > 0) {
      pushUndo({ type: "restore-strokes", strokes: erased });
    }
  }, [pushUndo]);

  const createNote = useCallback(
    (note: Note) => {
      updateNotes((current) => [...current, note]);
      send({ type: "note:create", note });
      pushUndo({ type: "delete-notes", ids: [note.id] });
    },
    [pushUndo, send, updateNotes],
  );

  const updateNote = useCallback(
    (note: Note) => {
      const before = notesRef.current.find((item) => item.id === note.id);
      if (!before || sameNote(before, note)) return;
      updateNotes((current) =>
        current.map((item) => (item.id === note.id ? note : item)),
      );
      send({ type: "note:update", note });
      pushUndo({ type: "restore-notes", notes: [before] });
    },
    [pushUndo, send, updateNotes],
  );

  const deleteNote = useCallback(
    (noteId: string) => {
      const note = notesRef.current.find((item) => item.id === noteId);
      if (!note) return;
      updateNotes((current) => current.filter((item) => item.id !== noteId));
      send({ type: "note:delete", note_id: noteId });
      pushUndo({ type: "restore-notes", notes: [note] });
    },
    [pushUndo, send, updateNotes],
  );

  const replaceBoard = useCallback(
    (replacement: { strokes: Stroke[]; notes: Note[] }) => {
      undoStackRef.current = [];
      updateStrokes(replacement.strokes);
      updateNotes(replacement.notes);
      send({
        type: "board:replace",
        strokes: replacement.strokes,
        notes: replacement.notes,
      });
    },
    [send, updateNotes, updateStrokes],
  );

  const undo = useCallback((): boolean => {
    const action = undoStackRef.current.pop();
    if (!action) return false;
    if (action.type === "delete-strokes") {
      const ids = new Set(action.ids);
      updateStrokes((current) => current.filter((stroke) => !ids.has(stroke.id)));
      send({ type: "stroke:delete", stroke_ids: action.ids });
    } else if (action.type === "restore-strokes") {
      for (const stroke of action.strokes) {
        const existing = strokesRef.current.find((item) => item.id === stroke.id);
        updateStrokes((current) =>
          existing
            ? current.map((item) => (item.id === stroke.id ? stroke : item))
            : [...current, stroke],
        );
        if (existing) {
          send({ type: "stroke:update", stroke });
        } else {
          const firstPoint = stroke.points[0];
          send({
            type: "stroke:start",
            stroke_id: stroke.id,
            color: stroke.color,
            width: stroke.width,
            x: firstPoint.x,
            y: firstPoint.y,
          });
          for (
            let index = 1;
            index < stroke.points.length;
            index += MAX_POINTS_PER_MESSAGE
          ) {
            send({
              type: "stroke:points",
              stroke_id: stroke.id,
              points: stroke.points.slice(index, index + MAX_POINTS_PER_MESSAGE),
            });
          }
        }
      }
    } else if (action.type === "delete-notes") {
      const ids = new Set(action.ids);
      updateNotes((current) => current.filter((note) => !ids.has(note.id)));
      for (const id of action.ids) send({ type: "note:delete", note_id: id });
    } else {
      for (const note of action.notes) {
        const exists = notesRef.current.some((item) => item.id === note.id);
        updateNotes((current) =>
          exists
            ? current.map((item) => (item.id === note.id ? note : item))
            : [...current, note],
        );
        send({
          type: exists ? "note:update" : "note:create",
          note,
        });
      }
    }
    return true;
  }, [send, updateNotes, updateStrokes]);

  return {
    strokes,
    notes,
    peers,
    remoteCursors,
    status,
    error,
    clientId: clientIdRef.current,
    startStroke,
    addPoints,
    endStroke,
    updateStroke,
    deleteStrokes,
    beginErase,
    endErase,
    createNote,
    updateNote,
    deleteNote,
    replaceBoard,
    undo,
    sendCursorPosition,
    leaveCursor,
  };
}
