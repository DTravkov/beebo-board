import uuid

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import BannedUser, Room, User


class RoomDbRepository:
    """Stored rooms: owner, password hash and bans."""

    def __init__(self, session: AsyncSession) -> None:
        self._session = session

    async def create(
        self,
        room_id: str,
        owner_id: uuid.UUID,
        password_hash: str,
    ) -> None:
        self._session.add(
            Room(id=room_id, owner_id=owner_id, password_hash=password_hash)
        )
        await self._session.commit()

    async def get(self, room_id: str) -> Room | None:
        return await self._session.get(Room, room_id)

    async def list_owned(self, owner_id: uuid.UUID) -> list[Room]:
        """The user's rooms, newest first."""
        rows = await self._session.scalars(
            select(Room)
            .where(Room.owner_id == owner_id)
            .order_by(Room.created_at.desc())
        )
        return list(rows)

    async def save(self, room: Room) -> None:
        await self._session.commit()

    async def list_banned_users(
        self,
        room_id: str,
    ) -> list[tuple[uuid.UUID, str]]:
        rows = await self._session.execute(
            select(User.id, User.username)
            .join(BannedUser, BannedUser.banned_user_id == User.id)
            .where(BannedUser.room_id == room_id)
            .order_by(User.username)
        )
        return [(user_id, username) for user_id, username in rows]

    async def is_user_banned(
        self,
        room_id: str,
        user_id: uuid.UUID,
    ) -> bool:
        return (
            await self._session.get(BannedUser, (room_id, user_id))
        ) is not None

    async def add_banned_user(
        self,
        room_id: str,
        user_id: uuid.UUID,
    ) -> None:
        self._session.add(BannedUser(room_id=room_id, banned_user_id=user_id))
        await self._session.commit()

    async def remove_banned_user(
        self,
        room_id: str,
        user_id: uuid.UUID,
    ) -> bool:
        banned_user = await self._session.get(BannedUser, (room_id, user_id))
        if banned_user is None:
            return False
        await self._session.delete(banned_user)
        await self._session.commit()
        return True
