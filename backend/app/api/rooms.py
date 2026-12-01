from typing import Annotated
from uuid import uuid4

from fastapi import APIRouter, Depends, HTTPException, Path, Request, status

from app.core.security import hash_password
from app.schemas import RoomCreate, RoomRead
from app.services.room_service import RoomService

router = APIRouter(prefix="/api/rooms", tags=["rooms"])


def get_room_service(request: Request) -> RoomService:
    return request.app.state.rooms


@router.post("", response_model=RoomRead, status_code=status.HTTP_201_CREATED)
async def create_room(
    request: RoomCreate,
    rooms: Annotated[RoomService, Depends(get_room_service)],
) -> RoomRead:
    room_id = uuid4().hex
    rooms.create_room(room_id, hash_password(request.password))
    return RoomRead(room_id=room_id)


@router.get("/{room_id}", response_model=RoomRead)
async def get_room(
    room_id: Annotated[str, Path(min_length=32, max_length=32)],
    rooms: Annotated[RoomService, Depends(get_room_service)],
) -> RoomRead:
    if not rooms.has_room(room_id):
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Room not found",
        )
    return RoomRead(room_id=room_id)
