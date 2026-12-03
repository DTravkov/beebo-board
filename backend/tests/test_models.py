from app.models import BannedUser, RoomMetadata


def test_room_metadata_and_banned_user_tables() -> None:
    assert RoomMetadata.__tablename__ == "room_metadata"
    assert {
        column.name for column in RoomMetadata.__table__.columns
    } == {"room_id", "admin_user_id", "password_hash"}

    assert BannedUser.__tablename__ == "banned_users"
    assert set(BannedUser.__table__.primary_key.columns.keys()) == {
        "room_id",
        "banned_user_id",
    }
    assert (
        next(iter(BannedUser.__table__.c.room_id.foreign_keys)).target_fullname
        == "room_metadata.room_id"
    )
    assert (
        next(iter(BannedUser.__table__.c.banned_user_id.foreign_keys)).target_fullname
        == "user.id"
    )
