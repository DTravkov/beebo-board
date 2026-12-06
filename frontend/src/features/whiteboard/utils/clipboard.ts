export const MAX_TEXT_LENGTH = 10000;
const MAX_PASTED_TEXT_WIDTH = 800;
const TEXT_BOX_PADDING = 12;
const MAX_PASTED_IMAGE_SIZE = 480;
const MIN_IMAGE_SIZE = 8;
const MAX_IMAGE_SIZE = 8000;
const MAX_IMAGE_URL_LENGTH = 2048;

export type Size = { width: number; height: number };

export function isEditableTarget(target: EventTarget | null): boolean {
  return (
    target instanceof HTMLElement &&
    (target.isContentEditable ||
      target.closest("input, textarea, select, [contenteditable='true']") !== null)
  );
}

/** An image file on the clipboard: a copied image or a screenshot. */
export function clipboardImageFile(data: DataTransfer | null): File | null {
  if (!data) return null;
  for (const item of Array.from(data.items)) {
    if (item.kind === "file" && item.type.startsWith("image/")) {
      const file = item.getAsFile();
      if (file) return file;
    }
  }
  return null;
}

export function clipboardText(data: DataTransfer | null): string {
  const raw = data?.getData("text/plain") ?? "";
  return raw.replace(/\r\n?/g, "\n").slice(0, MAX_TEXT_LENGTH);
}

/** The text as an http(s) link, if it is nothing but one link. */
export function asWebUrl(text: string): string | null {
  const candidate = text.trim();
  if (candidate.length > MAX_IMAGE_URL_LENGTH || /\s/.test(candidate)) return null;
  try {
    const url = new URL(candidate);
    return url.protocol === "http:" || url.protocol === "https:" ? candidate : null;
  } catch {
    return null;
  }
}

/**
 * Loads an image and resolves with its natural size, or rejects if the source
 * is not an image the browser can show. An <img> load is not subject to CORS,
 * so this works for links on any site, unlike fetch.
 */
export function loadImageSize(src: string): Promise<Size> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.referrerPolicy = "no-referrer";
    image.onload = () => {
      if (image.naturalWidth > 0 && image.naturalHeight > 0) {
        resolve({ width: image.naturalWidth, height: image.naturalHeight });
      } else {
        reject(new Error("Image has no size"));
      }
    };
    image.onerror = () => reject(new Error("Not an image"));
    image.src = src;
  });
}

export async function loadFileImageSize(file: File): Promise<Size> {
  const objectUrl = URL.createObjectURL(file);
  try {
    return await loadImageSize(objectUrl);
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

/** Board size for a pasted image: at most MAX_PASTED_IMAGE_SIZE on screen, aspect kept. */
export function fitPastedImage(natural: Size, zoom: number): Size {
  const scale = Math.min(
    1,
    MAX_PASTED_IMAGE_SIZE / natural.width,
    MAX_PASTED_IMAGE_SIZE / natural.height,
  );
  const clamp = (value: number) =>
    Math.min(MAX_IMAGE_SIZE, Math.max(MIN_IMAGE_SIZE, value));
  return {
    width: clamp((natural.width * scale) / zoom),
    height: clamp((natural.height * scale) / zoom),
  };
}

let measureContext: CanvasRenderingContext2D | null = null;

/** Width the pasted text needs on one line, capped so long lines wrap instead. */
export function pastedTextWidth(
  text: string,
  fontSize: number,
  fontFamily: string,
): number {
  measureContext ??= document.createElement("canvas").getContext("2d");
  const lines = text.split("\n");
  let widest = 0;
  if (measureContext) {
    measureContext.font = `500 ${fontSize}px ${fontFamily}`;
    for (const line of lines) {
      widest = Math.max(widest, measureContext.measureText(line).width);
    }
  } else {
    widest = Math.max(...lines.map((line) => line.length)) * fontSize * 0.6;
  }
  return Math.min(
    MAX_PASTED_TEXT_WIDTH,
    Math.max(40, Math.ceil(widest) + TEXT_BOX_PADDING),
  );
}
