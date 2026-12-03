import asyncio
import logging
from dataclasses import dataclass, field
from typing import Any, Protocol

from app.core.security import verify_password
from app.schemas import (
    BoardReplace,
    NoteCreate,
    NoteData,
    NoteDelete,
    NoteUpdate,
    RoomOperation,
    StrokeDelete,
    StrokeEnd,
    StrokePoint,
    StrokePoints,
    StrokeStart,
    StrokeUpdate,
)
from app.repositories.room_repository import InMemoryRoomRepository, RoomRepository

logger = logging.getLogger(__name__)


class SocketProtocol(Protocol):
    async def send_json(self, data: Any) -> None: ...

    async def close(self, code: int = 1000, reason: str | None = None) -> None: ...


@dataclass
class RoomClient:
    socket: SocketProtocol
    user_id: str
    name: str


@dataclass
class CanvasPoint:
    x: float
    y: float


@dataclass
class Stroke:
    id: str
    color: str
    width: float
    points: list[CanvasPoint] = field(default_factory=list)

    def model_dump(self) -> dict[str, Any]:
        return {
            "id": self.id,
            "color": self.color,
            "width": self.width,
            "points": [{"x": point.x, "y": point.y} for point in self.points],
        }


@dataclass
class RoomNote:
    id: str
    x: float
    y: float
    width: float
    height: float
    text: str
    color: str

    @classmethod
    def from_data(cls, note: NoteData) -> "RoomNote":
        return cls(**note.model_dump())

    def model_dump(self) -> dict[str, Any]:
        return {
            "id": self.id,
            "x": self.x,
            "y": self.y,
            "width": self.width,
            "height": self.height,
            "text": self.text,
            "color": self.color,
        }


@dataclass
class Room:
    password_hash: str
    admin_user_id: str
    strokes: list[Stroke] = field(default_factory=list)
    notes: list[RoomNote] = field(default_factory=list)
    clients: dict[str, RoomClient] = field(default_factory=dict)


