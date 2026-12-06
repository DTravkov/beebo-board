import { useCallback, useEffect, useRef, useState } from "react";
import { websocketUrl } from "../../../lib/config";
import type {
  BoardImage,
  BoardText,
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
  | { type: "restore-notes"; notes: Note[] }
  | { type: "delete-texts"; ids: string[] }
  | { type: "restore-texts"; texts: BoardText[] }
  | { type: "delete-images"; ids: string[] }
  | { type: "restore-images"; images: BoardImage[] };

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

function sameText(first: BoardText, second: BoardText): boolean {
  return (
    first.x === second.x &&
    first.y === second.y &&
    first.width === second.width &&
    first.text === second.text &&
    first.color === second.color &&
    first.font_size === second.font_size
  );
}

function sameImage(first: BoardImage, second: BoardImage): boolean {
  return (
    first.x === second.x &&
    first.y === second.y &&
    first.width === second.width &&
    first.height === second.height &&
    first.src === second.src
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
  const [texts, setTexts] = useState<BoardText[]>([]);
  const textsRef = useRef(texts);
  const [images, setImages] = useState<BoardImage[]>([]);
  const imagesRef = useRef(images);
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
  const updateTexts = useCallback(
    (update: BoardText[] | ((current: BoardText[]) => BoardText[])) => {
      const next = typeof update === "function" ? update(textsRef.current) : update;
      textsRef.current = next;
      setTexts(next);
    },
    [],
  );
  const updateImages = useCallback(
    (update: BoardImage[] | ((current: BoardImage[]) => BoardImage[])) => {
      const next =
        typeof update === "function" ? update(imagesRef.current) : update;
      imagesRef.current = next;
      setImages(next);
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
              updateTexts(event.texts ?? []);
              updateImages(event.images ?? []);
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
                updateTexts(event.texts ?? []);
                updateImages(event.images ?? []);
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
            case "board:text_create":
              if (event.client_id !== clientIdRef.current) {
                updateTexts((current) => [...current, event.text]);
              }
              break;
            case "board:text_update":
              if (event.client_id !== clientIdRef.current) {
                updateTexts((current) =>
                  current.map((text) =>
                    text.id === event.text.id ? event.text : text,
                  ),
                );
              }
              break;
            case "board:text_delete":
              if (event.client_id !== clientIdRef.current) {
                updateTexts((current) =>
                  current.filter((text) => text.id !== event.text_id),
                );
              }
              break;
            case "board:image_create":
              if (event.client_id !== clientIdRef.current) {
                updateImages((current) => [...current, event.image]);
              }
              break;
            case "board:image_update":
              if (event.client_id !== clientIdRef.current) {
                updateImages((current) =>
                  current.map((image) =>
                    image.id === event.image.id ? event.image : image,
                  ),
                );
              }
              break;
            case "board:image_delete":
              if (event.client_id !== clientIdRef.current) {
                updateImages((current) =>
                  current.filter((image) => image.id !== event.image_id),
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
    updateImages,
    updateStrokes,
    updateTexts,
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

  const createText = useCallback(
    (text: BoardText) => {
      updateTexts((current) => [...current, text]);
      send({ type: "text:create", text });
      pushUndo({ type: "delete-texts", ids: [text.id] });
    },
    [pushUndo, send, updateTexts],
  );

  const updateText = useCallback(
    (text: BoardText) => {
      const before = textsRef.current.find((item) => item.id === text.id);
      if (!before || sameText(before, text)) return;
      updateTexts((current) =>
        current.map((item) => (item.id === text.id ? text : item)),
      );
      send({ type: "text:update", text });
      pushUndo({ type: "restore-texts", texts: [before] });
    },
    [pushUndo, send, updateTexts],
  );

  const deleteText = useCallback(
    (textId: string) => {
      const text = textsRef.current.find((item) => item.id === textId);
      if (!text) return;
      updateTexts((current) => current.filter((item) => item.id !== textId));
      send({ type: "text:delete", text_id: textId });
      pushUndo({ type: "restore-texts", texts: [text] });
    },
    [pushUndo, send, updateTexts],
  );

  // Removes a text that was never filled in, leaving no trace in the undo history.
  const discardText = useCallback(
    (textId: string) => {
      if (!textsRef.current.some((item) => item.id === textId)) return;
      updateTexts((current) => current.filter((item) => item.id !== textId));
      send({ type: "text:delete", text_id: textId });
      undoStackRef.current = undoStackRef.current.filter(
        (action) =>
          !(
            (action.type === "delete-texts" && action.ids.includes(textId)) ||
            (action.type === "restore-texts" &&
              action.texts.some((item) => item.id === textId))
          ),
      );
    },
    [send, updateTexts],
  );

  const createImage = useCallback(
    (image: BoardImage) => {
      updateImages((current) => [...current, image]);
      send({ type: "image:create", image });
      pushUndo({ type: "delete-images", ids: [image.id] });
    },
    [pushUndo, send, updateImages],
  );

  const updateImage = useCallback(
    (image: BoardImage) => {
      const before = imagesRef.current.find((item) => item.id === image.id);
      if (!before || sameImage(before, image)) return;
      updateImages((current) =>
        current.map((item) => (item.id === image.id ? image : item)),
      );
      send({ type: "image:update", image });
      pushUndo({ type: "restore-images", images: [before] });
    },
    [pushUndo, send, updateImages],
  );

  const deleteImage = useCallback(
    (imageId: string) => {
      const image = imagesRef.current.find((item) => item.id === imageId);
      if (!image) return;
      updateImages((current) => current.filter((item) => item.id !== imageId));
      send({ type: "image:delete", image_id: imageId });
      pushUndo({ type: "restore-images", images: [image] });
    },
    [pushUndo, send, updateImages],
  );

  const replaceBoard = useCallback(
    (replacement: {
      strokes: Stroke[];
      notes: Note[];
      texts: BoardText[];
      images: BoardImage[];
    }) => {
      undoStackRef.current = [];
      updateStrokes(replacement.strokes);
      updateNotes(replacement.notes);
      updateTexts(replacement.texts);
      updateImages(replacement.images);
      send({
        type: "board:replace",
        strokes: replacement.strokes,
        notes: replacement.notes,
        texts: replacement.texts,
        images: replacement.images,
      });
    },
    [send, updateImages, updateNotes, updateStrokes, updateTexts],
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
    } else if (action.type === "delete-texts") {
      const ids = new Set(action.ids);
      updateTexts((current) => current.filter((text) => !ids.has(text.id)));
      for (const id of action.ids) send({ type: "text:delete", text_id: id });
    } else if (action.type === "restore-texts") {
      for (const text of action.texts) {
        const exists = textsRef.current.some((item) => item.id === text.id);
        updateTexts((current) =>
          exists
            ? current.map((item) => (item.id === text.id ? text : item))
            : [...current, text],
        );
        send({ type: exists ? "text:update" : "text:create", text });
      }
    } else if (action.type === "delete-images") {
      const ids = new Set(action.ids);
      updateImages((current) => current.filter((image) => !ids.has(image.id)));
      for (const id of action.ids) send({ type: "image:delete", image_id: id });
    } else if (action.type === "restore-images") {
      for (const image of action.images) {
        const exists = imagesRef.current.some((item) => item.id === image.id);
        updateImages((current) =>
          exists
            ? current.map((item) => (item.id === image.id ? image : item))
            : [...current, image],
        );
        send({ type: exists ? "image:update" : "image:create", image });
      }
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
  }, [send, updateImages, updateNotes, updateStrokes, updateTexts]);

  return {
    strokes,
    notes,
    texts,
    images,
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
    createText,
    updateText,
    deleteText,
    discardText,
    createImage,
    updateImage,
    deleteImage,
    replaceBoard,
    undo,
    sendCursorPosition,
    leaveCursor,
  };
}
