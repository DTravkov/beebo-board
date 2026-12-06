from sqlalchemy import delete, func, select
from sqlalchemy.dialects.postgresql import insert as postgresql_insert
from sqlalchemy.dialects.sqlite import insert as sqlite_insert
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

from app.models import BoardItem
from app.repositories.board_repository import (
    BoardChanges,
    BoardItemRecord,
    BoardRepository,
)

# Rows per INSERT: five parameters each keeps a statement well under
# PostgreSQL's limit of 65535 bound parameters.
_UPSERT_BATCH = 1000


class SqlBoardRepository(BoardRepository):
    """Stores each board item as one row of board_item, its fields as JSON."""

    def __init__(self, session_factory: async_sessionmaker[AsyncSession]) -> None:
        self._session_factory = session_factory

    async def load(self, room_id: str) -> list[BoardItemRecord]:
        async with self._session_factory() as session:
            rows = await session.execute(
                select(BoardItem.id, BoardItem.kind, BoardItem.data, BoardItem.z)
                .where(BoardItem.room_id == room_id)
                .order_by(BoardItem.z)
            )
            return [BoardItemRecord(*row) for row in rows]

    async def save(self, changes: BoardChanges) -> None:
        async with self._session_factory() as session, session.begin():
            if changes.clear:
                await session.execute(
                    delete(BoardItem).where(BoardItem.room_id == changes.room_id)
                )
            elif changes.deletes:
                await session.execute(
                    delete(BoardItem).where(
                        BoardItem.room_id == changes.room_id,
                        BoardItem.id.in_(changes.deletes),
                    )
                )
            for start in range(0, len(changes.upserts), _UPSERT_BATCH):
                batch = changes.upserts[start : start + _UPSERT_BATCH]
                await session.execute(
                    self._upsert(session, changes.room_id, batch)
                )

    @staticmethod
    def _upsert(
        session: AsyncSession, room_id: str, items: list[BoardItemRecord]
    ):
        insert = (
            postgresql_insert
            if session.get_bind().dialect.name == "postgresql"
            else sqlite_insert
        )
        statement = insert(BoardItem).values(
            [
                {
                    "room_id": room_id,
                    "id": item.id,
                    "kind": item.kind,
                    "data": item.data,
                    "z": item.z,
                }
                for item in items
            ]
        )
        return statement.on_conflict_do_update(
            index_elements=[BoardItem.room_id, BoardItem.id],
            set_={
                "kind": statement.excluded.kind,
                "data": statement.excluded.data,
                "z": statement.excluded.z,
                "updated_at": func.now(),
            },
        )
