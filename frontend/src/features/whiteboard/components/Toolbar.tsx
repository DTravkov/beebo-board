import { useState } from "react";
import type { CSSProperties } from "react";
import type { Tool } from "../types/board";
import { readBoardFile } from "../utils/boardFile";
import type { BoardContents } from "../utils/boardFile";

type ToolbarProps = {
  status: string;
  peerCount: number;
  onPeople: () => void;
  color: string;
  width: number;
  textSize: number;
  tool: Tool;
  onToolChange: (tool: Tool) => void;
  onColorChange: (color: string) => void;
  onWidthChange: (width: number) => void;
  onTextSizeChange: (size: number) => void;
  onShare: () => void;
  onExport: () => void;
  onImport: (board: BoardContents) => void;
};

const colors = ["#34473d", "#e05a47", "#4382d7"];
const tools: { id: Tool; icon: string; label: string }[] = [
  { id: "select", icon: "↖", label: "Select and move" },
  { id: "pan", icon: "✋︎", label: "Hand and pan" },
  { id: "draw", icon: "✎", label: "Pen (P)" },
  { id: "eraser", icon: "⌫", label: "Eraser (E)" },
  { id: "note", icon: "▤", label: "Add note" },
  { id: "text", icon: "T", label: "Text (T)" },
];

export default function Toolbar({
  status,
  peerCount,
  onPeople,
  color,
  width,
  textSize,
  tool,
  onToolChange,
  onColorChange,
  onWidthChange,
  onTextSizeChange,
  onShare,
  onExport,
  onImport,
}: ToolbarProps) {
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
          <button
            className="share-button"
            type="button"
            onClick={onPeople}
            disabled={!connected}
          >
            People
          </button>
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
      </aside>
      {(tool === "draw" || tool === "text") && (
        <section
          className="draw-settings"
          aria-label={tool === "draw" ? "Pen size and color" : "Text size and color"}
        >
          <div className="draw-settings-title">
            <span className="pen-badge" aria-hidden="true">
              {tool === "draw" ? "✎" : "T"}
            </span>
            <span>{tool === "draw" ? "Pen settings" : "Text settings"}</span>
          </div>
          {tool === "draw" ? (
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
          ) : (
            <label className="width-control">
              <span className="width-label">
                <span>Text size</span>
                <span>{textSize}px</span>
              </span>
              <input
                type="range"
                min="12"
                max="96"
                step="2"
                value={textSize}
                onChange={(event) => onTextSizeChange(Number(event.target.value))}
              />
            </label>
          )}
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
