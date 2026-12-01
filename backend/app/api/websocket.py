from typing import Annotated

from fastapi import APIRouter, Depends, Path, WebSocket, WebSocketDisconnect
from pydantic import ValidationError

from app.schemas import (
    BoardReplace,
    CursorLeave,
    CursorMove,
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
    if not rooms.has_room(room_id):
        await websocket.close(code=4404, reason="Room not found")
        return

    await websocket.accept()
    client_id: str | None = None
    try:
        try:
            join = JoinMessage.model_validate(await websocket.receive_json())
        except (ValidationError, ValueError):
            await websocket.close(code=4400, reason="Invalid join message")
            return

        if not await rooms.authenticate(room_id, join.password):
            await websocket.close(code=4403, reason="Incorrect room password")
            return

        client_id = join.client_id
        await rooms.join(room_id, websocket, client_id, join.name)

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
