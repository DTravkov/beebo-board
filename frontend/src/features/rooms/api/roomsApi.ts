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
