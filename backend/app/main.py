import os
from contextlib import asynccontextmanager
from uuid import uuid4

from fastapi import FastAPI, HTTPException, WebSocket, WebSocketDisconnect
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, ConfigDict, Field, ValidationError

from app.room_manager import RoomManager, hash_password


class RoomCreate(BaseModel):
    password: str = Field(min_length=1, max_length=128)


class RoomResponse(BaseModel):
    room_id: str


class JoinMessage(BaseModel):
    model_config = ConfigDict(extra="forbid")

    type: str = Field(pattern="^join$")
    password: str = Field(min_length=1, max_length=128)
    name: str = Field(default="Guest", min_length=1, max_length=32)
    client_id: str = Field(min_length=1, max_length=64)


class StrokeStart(BaseModel):
    model_config = ConfigDict(extra="forbid")

    type: str = Field(pattern="^stroke:start$")
    stroke_id: str = Field(min_length=1, max_length=64)
    color: str = Field(pattern="^#[0-9a-fA-F]{6}$")
    width: float = Field(ge=1, le=24)
    x: float = Field(ge=-100000, le=100000)
    y: float = Field(ge=-100000, le=100000)


class StrokePoint(BaseModel):
    model_config = ConfigDict(extra="forbid")

    type: str = Field(pattern="^stroke:point$")
    stroke_id: str = Field(min_length=1, max_length=64)
    x: float = Field(ge=-100000, le=100000)
    y: float = Field(ge=-100000, le=100000)


class CanvasPoint(BaseModel):
    x: float = Field(ge=-100000, le=100000)
    y: float = Field(ge=-100000, le=100000)


class StrokePoints(BaseModel):
    model_config = ConfigDict(extra="forbid")

    type: str = Field(pattern="^stroke:points$")
    stroke_id: str = Field(min_length=1, max_length=64)
    points: list[CanvasPoint] = Field(min_length=1, max_length=100)


class StrokeEnd(BaseModel):
    model_config = ConfigDict(extra="forbid")

    type: str = Field(pattern="^stroke:end$")
    stroke_id: str = Field(min_length=1, max_length=64)


class StrokeData(BaseModel):
    model_config = ConfigDict(extra="forbid")

    id: str = Field(min_length=1, max_length=64)
    color: str = Field(pattern="^#[0-9a-fA-F]{6}$")
    width: float = Field(ge=1, le=24)
    points: list[CanvasPoint] = Field(min_length=1, max_length=10000)


class StrokeUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    type: str = Field(pattern="^stroke:update$")
    stroke: StrokeData


class StrokeDelete(BaseModel):
    model_config = ConfigDict(extra="forbid")

    type: str = Field(pattern="^stroke:delete$")
    stroke_ids: list[str] = Field(min_length=1, max_length=100)


class BoardClear(BaseModel):
    model_config = ConfigDict(extra="forbid")

    type: str = Field(pattern="^board:clear$")


class CursorMove(BaseModel):
    model_config = ConfigDict(extra="forbid")

    type: str = Field(pattern="^presence:cursor$")
    x: float = Field(ge=-100000, le=100000)
    y: float = Field(ge=-100000, le=100000)


class CursorLeave(BaseModel):
    model_config = ConfigDict(extra="forbid")

    type: str = Field(pattern="^presence:cursor_leave$")


PresenceMessage = CursorMove | CursorLeave


RoomOperation = (
    StrokeStart
    | StrokePoint
    | StrokePoints
    | StrokeEnd
    | StrokeUpdate
    | StrokeDelete
    | BoardClear
)


@asynccontextmanager
async def lifespan(_: FastAPI):
    yield


app = FastAPI(title="Collaborative Whiteboard API", lifespan=lifespan)
app.add_middleware(
    CORSMiddleware,
    allow_origins=[os.getenv("FRONTEND_ORIGIN", "http://localhost:5173")],
    allow_methods=["*"],
    allow_headers=["*"],
)

rooms = RoomManager()


@app.get("/health")
async def health() -> dict[str, str]:
    return {"status": "ok"}


@app.post("/api/rooms", response_model=RoomResponse, status_code=201)
async def create_room(request: RoomCreate) -> RoomResponse:
    room_id = uuid4().hex
    rooms.create_room(room_id, hash_password(request.password))
    return RoomResponse(room_id=room_id)


@app.get("/api/rooms/{room_id}", response_model=RoomResponse)
async def get_room(room_id: str) -> RoomResponse:
    if not rooms.has_room(room_id):
        raise HTTPException(status_code=404, detail="Room not found")
    return RoomResponse(room_id=room_id)


@app.websocket("/ws/rooms/{room_id}")
async def room_socket(websocket: WebSocket, room_id: str) -> None:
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

        if not rooms.authenticate(room_id, join.password):
            await websocket.close(code=4403, reason="Incorrect room password")
            return

        client_id = join.client_id
        await rooms.join(room_id, websocket, client_id, join.name)

        while True:
            try:
                message = await websocket.receive_json()
                if (
                    isinstance(message, dict)
                    and message.get("type")
                    in {"presence:cursor", "presence:cursor_leave"}
                ):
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


def parse_operation(data: object) -> RoomOperation:
    if not isinstance(data, dict):
        raise ValueError("Expected an object")
    message_type = data.get("type")
    models = {
        "stroke:start": StrokeStart,
        "stroke:point": StrokePoint,
        "stroke:points": StrokePoints,
        "stroke:end": StrokeEnd,
        "stroke:update": StrokeUpdate,
        "stroke:delete": StrokeDelete,
        "board:clear": BoardClear,
    }
    model = models.get(message_type)
    if model is None:
        raise ValueError("Unknown operation")
    return model.model_validate(data)


def parse_presence_message(data: object) -> PresenceMessage:
    if not isinstance(data, dict):
        raise ValueError("Expected an object")
    models = {
        "presence:cursor": CursorMove,
        "presence:cursor_leave": CursorLeave,
    }
    model = models.get(data.get("type"))
    if model is None:
        raise ValueError("Unknown presence message")
    return model.model_validate(data)
