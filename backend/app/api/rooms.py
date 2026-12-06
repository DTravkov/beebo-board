from typing import Annotated
from uuid import UUID, uuid4

from fastapi import APIRouter, Depends, HTTPException, Path, Request, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.auth import current_active_user
from app.core.database import get_db_session
from app.core.security import hash_password
from app.models import Room, User
from app.schemas import (
    BanUserRequest,
    BannedUserRead,
    OwnedRoomRead,
    RoomCreate,
    RoomPasswordUpdate,
    RoomRead,
    TransferRoomAdminRequest,
)
from app.repositories.room_db_repository import RoomDbRepository
from app.services.room_service import RoomService

router = APIRouter(prefix="/api/rooms", tags=["rooms"])


def get_room_service(request: Request) -> RoomService:
    return request.app.state.rooms


def get_room_db_repository(
    session: Annotated[AsyncSession, Depends(get_db_session)],
) -> RoomDbRepository:
    return RoomDbRepository(session)


async def load_stored_room(
    room_id: str,
    rooms: RoomService,
    room_repository: RoomDbRepository,
) -> Room | None:
    """Returns the stored room and makes sure it is in memory.

    The room table decides whether a room exists: one that is stored but not in
    memory, for example after a restart, is loaded with an empty board.
    """
    room = await room_repository.get(room_id)
    if room is not None:
        await rooms.ensure_room(room_id, room.password_hash, str(room.owner_id))
    return room


@router.get("", response_model=list[OwnedRoomRead])
async def list_my_rooms(
    room_repository: Annotated[RoomDbRepository, Depends(get_room_db_repository)],
    user: Annotated[User, Depends(current_active_user)],
) -> list[OwnedRoomRead]:
    return [
        OwnedRoomRead(room_id=room.id, created_at=room.created_at)
        for room in await room_repository.list_owned(user.id)
    ]


@router.post("", response_model=RoomRead, status_code=status.HTTP_201_CREATED)
async def create_room(
    request: RoomCreate,
    rooms: Annotated[RoomService, Depends(get_room_service)],
    room_repository: Annotated[RoomDbRepository, Depends(get_room_db_repository)],
    user: Annotated[User, Depends(current_active_user)],
) -> RoomRead:
    room_id = uuid4().hex
    password_hash = hash_password(request.password)
    await room_repository.create(
        room_id=room_id,
        owner_id=user.id,
        password_hash=password_hash,
    )
    rooms.create_room(room_id, password_hash, str(user.id))
    return RoomRead(room_id=room_id)


@router.get("/{room_id}", response_model=RoomRead)
async def get_room(
    room_id: Annotated[str, Path(min_length=32, max_length=32)],
    rooms: Annotated[RoomService, Depends(get_room_service)],
    room_repository: Annotated[RoomDbRepository, Depends(get_room_db_repository)],
    user: Annotated[User, Depends(current_active_user)],
) -> RoomRead:
    _ = user
    if await load_stored_room(room_id, rooms, room_repository) is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Room not found",
        )
    return RoomRead(room_id=room_id)


async def require_room_admin(
    room_id: str,
    user: User,
    room_repository: RoomDbRepository,
) -> Room:
    room = await room_repository.get(room_id)
    if room is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Room not found",
        )
    if room.owner_id != user.id:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Admin only")
    return room


@router.get("/{room_id}/banned", response_model=list[BannedUserRead])
async def list_banned_users(
    room_id: Annotated[str, Path(min_length=32, max_length=32)],
    room_repository: Annotated[RoomDbRepository, Depends(get_room_db_repository)],
    user: Annotated[User, Depends(current_active_user)],
) -> list[BannedUserRead]:
    await require_room_admin(room_id, user, room_repository)
    banned_users = await room_repository.list_banned_users(room_id)
    return [
        BannedUserRead(user_id=user_id, username=username)
        for user_id, username in banned_users
    ]


@router.post("/{room_id}/banned", status_code=status.HTTP_204_NO_CONTENT)
async def ban_user(
    room_id: Annotated[str, Path(min_length=32, max_length=32)],
    request: BanUserRequest,
    rooms: Annotated[RoomService, Depends(get_room_service)],
    room_repository: Annotated[RoomDbRepository, Depends(get_room_db_repository)],
    user: Annotated[User, Depends(current_active_user)],
) -> None:
    room = await require_room_admin(room_id, user, room_repository)
    if request.user_id == room.owner_id:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Cannot ban room admin",
        )
    if await room_repository.is_user_banned(room_id, request.user_id):
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="User is already banned",
        )
    if not await rooms.is_user_connected(room_id, str(request.user_id)):
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="User is not connected",
        )
    await room_repository.add_banned_user(room_id, request.user_id)
    await rooms.ban_user(room_id, str(request.user_id))


@router.delete(
    "/{room_id}/banned/{user_id}",
    status_code=status.HTTP_204_NO_CONTENT,
)
async def unban_user(
    room_id: Annotated[str, Path(min_length=32, max_length=32)],
    user_id: UUID,
    room_repository: Annotated[RoomDbRepository, Depends(get_room_db_repository)],
    user: Annotated[User, Depends(current_active_user)],
) -> None:
    await require_room_admin(room_id, user, room_repository)
    if not await room_repository.remove_banned_user(room_id, user_id):
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="User is not banned",
        )


@router.put("/{room_id}/password", status_code=status.HTTP_204_NO_CONTENT)
async def change_room_password(
    room_id: Annotated[str, Path(min_length=32, max_length=32)],
    request: RoomPasswordUpdate,
    rooms: Annotated[RoomService, Depends(get_room_service)],
    room_repository: Annotated[RoomDbRepository, Depends(get_room_db_repository)],
    user: Annotated[User, Depends(current_active_user)],
) -> None:
    room = await require_room_admin(room_id, user, room_repository)
    password_hash = hash_password(request.password)
    room.password_hash = password_hash
    await room_repository.save(room)
    await rooms.change_password(room_id, password_hash)


@router.put("/{room_id}/admin", status_code=status.HTTP_204_NO_CONTENT)
async def transfer_room_admin(
    room_id: Annotated[str, Path(min_length=32, max_length=32)],
    request: TransferRoomAdminRequest,
    rooms: Annotated[RoomService, Depends(get_room_service)],
    room_repository: Annotated[RoomDbRepository, Depends(get_room_db_repository)],
    user: Annotated[User, Depends(current_active_user)],
) -> None:
    room = await require_room_admin(room_id, user, room_repository)
    if not await rooms.is_user_connected(room_id, str(request.user_id)):
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="User is not connected",
        )
    room.owner_id = request.user_id
    await room_repository.save(room)
    await rooms.transfer_admin(room_id, str(request.user_id))
