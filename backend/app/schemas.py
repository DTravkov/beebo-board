import uuid
from datetime import datetime
from urllib.parse import urlsplit

from fastapi_users import schemas as fastapi_users_schemas
from app.services.image_service import is_stored_image_url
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


class OwnedRoomRead(BaseModel):
    room_id: str
    created_at: datetime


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


class TextData(BaseModel):
    model_config = ConfigDict(extra="forbid")

    id: str = Field(min_length=1, max_length=64)
    x: float = Field(ge=-100000, le=100000)
    y: float = Field(ge=-100000, le=100000)
    width: float = Field(ge=40, le=4000)
    text: str = Field(max_length=10000)
    color: str = Field(pattern=r"^#[0-9a-fA-F]{6}$")
    font_size: float = Field(ge=8, le=200)


class ImageData(BaseModel):
    model_config = ConfigDict(extra="forbid")

    id: str = Field(min_length=1, max_length=64)
    x: float = Field(ge=-100000, le=100000)
    y: float = Field(ge=-100000, le=100000)
    width: float = Field(ge=8, le=8000)
    height: float = Field(ge=8, le=8000)
    src: str = Field(min_length=1, max_length=2048)

    @field_validator("src")
    @classmethod
    def validate_src(cls, src: str) -> str:
        # Either an image uploaded to this server, or a plain web link.
        if is_stored_image_url(src):
            return src
        parts = urlsplit(src)
        if parts.scheme not in ("http", "https") or not parts.netloc:
            raise ValueError("Image source must be an http(s) URL")
        if any(character.isspace() for character in src):
            raise ValueError("Image source must not contain whitespace")
        return src


class ImageUploadRead(BaseModel):
    src: str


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


class TextCreate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    type: str = Field(pattern=r"^text:create$")
    text: TextData


class TextUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    type: str = Field(pattern=r"^text:update$")
    text: TextData


class TextDelete(BaseModel):
    model_config = ConfigDict(extra="forbid")

    type: str = Field(pattern=r"^text:delete$")
    text_id: str = Field(min_length=1, max_length=64)


class ImageCreate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    type: str = Field(pattern=r"^image:create$")
    image: ImageData


class ImageUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    type: str = Field(pattern=r"^image:update$")
    image: ImageData


class ImageDelete(BaseModel):
    model_config = ConfigDict(extra="forbid")

    type: str = Field(pattern=r"^image:delete$")
    image_id: str = Field(min_length=1, max_length=64)


class BoardReplace(BaseModel):
    model_config = ConfigDict(extra="forbid")

    type: str = Field(pattern=r"^board:replace$")
    strokes: list[StrokeData] = Field(max_length=10000)
    notes: list[NoteData] = Field(default_factory=list, max_length=10000)
    texts: list[TextData] = Field(default_factory=list, max_length=10000)
    images: list[ImageData] = Field(default_factory=list, max_length=10000)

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
        ids.extend(text.id for text in self.texts)
        ids.extend(image.id for image in self.images)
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
    | TextCreate
    | TextUpdate
    | TextDelete
    | ImageCreate
    | ImageUpdate
    | ImageDelete
    | BoardReplace
)
