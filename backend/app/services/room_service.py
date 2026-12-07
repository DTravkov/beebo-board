import asyncio
import logging
from dataclasses import dataclass, field
from typing import Any, Protocol

from app.core.security import verify_password
from app.schemas import (
    BoardReplace,
    ImageCreate,
    ImageData,
    ImageDelete,
    ImageUpdate,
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
    TextCreate,
    TextData,
    TextDelete,
    TextUpdate,
)
from app.repositories.board_repository import (
    BoardChanges,
    BoardItemRecord,
    BoardRepository,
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
class RoomText:
    id: str
    x: float
    y: float
    width: float
    text: str
    color: str
    font_size: float

    @classmethod
    def from_data(cls, text: TextData) -> "RoomText":
        return cls(**text.model_dump())

    def model_dump(self) -> dict[str, Any]:
        return {
            "id": self.id,
            "x": self.x,
            "y": self.y,
            "width": self.width,
            "text": self.text,
            "color": self.color,
            "font_size": self.font_size,
        }


@dataclass
class RoomImage:
    id: str
    x: float
    y: float
    width: float
    height: float
    src: str

    @classmethod
    def from_data(cls, image: ImageData) -> "RoomImage":
        return cls(**image.model_dump())

    def model_dump(self) -> dict[str, Any]:
        return {
            "id": self.id,
            "x": self.x,
            "y": self.y,
            "width": self.width,
            "height": self.height,
            "src": self.src,
        }


@dataclass
class Room:
    password_hash: str
    admin_user_id: str
    strokes: list[Stroke] = field(default_factory=list)
    notes: list[RoomNote] = field(default_factory=list)
    texts: list[RoomText] = field(default_factory=list)
    images: list[RoomImage] = field(default_factory=list)
    clients: dict[str, RoomClient] = field(default_factory=dict)
    # Saving the board: each item's drawing order, and what changed since the
    # last save. A stroke is saved once it ends, not point by point.
    z: dict[str, int] = field(default_factory=dict)
    next_z: int = 0
    dirty: set[str] = field(default_factory=set)
    deleted: set[str] = field(default_factory=set)
    cleared: bool = False

    def assign_z(self, item_id: str) -> None:
        if item_id not in self.z:
            self.z[item_id] = self.next_z
            self.next_z += 1

    def mark_changed(self, item_id: str) -> None:
        self.assign_z(item_id)
        self.dirty.add(item_id)
        self.deleted.discard(item_id)

    def mark_deleted(self, item_ids: list[str]) -> None:
        for item_id in item_ids:
            self.z.pop(item_id, None)
            self.dirty.discard(item_id)
            self.deleted.add(item_id)


class RoomService:
    def __init__(
        self, repository: RoomRepository[Room], boards: BoardRepository
    ) -> None:
        self._repository = repository
        self._boards = boards
        self._lock = asyncio.Lock()

    def create_room(
        self, room_id: str, password_hash: str, admin_user_id: str
    ) -> None:
        self._repository.add_room(
            room_id,
            Room(password_hash=password_hash, admin_user_id=admin_user_id),
        )

    async def ensure_room(
        self, room_id: str, password_hash: str, admin_user_id: str
    ) -> None:
        """Loads a stored room and its board if it is not in memory, such as
        after a restart.

        A room already in memory is kept as it is, with its board and clients.
        """
        async with self._lock:
            if self._repository.get_room(room_id) is not None:
                return
        # Read the board without holding the lock, so other rooms are not held up.
        records = await self._boards.load(room_id)
        room = Room(password_hash=password_hash, admin_user_id=admin_user_id)
        self._restore_board(room, records)
        async with self._lock:
            # Another request may have loaded the room meanwhile; keep that one.
            if self._repository.get_room(room_id) is None:
                self._repository.add_room(room_id, room)

    async def save_changes(self) -> None:
        """Writes every board item changed since the last save."""
        async with self._lock:
            pending = [
                changes
                for room_id, room in self._repository.list_rooms()
                if (changes := self._take_changes(room_id, room)) is not None
            ]
        for changes in pending:
            try:
                await self._boards.save(changes)
            except asyncio.CancelledError:
                await self._return_changes(changes)
                raise
            except Exception:
                logger.exception(
                    "Could not save the board of room %s", changes.room_id
                )
                await self._return_changes(changes)

    async def save_periodically(self, interval: float) -> None:
        while True:
            await asyncio.sleep(interval)
            await self.save_changes()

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
                "texts": [text.model_dump() for text in room.texts],
                "images": [image.model_dump() for image in room.images],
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
            room = self._repository.get_room(room_id)
            if room is not None:
                room.password_hash = password_hash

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
            if self._item_exists(room, operation.stroke_id):
                return None
            stroke = Stroke(
                id=operation.stroke_id,
                color=operation.color,
                width=operation.width,
                points=[CanvasPoint(operation.x, operation.y)],
            )
            room.strokes.append(stroke)
            room.assign_z(stroke.id)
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
            room.mark_changed(stroke.id)
            updated = stroke.model_dump()
            return {
                "type": "board:stroke_update",
                "stroke": updated,
                "client_id": client_id,
            }
        if isinstance(operation, StrokeEnd):
            if self._find_stroke(room.strokes, operation.stroke_id) is not None:
                room.mark_changed(operation.stroke_id)
            return {
                "type": "board:stroke_end",
                "stroke_id": operation.stroke_id,
                "client_id": client_id,
            }
        if isinstance(operation, StrokeDelete):
            deleted_ids = set(operation.stroke_ids)
            room.mark_deleted(
                [stroke.id for stroke in room.strokes if stroke.id in deleted_ids]
            )
            room.strokes = [
                stroke for stroke in room.strokes if stroke.id not in deleted_ids
            ]
            return {
                "type": "board:stroke_delete",
                "stroke_ids": operation.stroke_ids,
                "client_id": client_id,
            }
        if isinstance(operation, NoteCreate):
            if self._item_exists(room, operation.note.id):
                return None
            note = RoomNote.from_data(operation.note)
            room.notes.append(note)
            room.mark_changed(note.id)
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
            room.mark_changed(updated.id)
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
            room.mark_deleted([note.id])
            return {
                "type": "board:note_delete",
                "note_id": operation.note_id,
                "client_id": client_id,
            }
        if isinstance(operation, TextCreate):
            if self._item_exists(room, operation.text.id):
                return None
            text = RoomText.from_data(operation.text)
            room.texts.append(text)
            room.mark_changed(text.id)
            return {
                "type": "board:text_create",
                "text": text.model_dump(),
                "client_id": client_id,
            }
        if isinstance(operation, TextUpdate):
            text = self._find_text(room.texts, operation.text.id)
            if text is None:
                return None
            updated_text = RoomText.from_data(operation.text)
            room.texts[room.texts.index(text)] = updated_text
            room.mark_changed(updated_text.id)
            return {
                "type": "board:text_update",
                "text": updated_text.model_dump(),
                "client_id": client_id,
            }
        if isinstance(operation, TextDelete):
            text = self._find_text(room.texts, operation.text_id)
            if text is None:
                return None
            room.texts.remove(text)
            room.mark_deleted([text.id])
            return {
                "type": "board:text_delete",
                "text_id": operation.text_id,
                "client_id": client_id,
            }
        if isinstance(operation, ImageCreate):
            if self._item_exists(room, operation.image.id):
                return None
            image = RoomImage.from_data(operation.image)
            room.images.append(image)
            room.mark_changed(image.id)
            return {
                "type": "board:image_create",
                "image": image.model_dump(),
                "client_id": client_id,
            }
        if isinstance(operation, ImageUpdate):
            image = self._find_image(room.images, operation.image.id)
            if image is None:
                return None
            updated_image = RoomImage.from_data(operation.image)
            room.images[room.images.index(image)] = updated_image
            room.mark_changed(updated_image.id)
            return {
                "type": "board:image_update",
                "image": updated_image.model_dump(),
                "client_id": client_id,
            }
        if isinstance(operation, ImageDelete):
            image = self._find_image(room.images, operation.image_id)
            if image is None:
                return None
            room.images.remove(image)
            room.mark_deleted([image.id])
            return {
                "type": "board:image_delete",
                "image_id": operation.image_id,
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
            room.texts = [RoomText.from_data(text) for text in operation.texts]
            room.images = [RoomImage.from_data(image) for image in operation.images]
            # The saved board is replaced as a whole too.
            room.z.clear()
            room.next_z = 0
            room.dirty.clear()
            room.deleted.clear()
            room.cleared = True
            for item_id, _ in self._board_items(room):
                room.mark_changed(item_id)
            return {
                "type": "board:replace",
                "strokes": [stroke.model_dump() for stroke in room.strokes],
                "notes": [note.model_dump() for note in room.notes],
                "texts": [text.model_dump() for text in room.texts],
                "images": [image.model_dump() for image in room.images],
                "client_id": client_id,
            }
        return None

    @staticmethod
    def _board_items(room: Room) -> list[tuple[str, tuple[str, Any]]]:
        """Every item of the board with its kind, keyed by id."""
        return [
            (item.id, (kind, item))
            for kind, items in (
                ("stroke", room.strokes),
                ("note", room.notes),
                ("text", room.texts),
                ("image", room.images),
            )
            for item in items
        ]

    def _take_changes(self, room_id: str, room: Room) -> BoardChanges | None:
        """The room's unsaved changes, which then count as saved."""
        if not (room.cleared or room.dirty or room.deleted):
            return None
        items = dict(self._board_items(room))
        changes = BoardChanges(
            room_id=room_id,
            clear=room.cleared,
            upserts=[
                BoardItemRecord(
                    id=item_id,
                    kind=items[item_id][0],
                    data=items[item_id][1].model_dump(),
                    z=room.z[item_id],
                )
                for item_id in room.dirty
                if item_id in items
            ],
            deletes=sorted(room.deleted),
        )
        room.dirty = set()
        room.deleted = set()
        room.cleared = False
        return changes

    async def _return_changes(self, changes: BoardChanges) -> None:
        """Marks changes whose save failed as unsaved again, unless newer
        changes to the same items have replaced them."""
        async with self._lock:
            room = self._repository.get_room(changes.room_id)
            if room is None:
                return
            room.cleared = room.cleared or changes.clear
            for item in changes.upserts:
                if item.id not in room.deleted:
                    room.dirty.add(item.id)
            for item_id in changes.deletes:
                if item_id not in room.dirty:
                    room.deleted.add(item_id)

    @staticmethod
    def _restore_board(room: Room, records: list[BoardItemRecord]) -> None:
        for record in records:
            data = record.data
            if record.kind == "stroke":
                room.strokes.append(
                    Stroke(
                        id=data["id"],
                        color=data["color"],
                        width=data["width"],
                        points=[
                            CanvasPoint(point["x"], point["y"])
                            for point in data["points"]
                        ],
                    )
                )
            elif record.kind == "note":
                room.notes.append(RoomNote(**data))
            elif record.kind == "text":
                room.texts.append(RoomText(**data))
            elif record.kind == "image":
                room.images.append(RoomImage(**data))
            else:
                logger.warning("Skipping board item of unknown kind %r", record.kind)
                continue
            room.z[record.id] = record.z
        room.next_z = max(room.z.values(), default=-1) + 1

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
    def _find_text(texts: list[RoomText], text_id: str) -> RoomText | None:
        return next((text for text in reversed(texts) if text.id == text_id), None)

    def _item_exists(self, room: Room, item_id: str) -> bool:
        return (
            self._find_stroke(room.strokes, item_id) is not None
            or self._find_note(room.notes, item_id) is not None
            or self._find_text(room.texts, item_id) is not None
            or self._find_image(room.images, item_id) is not None
        )

    @staticmethod
    def _find_image(images: list[RoomImage], image_id: str) -> RoomImage | None:
        return next(
            (image for image in reversed(images) if image.id == image_id), None
        )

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
