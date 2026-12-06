import { useEffect, useState } from "react";
import { resolveImageSrc } from "../api/imagesApi";
import type { BoardImage } from "../types/board";

type ImageOverlayProps = {
  image: BoardImage;
};

/**
 * The picture itself. It lies in the images layer under the canvas, so strokes
 * are drawn over it and it takes no pointer input: the canvas picks images and
 * ImageSelection draws the controls of the selected one.
 */
export default function ImageOverlay({ image }: ImageOverlayProps) {
  const [broken, setBroken] = useState(false);

  useEffect(() => setBroken(false), [image.src]);

  return (
    <figure
      className="board-image"
      style={{
        left: image.x,
        top: image.y,
        width: image.width,
        height: image.height,
      }}
      aria-label="Whiteboard image"
    >
      {broken ? (
        <span className="board-image-broken">Image unavailable</span>
      ) : (
        <img
          src={resolveImageSrc(image.src)}
          alt=""
          draggable={false}
          referrerPolicy="no-referrer"
          onError={() => setBroken(true)}
        />
      )}
    </figure>
  );
}
