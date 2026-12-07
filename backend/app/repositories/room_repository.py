from abc import ABC, abstractmethod
from collections.abc import Iterable
from typing import Generic, TypeVar


RoomType = TypeVar("RoomType")


class RoomRepository(ABC, Generic[RoomType]):
    @abstractmethod
    def add_room(self, room_id: str, room: RoomType) -> None:
        raise NotImplementedError

    @abstractmethod
    def get_room(self, room_id: str) -> RoomType | None:
        raise NotImplementedError

    @abstractmethod
    def list_rooms(self) -> Iterable[tuple[str, RoomType]]:
        raise NotImplementedError


class InMemoryRoomRepository(RoomRepository[RoomType], Generic[RoomType]):
    def __init__(self) -> None:
        self._rooms: dict[str, RoomType] = {}

    def add_room(self, room_id: str, room: RoomType) -> None:
        self._rooms[room_id] = room

    def get_room(self, room_id: str) -> RoomType | None:
        return self._rooms.get(room_id)

    def list_rooms(self) -> Iterable[tuple[str, RoomType]]:
        return list(self._rooms.items())