class RoomService:
    def __init__(self, repository: RoomRepository[Room]) -> None:
        self._repository = repository
        self._lock = asyncio.Lock()

    def create_room(
        self, room_id: str, password_hash: str, admin_user_id: str
    ) -> None:
        self._repository.add_room(
            room_id,
            Room(password_hash=password_hash, admin_user_id=admin_user_id),
        )

    def has_room(self, room_id: str) -> bool:
        return self._repository.get_room(room_id) is not None

    async def authenticate(self, room_id: str, password: str) -> bool:
        room = self._repository.get_room(room_id)
        return room is not None and await verify_password(password, room.password_hash)

    async def join(
        self,
        room_id: str,
        socket: SocketProtocol,
        client_id: str,
        user_id: str,
        name: str,
    ) -> bool:
        async with self._lock:
            room = self._get_room(room_id)
            if client_id in room.clients:
                return False
            room.clients[client_id] = RoomClient(
                socket=socket,
                user_id=user_id,
                name=name,
            )
            snapshot = {
                "type": "room:snapshot",
                "strokes": [stroke.model_dump() for stroke in room.strokes],
                "notes": [note.model_dump() for note in room.notes],
                "peers": self._peers(room),
            }
            peers_event = {"type": "presence:sync", "peers": self._peers(room)}
            recipients = list(room.clients.items())

        await self._send(socket, snapshot)
        await self._broadcast(recipients, peers_event, exclude=client_id)
        return True

    async def leave(
        self, room_id: str, client_id: str, socket: SocketProtocol
    ) -> None:
        async with self._lock:
            room = self._repository.get_room(room_id)
            client = room.clients.get(client_id) if room is not None else None
            if client is None or client.socket is not socket:
                recipients = None
                event = None
            else:
                del room.clients[client_id]
                recipients = list(room.clients.items())
                event = {"type": "presence:sync", "peers": self._peers(room)}

        if recipients is not None and event is not None:
            await self._broadcast(recipients, event)

    async def change_password(self, room_id: str, password_hash: str) -> None:
        async with self._lock:
            self._get_room(room_id).password_hash = password_hash

    async def is_user_connected(self, room_id: str, user_id: str) -> bool:
        async with self._lock:
            room = self._repository.get_room(room_id)
            return room is not None and any(
                client.user_id == user_id for client in room.clients.values()
            )

    async def transfer_admin(self, room_id: str, user_id: str) -> None:
        async with self._lock:
            room = self._get_room(room_id)
            room.admin_user_id = user_id
            recipients = list(room.clients.items())
            event = {"type": "presence:sync", "peers": self._peers(room)}

        await self._broadcast(recipients, event)

    async def ban_user(self, room_id: str, user_id: str) -> None:
        async with self._lock:
            room = self._repository.get_room(room_id)
            if room is None:
                return
            clients = [
                (client_id, client)
                for client_id, client in room.clients.items()
                if client.user_id == user_id
            ]
            for client_id, _ in clients:
                del room.clients[client_id]
            recipients = list(room.clients.items())
            event = {"type": "presence:sync", "peers": self._peers(room)}

        for client_id, client in clients:
            try:
                await client.socket.close(code=4405, reason="Banned from room")
            except (RuntimeError, ConnectionError) as error:
                logger.warning(
                    "Could not close banned room connection %s: %s",
                    client_id,
                    error,
                )
        await self._broadcast(recipients, event)

    async def publish_cursor(
        self, room_id: str, client_id: str, x: float, y: float
    ) -> None:
        async with self._lock:
            room = self._repository.get_room(room_id)
            client = room.clients.get(client_id) if room is not None else None
            if client is None:
                return
            event = {
                "type": "presence:cursor",
                "client_id": client_id,
                "name": client.name,
                "x": x,
                "y": y,
            }
            recipients = list(room.clients.items())

        await self._broadcast(recipients, event, exclude=client_id)

    async def clear_cursor(self, room_id: str, client_id: str) -> None:
        async with self._lock:
            room = self._repository.get_room(room_id)
            if room is None or client_id not in room.clients:
                return
            event = {"type": "presence:cursor_leave", "client_id": client_id}
            recipients = list(room.clients.items())

        await self._broadcast(recipients, event, exclude=client_id)

    async def apply(
        self, room_id: str, client_id: str, operation: RoomOperation
    ) -> None:
        async with self._lock:
            room = self._repository.get_room(room_id)
            if room is None or client_id not in room.clients:
                return
            event = self._apply_operation(room, client_id, operation)
            if event is None:
                return
            recipients = list(room.clients.items())

        await self._broadcast(recipients, event, exclude=client_id)

    def _apply_operation(
        self, room: Room, client_id: str, operation: RoomOperation
    ) -> dict[str, Any] | None:
        if isinstance(operation, StrokeStart):
            if self._find_stroke(room.strokes, operation.stroke_id) is not None:
                return None
            if self._find_note(room.notes, operation.stroke_id) is not None:
                return None
            stroke = Stroke(
                id=operation.stroke_id,
                color=operation.color,
                width=operation.width,
                points=[CanvasPoint(operation.x, operation.y)],
            )
            room.strokes.append(stroke)
            return {
                "type": "board:stroke_start",
                "stroke": stroke.model_dump(),
                "client_id": client_id,
            }
        if isinstance(operation, StrokePoint):
            stroke = self._find_stroke(room.strokes, operation.stroke_id)
            if stroke is None or len(stroke.points) >= 10000:
                return None
            point = CanvasPoint(operation.x, operation.y)
            stroke.points.append(point)
            return {
                "type": "board:stroke_point",
                "stroke_id": operation.stroke_id,
                "point": {"x": point.x, "y": point.y},
                "client_id": client_id,
            }
        if isinstance(operation, StrokePoints):
            stroke = self._find_stroke(room.strokes, operation.stroke_id)
            points = [CanvasPoint(point.x, point.y) for point in operation.points]
            if stroke is None or len(stroke.points) + len(points) > 10000:
                return None
            stroke.points.extend(points)
            return {
                "type": "board:stroke_points",
                "stroke_id": operation.stroke_id,
                "points": [{"x": point.x, "y": point.y} for point in points],
                "client_id": client_id,
            }
        if isinstance(operation, StrokeUpdate):
            stroke = self._find_stroke(room.strokes, operation.stroke.id)
            if stroke is None:
                return None
            stroke.color = operation.stroke.color
            stroke.width = operation.stroke.width
            stroke.points = [
                CanvasPoint(point.x, point.y) for point in operation.stroke.points
            ]
            updated = stroke.model_dump()
            return {
                "type": "board:stroke_update",
                "stroke": updated,
                "client_id": client_id,
            }
        if isinstance(operation, StrokeEnd):
            return {
                "type": "board:stroke_end",
                "stroke_id": operation.stroke_id,
                "client_id": client_id,
            }
        if isinstance(operation, StrokeDelete):
            deleted_ids = set(operation.stroke_ids)
            room.strokes = [
                stroke for stroke in room.strokes if stroke.id not in deleted_ids
            ]
            return {
                "type": "board:stroke_delete",
                "stroke_ids": operation.stroke_ids,
                "client_id": client_id,
            }
        if isinstance(operation, NoteCreate):
            if self._find_note(room.notes, operation.note.id) is not None:
                return None
            if self._find_stroke(room.strokes, operation.note.id) is not None:
                return None
            note = RoomNote.from_data(operation.note)
            room.notes.append(note)
            return {
                "type": "board:note_create",
                "note": note.model_dump(),
                "client_id": client_id,
            }
        if isinstance(operation, NoteUpdate):
            note = self._find_note(room.notes, operation.note.id)
            if note is None:
                return None
            updated = RoomNote.from_data(operation.note)
            room.notes[room.notes.index(note)] = updated
            return {
                "type": "board:note_update",
                "note": updated.model_dump(),
                "client_id": client_id,
            }
        if isinstance(operation, NoteDelete):
            note = self._find_note(room.notes, operation.note_id)
            if note is None:
                return None
            room.notes.remove(note)
            return {
                "type": "board:note_delete",
                "note_id": operation.note_id,
                "client_id": client_id,
            }
        if isinstance(operation, BoardReplace):
            room.strokes = [
                Stroke(
                    id=stroke.id,
                    color=stroke.color,
                    width=stroke.width,
                    points=[CanvasPoint(point.x, point.y) for point in stroke.points],
                )
                for stroke in operation.strokes
            ]
            room.notes = [RoomNote.from_data(note) for note in operation.notes]
            return {
                "type": "board:replace",
                "strokes": [stroke.model_dump() for stroke in room.strokes],
                "notes": [note.model_dump() for note in room.notes],
                "client_id": client_id,
            }
        return None

    def _get_room(self, room_id: str) -> Room:
        room = self._repository.get_room(room_id)
        if room is None:
            raise KeyError(room_id)
        return room

    @staticmethod
    def _find_stroke(strokes: list[Stroke], stroke_id: str) -> Stroke | None:
        return next(
            (stroke for stroke in reversed(strokes) if stroke.id == stroke_id),
            None,
        )

    @staticmethod
    def _find_note(notes: list[RoomNote], note_id: str) -> RoomNote | None:
        return next((note for note in reversed(notes) if note.id == note_id), None)

    @staticmethod
    def _peers(room: Room) -> list[dict[str, Any]]:
        return [
            {
                "id": client_id,
                "user_id": client.user_id,
                "name": client.name,
                "is_admin": client.user_id == room.admin_user_id,
            }
            for client_id, client in room.clients.items()
        ]

    @staticmethod
    async def _send(socket: SocketProtocol, event: dict[str, Any]) -> None:
        await socket.send_json(event)

    @classmethod
    async def _broadcast(
        cls,
        recipients: list[tuple[str, RoomClient]],
        event: dict[str, Any],
        exclude: str | None = None,
    ) -> None:
        for client_id, client in recipients:
            if client_id == exclude:
                continue
            try:
                await cls._send(client.socket, event)
            except (RuntimeError, ConnectionError):
                continue
