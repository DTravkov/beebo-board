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
      <header className="workspace-header">
        <a className="brand" href="/" aria-label="Beebo home">
          <span className="brand-mark">b</span>
          <span>beebo.</span>
        </a>
      </header>
      <section className="hero">
        <div className="hero-copy">
          <h1>Create a whiteboard</h1>
          <form className="create-card" onSubmit={handleCreate}>
            <label>
              Your name
              <input
                value={name}
                onChange={(event) => setName(event.target.value)}
                placeholder="Nickname"
                maxLength={32}
              />
            </label>
            <label>
              Room password
              <input
                type="password"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                placeholder="Password"
                minLength={1}
                maxLength={128}
                required
              />
            </label>
            <button className="primary-button" disabled={creating}>
              {creating ? "Creating room…" : "Create room"}
            </button>
            {error && <p className="form-error">{error}</p>}
          </form>
        </div>
      </section>
    </main>
  );
}
