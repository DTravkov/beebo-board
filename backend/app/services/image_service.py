import re
from dataclasses import dataclass
from pathlib import Path
from uuid import uuid4

from app.repositories.image_repository import ImageRepository

IMAGE_URL_PREFIX = "/api/images/"

# Raster formats only: SVG can carry scripts, so it is never accepted.
_SIGNATURES: tuple[tuple[bytes, int, str, str], ...] = (
    (b"\x89PNG\r\n\x1a\n", 0, "png", "image/png"),
    (b"\xff\xd8\xff", 0, "jpg", "image/jpeg"),
    (b"GIF87a", 0, "gif", "image/gif"),
    (b"GIF89a", 0, "gif", "image/gif"),
    (b"WEBP", 8, "webp", "image/webp"),
)
_MEDIA_TYPES = {extension: media for _, _, extension, media in _SIGNATURES}
_NAME_PATTERN = re.compile(r"^[0-9a-f]{32}\.(png|jpg|gif|webp)$")


class UnsupportedImageError(ValueError):
    pass


@dataclass
class StoredImage:
    path: Path
    media_type: str


def _detect_extension(data: bytes) -> str | None:
    for signature, offset, extension, _ in _SIGNATURES:
        if data[offset : offset + len(signature)] == signature:
            if extension == "webp" and not data.startswith(b"RIFF"):
                continue
            return extension
    return None


class ImageService:
    def __init__(self, repository: ImageRepository) -> None:
        self._repository = repository

    def store(self, data: bytes) -> str:
        """Saves an uploaded image and returns the URL path it is served at."""
        extension = _detect_extension(data)
        if extension is None:
            raise UnsupportedImageError("Unsupported image format")
        name = f"{uuid4().hex}.{extension}"
        self._repository.save(name, data)
        return f"{IMAGE_URL_PREFIX}{name}"

    def get(self, name: str) -> StoredImage | None:
        if not _NAME_PATTERN.match(name):
            return None
        path = self._repository.path(name)
        if path is None:
            return None
        return StoredImage(path=path, media_type=_MEDIA_TYPES[name.rsplit(".", 1)[1]])


def is_stored_image_url(url: str) -> bool:
    return url.startswith(IMAGE_URL_PREFIX) and bool(
        _NAME_PATTERN.match(url[len(IMAGE_URL_PREFIX) :])
    )
