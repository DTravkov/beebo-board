import uuid

from fastapi_users_db_sqlalchemy import SQLAlchemyBaseUserTableUUID
from sqlalchemy import ForeignKey, String
from sqlalchemy.orm import Mapped, mapped_column

from app.core.database import Base


class User(SQLAlchemyBaseUserTableUUID, Base):
    username: Mapped[str] = mapped_column(String(64), nullable=False)


class RoomMetadata(Base):
    __tablename__ = "room_metadata"

    room_id: Mapped[str] = mapped_column(String(32), primary_key=True)
    admin_user_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("user.id", ondelete="CASCADE"),
        nullable=False,
    )
    password_hash: Mapped[str] = mapped_column(String(255), nullable=False)


class BannedUser(Base):
    __tablename__ = "banned_users"

    room_id: Mapped[str] = mapped_column(
        ForeignKey("room_metadata.room_id", ondelete="CASCADE"),
        primary_key=True,
    )
    banned_user_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("user.id", ondelete="CASCADE"),
        primary_key=True,
    )
