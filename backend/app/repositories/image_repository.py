from abc import ABC, abstractmethod
from pathlib import Path


class ImageRepository(ABC):
    @abstractmethod
    def save(self, name: str, data: bytes) -> None:
        raise NotImplementedError

    @abstractmethod
    def path(self, name: str) -> Path | None:
        raise NotImplementedError


class FileImageRepository(ImageRepository):
    """Stores uploaded images as files in one directory, keyed by a generated name."""

    def __init__(self, directory: Path) -> None:
        self._directory = directory
        self._directory.mkdir(parents=True, exist_ok=True)

    def save(self, name: str, data: bytes) -> None:
        target = self._directory / name
        temporary = target.with_suffix(target.suffix + ".tmp")
        temporary.write_bytes(data)
        temporary.replace(target)

    def path(self, name: str) -> Path | None:
        target = self._directory / name
        return target if target.is_file() else None
