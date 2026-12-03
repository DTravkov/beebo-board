import uuid

from fastapi_users import schemas as fastapi_users_schemas
from pydantic import (
    BaseModel,
    ConfigDict,
    EmailStr,
    Field,
    field_validator,
    model_validator,
)


class UserCreate(fastapi_users_schemas.CreateUpdateDictModel):
    model_config = ConfigDict(extra="forbid")

    username: str = Field(min_length=1, max_length=64)
    email: EmailStr
    password: str


class UserRead(fastapi_users_schemas.BaseUser[uuid.UUID]):
    username: str


class RoomCreate(BaseModel):
    password: str = Field(min_length=1, max_length=128)


class RoomRead(BaseModel):
    room_id: str


class RoomPasswordUpdate(BaseModel):
    password: str = Field(min_length=1, max_length=128)


class BanUserRequest(BaseModel):
    user_id: uuid.UUID


class TransferRoomAdminRequest(BaseModel):
    user_id: uuid.UUID


class BannedUserRead(BaseModel):
    user_id: uuid.UUID
    username: str


class CanvasPoint(BaseModel):
    x: float = Field(ge=-100000, le=100000)
    y: float = Field(ge=-100000, le=100000)


class StrokeData(BaseModel):
    model_config = ConfigDict(extra="forbid")

    id: str = Field(min_length=1, max_length=64)
    color: str = Field(pattern=r"^#[0-9a-fA-F]{6}$")
    width: float = Field(ge=1, le=24)
    points: list[CanvasPoint] = Field(min_length=1, max_length=10000)


class NoteData(BaseModel):
    model_config = ConfigDict(extra="forbid")

    id: str = Field(min_length=1, max_length=64)
    x: float = Field(ge=-100000, le=100000)
    y: float = Field(ge=-100000, le=100000)
    width: float = Field(ge=80, le=2000)
    height: float = Field(ge=80, le=2000)
    text: str = Field(max_length=10000)
    color: str = Field(pattern=r"^#[0-9a-fA-F]{6}$")


class JoinMessage(BaseModel):
    model_config = ConfigDict(extra="forbid")

    type: str = Field(pattern=r"^join$")
    password: str = Field(min_length=1, max_length=128)
    access_token: str = Field(min_length=1, max_length=4096)
    name: str = Field(default="Guest", min_length=1, max_length=32)
    client_id: str = Field(min_length=1, max_length=64)


class StrokeStart(BaseModel):
    model_config = ConfigDict(extra="forbid")

    type: str = Field(pattern=r"^stroke:start$")
    stroke_id: str = Field(min_length=1, max_length=64)
    color: str = Field(pattern=r"^#[0-9a-fA-F]{6}$")
    width: float = Field(ge=1, le=24)
    x: float = Field(ge=-100000, le=100000)
    y: float = Field(ge=-100000, le=100000)


class StrokePoint(BaseModel):
    model_config = ConfigDict(extra="forbid")

    type: str = Field(pattern=r"^stroke:point$")
    stroke_id: str = Field(min_length=1, max_length=64)
    x: float = Field(ge=-100000, le=100000)
    y: float = Field(ge=-100000, le=100000)


class StrokePoints(BaseModel):
    model_config = ConfigDict(extra="forbid")

    type: str = Field(pattern=r"^stroke:points$")
    stroke_id: str = Field(min_length=1, max_length=64)
    points: list[CanvasPoint] = Field(min_length=1, max_length=100)


class StrokeEnd(BaseModel):
    model_config = ConfigDict(extra="forbid")

    type: str = Field(pattern=r"^stroke:end$")
    stroke_id: str = Field(min_length=1, max_length=64)


class StrokeUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    type: str = Field(pattern=r"^stroke:update$")
    stroke: StrokeData


class StrokeDelete(BaseModel):
    model_config = ConfigDict(extra="forbid")

    type: str = Field(pattern=r"^stroke:delete$")
    stroke_ids: list[str] = Field(min_length=1, max_length=100)


class NoteCreate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    type: str = Field(pattern=r"^note:create$")
    note: NoteData


class NoteUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    type: str = Field(pattern=r"^note:update$")
    note: NoteData


class NoteDelete(BaseModel):
    model_config = ConfigDict(extra="forbid")

    type: str = Field(pattern=r"^note:delete$")
    note_id: str = Field(min_length=1, max_length=64)


class BoardReplace(BaseModel):
    model_config = ConfigDict(extra="forbid")

    type: str = Field(pattern=r"^board:replace$")
    strokes: list[StrokeData] = Field(max_length=10000)
    notes: list[NoteData] = Field(default_factory=list, max_length=10000)

    @field_validator("strokes")
    @classmethod
    def validate_unique_ids(cls, strokes: list[StrokeData]) -> list[StrokeData]:
        ids = [stroke.id for stroke in strokes]
        if len(ids) != len(set(ids)):
            raise ValueError("Duplicate stroke IDs")
        return strokes

    @field_validator("notes")
    @classmethod
    def validate_note_ids(cls, notes: list[NoteData]) -> list[NoteData]:
        ids = [note.id for note in notes]
        if len(ids) != len(set(ids)):
            raise ValueError("Duplicate note IDs")
        return notes

    @model_validator(mode="after")
    def validate_unique_item_ids(self) -> "BoardReplace":
        ids = [stroke.id for stroke in self.strokes]
        ids.extend(note.id for note in self.notes)
        if len(ids) != len(set(ids)):
            raise ValueError("Duplicate board item IDs")
        return self


class CursorMove(BaseModel):
    model_config = ConfigDict(extra="forbid")

    type: str = Field(pattern=r"^presence:cursor$")
    x: float = Field(ge=-100000, le=100000)
    y: float = Field(ge=-100000, le=100000)


class CursorLeave(BaseModel):
    model_config = ConfigDict(extra="forbid")

    type: str = Field(pattern=r"^presence:cursor_leave$")


PresenceMessage = CursorMove | CursorLeave
RoomOperation = (
    StrokeStart
    | StrokePoint
    | StrokePoints
    | StrokeEnd
    | StrokeUpdate
    | StrokeDelete
    | NoteCreate
    | NoteUpdate
    | NoteDelete
    | BoardReplace
)
