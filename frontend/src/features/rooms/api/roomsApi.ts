import { apiUrl } from "../../../lib/config";

export async function createRoom(password: string): Promise<{ room_id: string }> {
  const response = await fetch(apiUrl("/api/rooms"), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ password }),
  });
  if (!response.ok) {
    throw new Error("Could not create a room. Please try again.");
  }
  return response.json();
}

export async function checkRoomExists(
  roomId: string,
  signal: AbortSignal,
): Promise<void> {
  const response = await fetch(
    apiUrl(`/api/rooms/${encodeURIComponent(roomId)}`),
    { signal },
  );
  if (response.status === 404) {
    throw new Error("This room does not exist or is no longer available.");
  }
  if (!response.ok) {
    throw new Error("Could not verify this room. Please try again.");
  }
}
