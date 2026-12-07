import { FormEvent, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { createRoom } from "../features/rooms/api/roomsApi";
import { useAuth } from "../features/auth/AuthContext";
import AuthPanel from "../features/auth/components/AuthPanel";

type RedirectState = {
  from?: { pathname: string; search?: string; hash?: string };
};

export default function CreatePage() {
  const navigate = useNavigate();
  const location = useLocation();
  const { accessToken, signIn, signOut } = useAuth();
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);

  const handleCreate = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setCreating(true);
    setError(null);
    try {
      if (!accessToken) throw new Error("Please sign in to create a room.");
      const room = await createRoom(password, accessToken);
      navigate(`/r/${room.room_id}`, { state: { password } });
    } catch (caught) {
      setError(
        caught instanceof Error ? caught.message : "Could not create a room.",
      );
    } finally {
      setCreating(false);
    }
  };

  const handleAuthenticated = (token: string) => {
    signIn(token);
    const from = (location.state as RedirectState | null)?.from;
    if (from) {
      navigate(`${from.pathname}${from.search ?? ""}${from.hash ?? ""}`, {
        replace: true,
      });
    }
  };

  if (!accessToken) {
    return <AuthPanel onAuthenticated={handleAuthenticated} />;
  }

  return (
    <main className="home-page">
      <header className="workspace-header">
        <a className="brand" href="/" aria-label="Beebo home">
          <span className="brand-mark">b</span>
          <span>beebo.</span>
        </a>
        <button className="auth-signout" type="button" onClick={signOut}>
          Sign out
        </button>
      </header>
      <section className="hero">
        <div className="hero-copy">
          <h1>Create a whiteboard</h1>
          <form className="create-card" onSubmit={handleCreate}>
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
