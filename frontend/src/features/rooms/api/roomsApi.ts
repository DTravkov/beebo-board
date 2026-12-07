import { apiUrl } from "../../../lib/config";

export type BannedUser = { user_id: string; username: string };
export type OwnedRoom = { room_id: string; created_at: string };

function authHeaders(accessToken: string, json = false): HeadersInit {
  return {
    Authorization: `Bearer ${accessToken}`,
    ...(json ? { "Content-Type": "application/json" } : {}),
  };
}

export async function createRoom(
  password: string,
  accessToken: string,
): Promise<{ room_id: string }> {
  const response = await fetch(apiUrl("/api/rooms"), {
    method: "POST",
    headers: authHeaders(accessToken, true),
    body: JSON.stringify({ password }),
  });
  if (!response.ok) {
    throw new Error("Could not create a room. Please try again.");
  }
  return response.json();
}

/** Rooms the signed-in user owns, newest first. */
export async function listMyRooms(
  accessToken: string,
  signal: AbortSignal,
): Promise<OwnedRoom[]> {
  const response = await fetch(apiUrl("/api/rooms"), {
    signal,
    headers: authHeaders(accessToken),
  });
  if (!response.ok) throw new Error("Could not load your boards.");
  return response.json();
}

export async function checkRoomExists(
  roomId: string,
  signal: AbortSignal,
  accessToken: string,
): Promise<void> {
  const response = await fetch(
    apiUrl(`/api/rooms/${encodeURIComponent(roomId)}`),
    { signal, headers: authHeaders(accessToken) },
  );
  if (response.status === 404) {
    throw new Error("This room does not exist or is no longer available.");
  }
  if (!response.ok) {
    throw new Error("Could not verify this room. Please try again.");
  }
}

async function adminRequest(
  roomId: string,
  path: string,
  accessToken: string,
  method: string,
  body?: object,
): Promise<Response> {
  const response = await fetch(
    apiUrl(`/api/rooms/${encodeURIComponent(roomId)}${path}`),
    {
      method,
      headers: authHeaders(accessToken, body !== undefined),
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    },
  );
  if (!response.ok) {
    throw new Error("Could not update room settings. Please try again.");
  }
  return response;
}

export async function getBannedUsers(
  roomId: string,
  accessToken: string,
): Promise<BannedUser[]> {
  const response = await adminRequest(roomId, "/banned", accessToken, "GET");
  return response.json();
}

export async function banRoomUser(
  roomId: string,
  userId: string,
  accessToken: string,
): Promise<void> {
  await adminRequest(roomId, "/banned", accessToken, "POST", {
    user_id: userId,
  });
}

export async function unbanRoomUser(
  roomId: string,
  userId: string,
  accessToken: string,
): Promise<void> {
  await adminRequest(
    roomId,
    `/banned/${encodeURIComponent(userId)}`,
    accessToken,
    "DELETE",
  );
}

export async function changeRoomPassword(
  roomId: string,
  password: string,
  accessToken: string,
): Promise<void> {
  await adminRequest(roomId, "/password", accessToken, "PUT", { password });
}

export async function transferRoomAdmin(
  roomId: string,
  userId: string,
  accessToken: string,
): Promise<void> {
  await adminRequest(roomId, "/admin", accessToken, "PUT", {
    user_id: userId,
  });
}
