import { useState } from "react";
import type { CSSProperties } from "react";
import type { Tool } from "../types/board";
import type { Stroke } from "../types/board";
import { readBoardFile } from "../utils/boardFile";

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
  onExport: () => void;
  onImport: (strokes: Stroke[]) => void;
};

const colors = ["#34473d", "#e05a47", "#4382d7"];
const tools: { id: Tool; icon: string; label: string }[] = [
  { id: "select", icon: "↖", label: "Select and move" },
  { id: "pan", icon: "✋︎", label: "Hand and pan" },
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
  onExport,
  onImport,
}: ToolbarProps) {
  const [confirmClear, setConfirmClear] = useState(false);
  const [fileError, setFileError] = useState("");
  const connected = status === "connected";

  const importBoard = async (file: File | undefined) => {
    if (!file) return;
    setFileError("");
    try {
      onImport(await readBoardFile(file));
    } catch (error) {
      setFileError(error instanceof Error ? error.message : "Could not import board.");
    }
  };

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
        <div className="header-actions">
          {fileError && (
            <span className="file-status" role="alert" title={fileError}>
              Import failed
            </span>
          )}
          <button
            className="share-button"
            type="button"
            onClick={onExport}
            disabled={!connected}
          >
            Export
          </button>
          <label className={`share-button${connected ? "" : " disabled"}`}>
            Import
            <input
              className="sr-only"
              type="file"
              accept=".json,application/json"
              disabled={!connected}
              onChange={(event) => {
                void importBoard(event.target.files?.[0]);
                event.target.value = "";
              }}
            />
          </label>
          <div className="presence-summary">
            <span
              className={`connection-dot${connected ? " online" : ""}`}
              aria-hidden="true"
            />
            <span className="presence-details">
              <span className="presence-label">
                {connected ? "Live" : status === "error" ? "Issue" : "Offline"}
              </span>
              <span className="presence-count">
                {peerCount} {peerCount === 1 ? "person" : "people"}
              </span>
            </span>
          </div>
          <button className="share-button" onClick={onShare}>
            <span aria-hidden="true">↗</span> Share board
          </button>
        </div>
      </header>

      <aside className="workspace-rail" aria-label="Whiteboard tools">
        <div className="rail-tools">
          {tools.map((option) => (
            <button
              key={option.id}
              className={`tool-button${tool === option.id ? " selected" : ""}`}
              onClick={() => onToolChange(option.id)}
              aria-label={option.label}
              aria-pressed={tool === option.id}
              type="button"
              title={option.label}
            >
              <span aria-hidden="true">{option.icon}</span>
            </button>
          ))}
        </div>
        <button
          className="rail-clear"
          onClick={clearBoard}
          type="button"
          aria-label={confirmClear ? "Confirm clear board" : "Clear board"}
          title={confirmClear ? "Confirm clear board" : "Clear board"}
        >
          <span aria-hidden="true">{confirmClear ? "!" : "⌫"}</span>
        </button>
      </aside>
      {tool === "draw" && (
        <section className="draw-settings" aria-label="Pen size and color">
          <div className="draw-settings-title">
            <span className="pen-badge" aria-hidden="true">✎</span>
            <span>Pen settings</span>
          </div>
          <label className="width-control">
            <span className="width-label">
              <span>Pen size</span>
              <span>{width}px</span>
            </span>
            <input
              type="range"
              min="2"
              max="18"
              value={width}
              onChange={(event) => onWidthChange(Number(event.target.value))}
            />
          </label>
          <div className="color-options" aria-label="Ink color">
            {colors.map((option) => (
              <button
                key={option}
                className={`color-swatch${color === option ? " selected" : ""}`}
                style={{ "--swatch": option } as CSSProperties}
                onClick={() => onColorChange(option)}
                aria-label={`Set ink color ${option}`}
                aria-pressed={color === option}
                type="button"
                title={`Ink ${option}`}
              />
            ))}
            <label className="color-wheel-button" title="Choose a custom color">
              <span aria-hidden="true">+</span>
              <input
                type="color"
                value={color}
                onChange={(event) => onColorChange(event.target.value)}
                aria-label="Choose a custom pen color"
              />
            </label>
          </div>
        </section>
      )}
    </>
  );
}
