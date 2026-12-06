import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { useAuth } from "../features/auth/AuthContext";
import { listMyRooms } from "../features/rooms/api/roomsApi";
import type { OwnedRoom } from "../features/rooms/api/roomsApi";

export default function HomePage() {
  const { accessToken, signOut } = useAuth();
  const [rooms, setRooms] = useState<OwnedRoom[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!accessToken) return;
    const controller = new AbortController();
    setError(null);
    listMyRooms(accessToken, controller.signal)
      .then(setRooms)
      .catch((caught: unknown) => {
        if (controller.signal.aborted) return;
        setError(
          caught instanceof Error ? caught.message : "Could not load your boards.",
        );
      });
    return () => controller.abort();
  }, [accessToken]);

  return (
    <main className="home-page">
      <header className="workspace-header">
        <Link className="brand" to="/" aria-label="Beebo home">
          <span className="brand-mark">b</span>
          <span>beebo.</span>
        </Link>
        <div className="header-actions">
          {accessToken && (
            <button className="auth-signout" type="button" onClick={signOut}>
              Sign out
            </button>
          )}
          <Link className="header-create" to="/create">
            Create
          </Link>
        </div>
      </header>
      {accessToken && (
        <section className="my-boards">
          <h1>Your boards</h1>
          {error && <p className="form-error">{error}</p>}
          {!error && rooms === null && <p className="my-boards-empty">Loading…</p>}
          {rooms?.length === 0 && (
            <p className="my-boards-empty">
              No boards yet. <Link to="/create">Create one</Link>.
            </p>
          )}
          {rooms && rooms.length > 0 && (
            <ul className="my-boards-list">
              {rooms.map((room) => (
                <li key={room.room_id}>
                  <Link to={`/r/${room.room_id}`}>
                    <span>Board {room.room_id.slice(0, 8)}</span>
                    <time dateTime={room.created_at}>
                      {new Date(room.created_at).toLocaleString()}
                    </time>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}
    </main>
  );
}
