import { FormEvent, useEffect, useState } from "react";
import {
  banRoomUser,
  changeRoomPassword,
  getBannedUsers,
  transferRoomAdmin,
  unbanRoomUser,
} from "../../rooms/api/roomsApi";
import type { BannedUser } from "../../rooms/api/roomsApi";
import type { Peer } from "../types/board";

type PeopleMenuProps = {
  roomId: string;
  accessToken: string;
  peers: Peer[];
  currentUserId: string;
  isAdmin: boolean;
  onPasswordChanged: (password: string) => void;
  onClose: () => void;
};

function getErrorMessage(error: unknown): string {
  return error instanceof Error
    ? error.message
    : "Could not update room settings. Please try again.";
}

export default function PeopleMenu({
  roomId,
  accessToken,
  peers,
  currentUserId,
  isAdmin,
  onPasswordChanged,
  onClose,
}: PeopleMenuProps) {
  const [bannedUsers, setBannedUsers] = useState<BannedUser[]>([]);
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const connectedPeople = Array.from(
    new Map(peers.map((peer) => [peer.user_id, peer])).values(),
  );

  useEffect(() => {
    if (!isAdmin) return;
    let active = true;
    getBannedUsers(roomId, accessToken)
      .then((users) => {
        if (active) setBannedUsers(users);
      })
      .catch((caught: unknown) => {
        if (active) setError(getErrorMessage(caught));
      });
    return () => {
      active = false;
    };
  }, [accessToken, isAdmin, roomId]);

  const runAction = async (
    action: () => Promise<void>,
    successMessage: string,
  ) => {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await action();
      setNotice(successMessage);
    } catch (caught) {
      setError(getErrorMessage(caught));
    } finally {
      setBusy(false);
    }
  };

  const handlePasswordChange = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!password) return;
    await runAction(
      async () => {
        await changeRoomPassword(roomId, password, accessToken);
        onPasswordChanged(password);
        setPassword("");
      },
      "Room password updated.",
    );
  };

  return (
    <div className="modal-backdrop" onMouseDown={onClose}>
      <section
        className="people-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="people-title"
        onMouseDown={(event) => event.stopPropagation()}
      >
        <button
          className="modal-close"
          type="button"
          onClick={onClose}
          aria-label="Close people menu"
        >
          ×
        </button>
        <div className="modal-icon" aria-hidden="true">♙</div>
        <h2 id="people-title">People in this room</h2>
        <p>Connected members and room access.</p>

        <ul className="people-list">
          {connectedPeople.map((peer) => (
            <li key={peer.id}>
              <span>{peer.name}</span>
              {peer.is_admin && <span className="people-admin">Admin</span>}
              {isAdmin &&
                peer.user_id !== currentUserId &&
                !peer.is_admin && (
                  <span className="people-actions">
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() =>
                        void runAction(
                          () =>
                            transferRoomAdmin(
                              roomId,
                              peer.user_id,
                              accessToken,
                            ),
                          `Admin rights transferred to ${peer.name}.`,
                        )
                      }
                    >
                      Make admin
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() =>
                        void runAction(
                          async () => {
                            await banRoomUser(
                              roomId,
                              peer.user_id,
                              accessToken,
                            );
                            setBannedUsers((current) => [
                              ...current,
                              { user_id: peer.user_id, username: peer.name },
                            ]);
                          },
                          `${peer.name} was banned.`,
                        )
                      }
                    >
                      Ban
                    </button>
                  </span>
                )}
            </li>
          ))}
          {connectedPeople.length === 0 && <li>No one is connected.</li>}
        </ul>

        {isAdmin && (
          <>
            <form className="people-password-form" onSubmit={handlePasswordChange}>
              <label>
                Change room password
                <input
                  type="password"
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  minLength={1}
                  maxLength={128}
                  required
                />
              </label>
              <button className="primary-button" disabled={busy}>
                Update password
              </button>
            </form>

            <section className="people-banned">
              <h3>Banned users</h3>
              {bannedUsers.length === 0 ? (
                <p>No banned users.</p>
              ) : (
                <ul className="people-list">
                  {bannedUsers.map((bannedUser) => (
                    <li key={bannedUser.user_id}>
                      <span>{bannedUser.username}</span>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() =>
                          void runAction(
                            async () => {
                              await unbanRoomUser(
                                roomId,
                                bannedUser.user_id,
                                accessToken,
                              );
                              setBannedUsers((current) =>
                                current.filter(
                                  (item) => item.user_id !== bannedUser.user_id,
                                ),
                              );
                            },
                            `${bannedUser.username} was unbanned.`,
                          )
                        }
                      >
                        Unban
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </>
        )}

        {error && <p className="form-error" role="alert">{error}</p>}
        {notice && <p className="people-notice" role="status">{notice}</p>}
      </section>
    </div>
  );
}
