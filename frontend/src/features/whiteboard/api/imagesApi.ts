import { apiUrl } from "../../../lib/config";

/** Uploads an image to the room and returns the path it is served at. */
export async function uploadRoomImage(
  roomId: string,
  file: Blob,
  accessToken: string,
): Promise<string> {
  const response = await fetch(
    apiUrl(`/api/rooms/${encodeURIComponent(roomId)}/images`),
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${accessToken}`,
        "Content-Type": file.type || "application/octet-stream",
      },
      body: file,
    },
  );
  if (response.status === 413) throw new Error("Image is too large (max 10 MB).");
  if (response.status === 415) {
    throw new Error("Only PNG, JPEG, GIF and WebP images can be pasted.");
  }
  if (!response.ok) throw new Error("Could not upload the image.");
  const { src } = (await response.json()) as { src: string };
  return src;
}

/**
 * Images uploaded to this server are stored as "/api/images/…", which must be
 * resolved against the API origin (it differs from the page origin in dev).
 */
export function resolveImageSrc(src: string): string {
  return src.startsWith("/") ? apiUrl(src) : src;
}
