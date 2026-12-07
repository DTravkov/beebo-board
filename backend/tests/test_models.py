from app.models import BannedUser, Room


def test_room_and_banned_user_tables() -> None:
    assert Room.__tablename__ == "room"
    assert {column.name for column in Room.__table__.columns} == {
        "id",
        "owner_id",
        "password_hash",
        "created_at",
    }

    assert BannedUser.__tablename__ == "banned_users"
    assert set(BannedUser.__table__.primary_key.columns.keys()) == {
        "room_id",
        "banned_user_id",
    }
    assert (
        next(iter(BannedUser.__table__.c.room_id.foreign_keys)).target_fullname
        == "room.id"
    )
    assert (
        next(iter(BannedUser.__table__.c.banned_user_id.foreign_keys)).target_fullname
        == "user.id"
    )

