import { useCallback, useEffect, useRef, useState } from "react";
import { websocketUrl } from "../../../lib/config";
import type {
  ConnectionStatus,
  Peer,
  Point,
  RemoteCursor,
  ServerEvent,
  Stroke,
} from "../types/board";

type UseWhiteboardSocketOptions = {
  roomId: string;
  password: string | null;
  name: string;
};

export function useWhiteboardSocket({
  roomId,
  password,
  name,
}: UseWhiteboardSocketOptions) {
  const socketRef = useRef<WebSocket | null>(null);
  const [strokes, setStrokes] = useState<Stroke[]>([]);
  const [peers, setPeers] = useState<Peer[]>([]);
  const [remoteCursors, setRemoteCursors] = useState<RemoteCursor[]>([]);
  const [status, setStatus] = useState<ConnectionStatus>("connecting");
  const [error, setError] = useState<string | null>(null);
  const clientIdRef = useRef(crypto.randomUUID());
  const lastCursorSentAtRef = useRef(0);
  const pendingCursorRef = useRef<Point | null>(null);
  const cursorTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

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
    if (!password) return;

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
            name,
            client_id: clientIdRef.current,
          }),
        );
      };

      socket.onmessage = (message: MessageEvent<string>) => {
        try {
          const event: ServerEvent = JSON.parse(message.data);
          switch (event.type) {
            case "room:snapshot":
              setStrokes(event.strokes);
              setPeers(event.peers);
              setStatus("connected");
              break;
            case "board:stroke_start":
              if (event.client_id !== clientIdRef.current) {
                setStrokes((current) => [...current, event.stroke]);
              }
              break;
            case "board:stroke_point":
              if (event.client_id !== clientIdRef.current) {
                setStrokes((current) =>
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
                setStrokes((current) =>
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
                setStrokes((current) =>
                  current.map((stroke) =>
                    stroke.id === event.stroke.id ? event.stroke : stroke,
                  ),
                );
              }
              break;
            case "board:stroke_delete":
              if (event.client_id !== clientIdRef.current) {
                const deletedIds = new Set(event.stroke_ids);
                setStrokes((current) =>
                  current.filter((stroke) => !deletedIds.has(stroke.id)),
                );
              }
              break;
            case "board:clear":
              if (event.client_id !== clientIdRef.current) setStrokes([]);
              break;
            case "board:replace":
              if (event.client_id !== clientIdRef.current) {
                setStrokes(event.strokes);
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

        if ([4400, 4403, 4404].includes(event.code)) {
          setStatus("error");
          setError(
            event.code === 4403
              ? "That room password is incorrect."
              : event.code === 4404
                ? "This room does not exist."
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
  }, [clearPendingCursor, name, password, roomId]);

  const startStroke = useCallback(
    (stroke: Stroke) => {
      setStrokes((current) => [...current, stroke]);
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
    [send],
  );

  const addPoints = useCallback(
    (strokeId: string, points: Point[]) => {
      if (points.length === 0) return;
      setStrokes((current) =>
        current.map((stroke) =>
          stroke.id === strokeId
            ? { ...stroke, points: [...stroke.points, ...points] }
            : stroke,
        ),
      );
      send({ type: "stroke:points", stroke_id: strokeId, points });
    },
    [send],
  );

  const endStroke = useCallback(
    (strokeId: string) => send({ type: "stroke:end", stroke_id: strokeId }),
    [send],
  );

  const updateStroke = useCallback(
    (stroke: Stroke) => {
      setStrokes((current) =>
        current.map((item) => (item.id === stroke.id ? stroke : item)),
      );
      send({ type: "stroke:update", stroke });
    },
    [send],
  );

  const deleteStrokes = useCallback(
    (strokeIds: string[]) => {
      if (strokeIds.length === 0) return;
      const deletedIds = new Set(strokeIds);
      setStrokes((current) =>
        current.filter((stroke) => !deletedIds.has(stroke.id)),
      );
      send({ type: "stroke:delete", stroke_ids: strokeIds });
    },
    [send],
  );

  const clearBoard = useCallback(() => {
    setStrokes([]);
    send({ type: "board:clear" });
  }, [send]);

  const replaceBoard = useCallback(
    (replacement: Stroke[]) => {
      setStrokes(replacement);
      send({ type: "board:replace", strokes: replacement });
    },
    [send],
  );

  return {
    strokes,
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
    clearBoard,
    replaceBoard,
    sendCursorPosition,
    leaveCursor,
  };
}
