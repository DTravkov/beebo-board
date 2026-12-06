from abc import ABC, abstractmethod
from dataclasses import dataclass, field
from typing import Any


@dataclass(frozen=True)
class BoardItemRecord:
    id: str
    kind: str
    data: dict[str, Any]
    z: int


@dataclass
class BoardChanges:
    """What changed on one room's board since it was last saved."""

    room_id: str
    clear: bool = False
    upserts: list[BoardItemRecord] = field(default_factory=list)
    deletes: list[str] = field(default_factory=list)


class BoardRepository(ABC):
    @abstractmethod
    async def load(self, room_id: str) -> list[BoardItemRecord]:
        """The room's items in drawing order."""
        raise NotImplementedError

    @abstractmethod
    async def save(self, changes: BoardChanges) -> None:
        raise NotImplementedError
