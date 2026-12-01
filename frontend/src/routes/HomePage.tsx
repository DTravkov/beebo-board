import { FormEvent, useState } from "react";
import { useNavigate } from "react-router-dom";
import { createRoom } from "../features/rooms/api/roomsApi";

export default function HomePage() {
  const navigate = useNavigate();
  const [password, setPassword] = useState("");
  const [name, setName] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);

  const handleCreate = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setCreating(true);
    setError(null);
    try {
      const room = await createRoom(password);
      navigate(`/r/${room.room_id}`, { state: { password, name } });
    } catch (caught) {
      setError(
        caught instanceof Error ? caught.message : "Could not create a room.",
      );
    } finally {
      setCreating(false);
    }
  };

  return (
    <main className="home-page">
      <nav className="home-nav">
        <a className="brand" href="/">
          <span className="brand-mark">c</span>
          <span>canvas</span>
        </a>
        <span className="nav-note">A little space to think together</span>
      </nav>

      <section className="hero">
        <div className="hero-copy">
          <span className="eyebrow"><span /> YOUR SHARED SPACE</span>
          <h1>Good ideas<br />take <em>shape</em> together.</h1>
          <p>
            A calm, shared whiteboard for sketching out what’s next. No sign-up,
            no setup — just invite your people and start drawing.
          </p>
          <form className="create-card" onSubmit={handleCreate}>
            <label>
              Your name
              <input
                value={name}
                onChange={(event) => setName(event.target.value)}
                placeholder="How should we call you?"
                maxLength={32}
              />
            </label>
            <label>
              Choose a room password
              <input
                type="password"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                placeholder="Share this with your collaborators"
                minLength={1}
                maxLength={128}
                required
              />
            </label>
            <button className="primary-button" disabled={creating}>
              {creating ? "Making your room…" : "Create a whiteboard"}
              <span aria-hidden="true">↗</span>
            </button>
            {error && <p className="form-error">{error}</p>}
            <span className="form-footnote">Private by password. Yours to share.</span>
          </form>
        </div>
        <div className="hero-art" aria-hidden="true">
          <div className="paper paper-back">
            <span className="art-line art-line-one" />
            <span className="art-line art-line-two" />
            <span className="art-dot" />
          </div>
          <div className="paper paper-front">
            <span className="art-label">A thought in progress</span>
            <span className="art-loop" />
            <span className="art-arrow">↗</span>
            <span className="art-underline" />
          </div>
          <div className="art-sticker">made<br />together</div>
          <div className="sparkle sparkle-one">✳</div>
          <div className="sparkle sparkle-two">✳</div>
        </div>
      </section>
      <footer className="home-footer">
        <span>Open a room. Bring an idea.</span>
        <span>Drawn together, wherever you are.</span>
      </footer>
    </main>
  );
}
