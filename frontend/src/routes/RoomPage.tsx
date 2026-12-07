import { FormEvent, useCallback, useEffect, useMemo, useState } from "react";
import { useLocation, useNavigate, useParams } from "react-router-dom";
import { useAuth } from "../features/auth/AuthContext";
import { checkRoomExists } from "../features/rooms/api/roomsApi";
import { uploadRoomImage } from "../features/whiteboard/api/imagesApi";
import CanvasStage from "../features/whiteboard/components/CanvasStage";
import PeopleMenu from "../features/whiteboard/components/PeopleMenu";
import ShareModal from "../features/whiteboard/components/ShareModal";
import Toolbar from "../features/whiteboard/components/Toolbar";
import { useWhiteboardSocket } from "../features/whiteboard/hooks/useWhiteboardSocket";
import type { Tool } from "../features/whiteboard/types/board";
import { downloadBoardFile } from "../features/whiteboard/utils/boardFile";

type NavigationState = { password?: string };
type RoomCheckState =
  | { status: "checking" }
  | { status: "ready" }
  | { status: "error"; message: string };

export default function RoomPage() {
  const { roomId = "" } = useParams();
  const location = useLocation();
  const navigate = useNavigate();
  const { accessToken } = useAuth();
  const navigationState = (location.state as NavigationState | null) ?? null;
  const [password, setPassword] = useState<string | null>(
    navigationState?.password ?? null,
  );
  const [roomCheck, setRoomCheck] = useState<RoomCheckState>({
    status: "checking",
  });
  const [passwordInput, setPasswordInput] = useState("");
  const [color, setColor] = useState("#34473d");
  const [width, setWidth] = useState(5);
  const [textSize, setTextSize] = useState(24);
  const [tool, setTool] = useState<Tool>("select");
  const [zoom, setZoom] = useState(1);
  const [shareOpen, setShareOpen] = useState(false);
  const [peopleOpen, setPeopleOpen] = useState(false);
  const [pasteError, setPasteError] = useState<string | null>(null);
  const roomUrl = useMemo(() => window.location.href.split("#")[0], []);

  useEffect(() => {
    const controller = new AbortController();
    setRoomCheck({ status: "checking" });
    if (!accessToken) {
      navigate("/", { replace: true });
      return () => controller.abort();
    }
    checkRoomExists(roomId, controller.signal, accessToken)
      .then(() => setRoomCheck({ status: "ready" }))
      .catch((error: unknown) => {
        if (controller.signal.aborted) return;
        setRoomCheck({
          status: "error",
          message:
            error instanceof Error
              ? error.message
              : "Could not verify this room. Please try again.",
        });
      });
    return () => controller.abort();
  }, [accessToken, navigate, roomId]);

  const board = useWhiteboardSocket({
    roomId,
    password,
    accessToken: accessToken ?? "",
  });
  const currentPeer = board.peers.find((peer) => peer.id === board.clientId);
  const uploadImage = useCallback(
    (file: File) => uploadRoomImage(roomId, file, accessToken ?? ""),
    [accessToken, roomId],
  );
  useEffect(() => {
    if (!pasteError) return;
    const timer = setTimeout(() => setPasteError(null), 4000);
    return () => clearTimeout(timer);
  }, [pasteError]);
  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented || shareOpen) return;
      const target = event.target;
      if (
        target instanceof HTMLElement &&
        (target.isContentEditable ||
          target.closest("input, textarea, select, [contenteditable='true']"))
      ) {
        return;
      }

      if (
        (event.ctrlKey || event.metaKey) &&
        !event.altKey &&
        !event.shiftKey &&
        event.key.toLowerCase() === "z"
      ) {
        if (board.status === "connected" && board.undo()) event.preventDefault();
        return;
      }
      if (event.ctrlKey || event.metaKey || event.altKey || event.repeat) return;

      const key = event.key.toLowerCase();
      if (key === "e") setTool("eraser");
      if (key === "p") setTool("draw");
      if (key === "s") setTool("select");
      if (key === "n") setTool("note");
      if (key === "t") setTool("text");
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [board.status, board.undo, shareOpen]);
  const needsPassword =
    password === null ||
    (board.status === "error" && board.error?.includes("password"));

  const submitPassword = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setPassword(passwordInput);
    setPasswordInput("");
  };

  if (roomCheck.status !== "ready") {
    return (
      <main className="join-page">
        <section className="join-card">
          <a className="brand" href="/">
            <span className="brand-mark">c</span>
            <span>canvas</span>
          </a>
          {roomCheck.status === "checking" ? (
            <p>Checking this room…</p>
          ) : (
            <>
              <h1>Room unavailable</h1>
              <p className="form-error">{roomCheck.message}</p>
              <button
                className="back-link"
                type="button"
                onClick={() => navigate("/")}
              >
                Back to home
              </button>
            </>
          )}
        </section>
      </main>
    );
  }

  if (needsPassword) {
    return (
      <main className="join-page">
        <form className="join-card" onSubmit={submitPassword}>
          <a className="brand" href="/">
            <span className="brand-mark">c</span>
            <span>canvas</span>
          </a>
          <h1>Come on in.</h1>
          <p>Enter the password shared by the person who invited you.</p>
          <label>
            Room password
            <input
              autoFocus
              type="password"
              value={passwordInput}
              onChange={(event) => setPasswordInput(event.target.value)}
              placeholder="Enter password"
              required
            />
          </label>
          {board.error && <p className="form-error">{board.error}</p>}
          <button className="primary-button">Join the whiteboard <span>↗</span></button>
          <button className="back-link" type="button" onClick={() => navigate("/")}>
            Back to home
          </button>
        </form>
      </main>
    );
  }

  return (
    <main className="room-page">
      <Toolbar
        status={board.status}
        peerCount={board.peers.length}
        onPeople={() => setPeopleOpen(true)}
        color={color}
        width={width}
        textSize={textSize}
        tool={tool}
        onToolChange={setTool}
        onColorChange={setColor}
        onWidthChange={setWidth}
        onTextSizeChange={setTextSize}
        onShare={() => setShareOpen(true)}
        onExport={() =>
          downloadBoardFile(
            {
              strokes: board.strokes,
              notes: board.notes,
              texts: board.texts,
              images: board.images,
            },
            roomId,
          )
        }
        onImport={(replacement) => {
          if (
            (board.strokes.length === 0 &&
              board.notes.length === 0 &&
              board.texts.length === 0 &&
              board.images.length === 0) ||
            window.confirm("Replace the current board with the imported board?")
          ) {
            board.replaceBoard(replacement);
          }
        }}
      />
      <div className="board-frame">
        <CanvasStage
          strokes={board.strokes}
          notes={board.notes}
          texts={board.texts}
          images={board.images}
          remoteCursors={board.remoteCursors}
          disabled={board.status !== "connected"}
          color={color}
          width={width}
          textSize={textSize}
          zoom={zoom}
          tool={tool}
          onStrokeStart={board.startStroke}
          onStrokePoints={board.addPoints}
          onStrokeEnd={board.endStroke}
          onStrokeUpdate={board.updateStroke}
          onStrokesDelete={board.deleteStrokes}
          onEraseStart={board.beginErase}
          onEraseEnd={board.endErase}
          onNoteCreate={board.createNote}
          onNoteUpdate={board.updateNote}
          onNoteDelete={board.deleteNote}
          onTextCreate={board.createText}
          onTextUpdate={board.updateText}
          onTextDelete={board.deleteText}
          onTextDiscard={board.discardText}
          onImageCreate={board.createImage}
          onImageUpdate={board.updateImage}
          onImageDelete={board.deleteImage}
          onImageUpload={uploadImage}
          onPasteError={setPasteError}
          onZoomChange={setZoom}
          onCursorMove={board.sendCursorPosition}
          onCursorLeave={board.leaveCursor}
        />
        <div className="zoom-controls" aria-label="Canvas zoom controls">
          <button
            aria-label="Zoom out"
            title="Zoom out"
            onClick={() => setZoom((current) => Math.max(0.2, current / 1.2))}
          >
            −
          </button>
          <button
            className="zoom-level"
            aria-label="Reset zoom to 100 percent"
            title="Reset zoom"
            onClick={() => setZoom(1)}
          >
            {Math.round(zoom * 100)}%
          </button>
          <button
            aria-label="Zoom in"
            title="Zoom in"
            onClick={() => setZoom((current) => Math.min(4, current * 1.2))}
          >
            +
          </button>
          <span className="zoom-divider" />
          <button
            aria-label="Reset zoom"
            title="Reset zoom"
            onClick={() => setZoom(1)}
          >
            ⛶
          </button>
        </div>
        {pasteError && (
          <div className="board-toast" role="alert">
            {pasteError}
          </div>
        )}
        {board.status !== "connected" && (
          <div className="board-message">
            {board.status === "error"
              ? board.error
              : "Connecting to your shared space…"}
          </div>
        )}
      </div>
      {shareOpen && password && (
        <ShareModal
          roomUrl={roomUrl}
          password={password}
          onClose={() => setShareOpen(false)}
        />
      )}
      {peopleOpen && accessToken && (
        <PeopleMenu
          roomId={roomId}
          accessToken={accessToken}
          peers={board.peers}
          currentUserId={currentPeer?.user_id ?? ""}
          isAdmin={currentPeer?.is_admin ?? false}
          onPasswordChanged={setPassword}
          onClose={() => setPeopleOpen(false)}
        />
      )}
    </main>
  );
}
