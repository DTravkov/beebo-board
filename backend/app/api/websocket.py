from typing import Annotated

from fastapi import APIRouter, Depends, Path, WebSocket, WebSocketDisconnect
from pydantic import ValidationError

from app.api.auth import get_user_from_access_token
from app.api.rooms import load_stored_room
from app.core.database import session_factory
from app.repositories.room_db_repository import RoomDbRepository
from app.schemas import (
    BoardReplace,
    CursorLeave,
    CursorMove,
    ImageCreate,
    ImageDelete,
    ImageUpdate,
    JoinMessage,
    NoteCreate,
    NoteDelete,
    NoteUpdate,
    PresenceMessage,
    RoomOperation,
    StrokeDelete,
    StrokeEnd,
    StrokePoint,
    StrokePoints,
    StrokeStart,
    StrokeUpdate,
    TextCreate,
    TextDelete,
    TextUpdate,
)
from app.services.room_service import RoomService

router = APIRouter()


def get_room_service(websocket: WebSocket) -> RoomService:
    return websocket.app.state.rooms


OPERATION_MODELS = {
    "stroke:start": StrokeStart,
    "stroke:point": StrokePoint,
    "stroke:points": StrokePoints,
    "stroke:end": StrokeEnd,
    "stroke:update": StrokeUpdate,
    "stroke:delete": StrokeDelete,
    "note:create": NoteCreate,
    "note:update": NoteUpdate,
    "note:delete": NoteDelete,
    "text:create": TextCreate,
    "text:update": TextUpdate,
    "text:delete": TextDelete,
    "image:create": ImageCreate,
    "image:update": ImageUpdate,
    "image:delete": ImageDelete,
    "board:replace": BoardReplace,
}

PRESENCE_MODELS = {
    "presence:cursor": CursorMove,
    "presence:cursor_leave": CursorLeave,
}


def parse_operation(data: object) -> RoomOperation:
    if not isinstance(data, dict):
        raise ValueError("Expected an object")
    model = OPERATION_MODELS.get(data.get("type"))
    if model is None:
        raise ValueError("Unknown operation")
    return model.model_validate(data)


def parse_presence_message(data: object) -> PresenceMessage:
    if not isinstance(data, dict):
        raise ValueError("Expected an object")
    model = PRESENCE_MODELS.get(data.get("type"))
    if model is None:
        raise ValueError("Unknown presence message")
    return model.model_validate(data)


@router.websocket("/ws/rooms/{room_id}")
async def room_socket(
    websocket: WebSocket,
    room_id: Annotated[str, Path(min_length=32, max_length=32)],
    rooms: Annotated[RoomService, Depends(get_room_service)],
) -> None:
    await websocket.accept()
    client_id: str | None = None
    try:
        try:
            join = JoinMessage.model_validate(await websocket.receive_json())
        except (ValidationError, ValueError):
            await websocket.close(code=4400, reason="Invalid join message")
            return

        async with session_factory() as session:
            room_repository = RoomDbRepository(session)
            user = await get_user_from_access_token(join.access_token, session)
            if user is None:
                await websocket.close(code=4401, reason="Authentication required")
                return

            if await load_stored_room(room_id, rooms, room_repository) is None:
                await websocket.close(code=4404, reason="Room not found")
                return

            if await room_repository.is_user_banned(room_id, user.id):
                await websocket.close(code=4405, reason="Banned from room")
                return
            user_id = str(user.id)
            username = user.username

        if not await rooms.authenticate(room_id, join.password):
            await websocket.close(code=4403, reason="Incorrect room password")
            return

        joined = await rooms.join(
            room_id,
            websocket,
            join.client_id,
            user_id,
            username,
        )
        if not joined:
            await websocket.close(code=4409, reason="Client is already connected")
            return
        client_id = join.client_id

        while True:
            try:
                message = await websocket.receive_json()
                if isinstance(message, dict) and message.get("type") in PRESENCE_MODELS:
                    presence = parse_presence_message(message)
                    if isinstance(presence, CursorMove):
                        await rooms.publish_cursor(
                            room_id, client_id, presence.x, presence.y
                        )
                    else:
                        await rooms.clear_cursor(room_id, client_id)
                    continue
                operation = parse_operation(message)
            except (ValidationError, ValueError):
                await websocket.send_json(
                    {"type": "error", "message": "Invalid room message"}
                )
                continue
            await rooms.apply(room_id, client_id, operation)
    except WebSocketDisconnect:
        pass
    finally:
        if client_id is not None:
            await rooms.leave(room_id, client_id, websocket)
