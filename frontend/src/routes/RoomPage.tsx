import { FormEvent, useMemo, useState } from "react";
import { useLocation, useNavigate, useParams } from "react-router-dom";
import CanvasStage from "../features/whiteboard/components/CanvasStage";
import ShareModal from "../features/whiteboard/components/ShareModal";
import Toolbar from "../features/whiteboard/components/Toolbar";
import { useWhiteboardSocket } from "../features/whiteboard/hooks/useWhiteboardSocket";

type NavigationState = { password?: string; name?: string };

export default function RoomPage() {
  const { roomId = "" } = useParams();
  const location = useLocation();
  const navigate = useNavigate();
  const navigationState = (location.state as NavigationState | null) ?? null;
  const [password, setPassword] = useState<string | null>(
    navigationState?.password ?? null,
  );
  const [passwordInput, setPasswordInput] = useState("");
  const [name, setName] = useState(navigationState?.name ?? "");
  const [color, setColor] = useState("#20252b");
  const [width, setWidth] = useState(5);
  const [shareOpen, setShareOpen] = useState(false);
  const roomUrl = useMemo(() => window.location.href.split("#")[0], []);

  const board = useWhiteboardSocket({ roomId, password, name: name || "Guest" });
  const needsPassword =
    password === null ||
    (board.status === "error" && board.error?.includes("password"));

  const submitPassword = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setPassword(passwordInput);
    setPasswordInput("");
  };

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
            Your name
            <input
              value={name}
              onChange={(event) => setName(event.target.value)}
              placeholder="Your name"
              maxLength={32}
            />
          </label>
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
        color={color}
        width={width}
        onColorChange={setColor}
        onWidthChange={setWidth}
        onShare={() => setShareOpen(true)}
        onClear={board.clearBoard}
      />
      <div className="board-frame">
        <CanvasStage
          strokes={board.strokes}
          disabled={board.status !== "connected"}
          color={color}
          width={width}
          onStrokeStart={board.startStroke}
          onStrokePoints={board.addPoints}
          onStrokeEnd={board.endStroke}
        />
        {board.status !== "connected" && (
          <div className="board-message">
            {board.status === "error"
              ? board.error
              : "Connecting to your shared space…"}
          </div>
        )}
      </div>
      <div className="board-footer">
        <span>Room <strong>{roomId.slice(0, 8)}</strong></span>
        <span>{board.peers.map((peer) => peer.name).filter(Boolean).join(" · ") || "Just you for now"}</span>
        <span>Made for making things</span>
      </div>
      {shareOpen && password && (
        <ShareModal
          roomUrl={roomUrl}
          password={password}
          onClose={() => setShareOpen(false)}
        />
      )}
    </main>
  );
}
