import { useState } from "react";

type ShareModalProps = {
  roomUrl: string;
  password: string;
  onClose: () => void;
};

export default function ShareModal({
  roomUrl,
  password,
  onClose,
}: ShareModalProps) {
  const [copied, setCopied] = useState(false);
  const [copyError, setCopyError] = useState<string | null>(null);

  const copyInvite = async () => {
    try {
      await navigator.clipboard.writeText(
        `Whiteboard: ${roomUrl}\nRoom password: ${password}`,
      );
      setCopied(true);
      setCopyError(null);
    } catch {
      setCopyError("Clipboard access failed. Copy the link and password manually.");
    }
  };

  return (
    <div className="modal-backdrop" onMouseDown={onClose}>
      <section
        className="share-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="share-title"
        onMouseDown={(event) => event.stopPropagation()}
      >
        <button className="modal-close" onClick={onClose} aria-label="Close dialog">
          ×
        </button>
        <div className="modal-icon">↗</div>
        <h2 id="share-title">Invite your people</h2>
        <p>Share both the link and password with people you want in this room.</p>
        <label>
          Room link
          <input readOnly value={roomUrl} onFocus={(event) => event.target.select()} />
        </label>
        <label>
          Room password
          <input readOnly value={password} onFocus={(event) => event.target.select()} />
        </label>
        <button className="primary-button modal-copy" onClick={copyInvite}>
          {copied ? "Invite copied" : "Copy invite details"}
        </button>
        {copyError && <p className="form-error">{copyError}</p>}
        <p className="privacy-note">Anyone with these details can join and edit.</p>
      </section>
    </div>
  );
}
