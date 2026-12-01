import { useState } from "react";
import type { CSSProperties } from "react";

type ToolbarProps = {
  status: string;
  peerCount: number;
  color: string;
  width: number;
  onColorChange: (color: string) => void;
  onWidthChange: (width: number) => void;
  onShare: () => void;
  onClear: () => void;
};

const colors = ["#20252b", "#e05a47", "#33836c", "#4382d7", "#ad68c7"];

export default function Toolbar({
  status,
  peerCount,
  color,
  width,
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
    <header className="toolbar">
      <a className="brand" href="/" aria-label="Canvas home">
        <span className="brand-mark">c</span>
        <span>canvas</span>
      </a>
      <div className="toolbar-tools">
        <div className="tool-group" aria-label="Ink color">
          {colors.map((option) => (
            <button
              key={option}
              className={`color-swatch${color === option ? " selected" : ""}`}
              style={{ "--swatch": option } as CSSProperties}
              onClick={() => onColorChange(option)}
              aria-label={`Set ink color ${option}`}
              aria-pressed={color === option}
            />
          ))}
        </div>
        <span className="tool-divider" />
        <label className="width-control">
          <span className="sr-only">Brush size</span>
          <input
            type="range"
            min="2"
            max="18"
            value={width}
            onChange={(event) => onWidthChange(Number(event.target.value))}
          />
        </label>
        <span className="tool-divider" />
        <button className="text-button clear-button" onClick={clearBoard}>
          {confirmClear ? "Confirm clear?" : "Clear board"}
        </button>
      </div>
      <div className="toolbar-actions">
        <div className="presence-summary">
          <span className={`connection-dot${connected ? " online" : ""}`} />
          <span>{connected ? "Live" : status === "error" ? "Issue" : "Reconnecting"}</span>
          <span className="presence-count">{peerCount}</span>
        </div>
        <button className="share-button" onClick={onShare}>
          <span aria-hidden="true">↗</span> Share
        </button>
      </div>
    </header>
  );
}
