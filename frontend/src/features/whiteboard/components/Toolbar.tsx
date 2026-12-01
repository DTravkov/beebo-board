import { useState } from "react";
import type { CSSProperties } from "react";
import type { Tool } from "../types/board";

type ToolbarProps = {
  status: string;
  peerCount: number;
  color: string;
  width: number;
  tool: Tool;
  onToolChange: (tool: Tool) => void;
  onColorChange: (color: string) => void;
  onWidthChange: (width: number) => void;
  onShare: () => void;
  onClear: () => void;
};

const colors = ["#20252b", "#e05a47", "#4382d7", "#83a84d"];
const tools: { id: Tool; icon: string; label: string }[] = [
  { id: "select", icon: "↖", label: "Select and move" },
  { id: "draw", icon: "✎", label: "Pen" },
  { id: "eraser", icon: "⌫", label: "Eraser" },
];

export default function Toolbar({
  status,
  peerCount,
  color,
  width,
  tool,
  onToolChange,
  onColorChange,
  onWidthChange,
  onShare,
  onClear,
}: ToolbarProps) {
  const [confirmClear, setConfirmClear] = useState(false);
  const connected = status === "connected";

  const clearBoard = () => {
    if (confirmClear) {
      onClear();
      setConfirmClear(false);
    } else {
      setConfirmClear(true);
      window.setTimeout(() => setConfirmClear(false), 3500);
    }
  };

  return (
    <>
      <header className="workspace-header">
        <a className="brand" href="/" aria-label="Beebo home">
          <span className="brand-mark">b</span>
          <span>beebo.</span>
        </a>
        <div className="board-heading">
          <span className="workspace-switch">▦ &nbsp; My workspace</span>
          <span className="heading-divider" />
          <div className="board-heading-title">
            <span className="board-title">Board 1</span>
            <span className="board-meta">
              <span className={`connection-dot${connected ? " online" : ""}`} />
              {connected ? "Session only" : status === "error" ? "Connection issue" : "Reconnecting"}
              <span className="meta-divider">·</span>
              {peerCount} {peerCount === 1 ? "person" : "people"}
            </span>
          </div>
        </div>
        <div className="header-actions">
          <span className="presence-summary">
            <span className={`connection-dot${connected ? " online" : ""}`} />
            {connected ? "Live" : status === "error" ? "Issue" : "Offline"}
          </span>
          <button className="share-button" onClick={onShare}>
            <span aria-hidden="true">↗</span> Share board
          </button>
        </div>
      </header>

      <aside className="tool-dock" aria-label="Whiteboard tools">
        <div className="tool-buttons">
          {tools.map((option) => (
            <button
              key={option.id}
              className={`tool-button${tool === option.id ? " selected" : ""}`}
              onClick={() => onToolChange(option.id)}
              aria-label={option.label}
              aria-pressed={tool === option.id}
              title={option.label}
            >
              <span aria-hidden="true">{option.icon}</span>
            </button>
          ))}
        </div>
        <span className="dock-divider" />
        <div className="color-options" aria-label="Ink color">
          {colors.map((option) => (
            <button
              key={option}
              className={`color-swatch${color === option ? " selected" : ""}`}
              style={{ "--swatch": option } as CSSProperties}
              onClick={() => onColorChange(option)}
              aria-label={`Set ink color ${option}`}
              aria-pressed={color === option}
              title={`Ink ${option}`}
            />
          ))}
        </div>
        <label className="width-control">
          <span className="sr-only">Pen size</span>
          <input
            type="range"
            min="2"
            max="18"
            value={width}
            onChange={(event) => onWidthChange(Number(event.target.value))}
          />
          <span className="width-caption">{width}px</span>
        </label>
        <button className="clear-tool" onClick={clearBoard}>
          {confirmClear ? "Confirm clear?" : "Clear board"}
        </button>
      </aside>
    </>
  );
}
