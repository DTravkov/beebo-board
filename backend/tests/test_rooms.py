from uuid import uuid4

from fastapi.testclient import TestClient
from starlette.websockets import WebSocketDisconnect

from app.main import app
from app.repositories.room_repository import InMemoryRoomRepository
from app.services.room_service import RoomService
import pytest


def create_authenticated_user(
    client: TestClient,
    username: str = "Alex",
) -> tuple[str, str]:
    email = f"{uuid4().hex}@example.com"
    registered = client.post(
        "/auth/register",
        json={"username": username, "email": email, "password": "test-password"},
    )
    assert registered.status_code == 201
    login = client.post(
        "/auth/jwt/login",
        data={"username": email, "password": "test-password"},
    )
    assert login.status_code == 200
    return registered.json()["id"], login.json()["access_token"]


def create_authenticated_room(
    client: TestClient,
    password: str = "team-secret",
) -> tuple[str, str]:
    _, access_token = create_authenticated_user(client)
    created = client.post(
        "/api/rooms",
        headers={"Authorization": f"Bearer {access_token}"},
        json={"password": password},
    )
    assert created.status_code == 201
    return created.json()["room_id"], access_token


def test_room_password_and_board_snapshot() -> None:
    with TestClient(app) as client:
        room_id, access_token = create_authenticated_room(client)

        with client.websocket_connect(f"/ws/rooms/{room_id}") as socket:
            socket.send_json(
                {
                    "type": "join",
                    "password": "team-secret",
                    "access_token": access_token,
                    "name": "Alex",
                    "client_id": "client-a",
                }
            )
            snapshot = socket.receive_json()
            assert snapshot["type"] == "room:snapshot"
            assert snapshot["strokes"] == []
            assert len(snapshot["peers"]) == 1
            assert snapshot["peers"][0]["id"] == "client-a"
            assert snapshot["peers"][0]["name"] == "Alex"
            assert snapshot["peers"][0]["is_admin"] is True

            socket.send_json(
                {
                    "type": "stroke:start",
                    "stroke_id": "stroke-a",
                    "color": "#20252b",
                    "width": 5,
                    "x": 12,
                    "y": 24,
                }
            )
            socket.send_json(
                {
                    "type": "stroke:points",
                    "stroke_id": "stroke-a",
                    "points": [{"x": 18, "y": 30}, {"x": 24, "y": 36}],
                }
            )

        with client.websocket_connect(f"/ws/rooms/{room_id}") as socket:
            socket.send_json(
                {
                    "type": "join",
                    "password": "team-secret",
                    "access_token": access_token,
                    "name": "Sam",
                    "client_id": "client-b",
                }
            )
            snapshot = socket.receive_json()
            assert snapshot["strokes"] == [
                {
                    "id": "stroke-a",
                    "color": "#20252b",
                    "width": 5.0,
                    "points": [
                        {"x": 12.0, "y": 24.0},
                        {"x": 18.0, "y": 30.0},
                        {"x": 24.0, "y": 36.0},
                    ],
                }
            ]


def test_board_operations_broadcast_to_other_peers() -> None:
    with TestClient(app) as client:
        room_id, access_token = create_authenticated_room(client)
        with client.websocket_connect(f"/ws/rooms/{room_id}") as first:
            first.send_json(
                {
                    "type": "join",
                    "password": "team-secret",
                    "access_token": access_token,
                    "name": "Alex",
                    "client_id": "client-a",
                }
            )
            first.receive_json()
            with client.websocket_connect(f"/ws/rooms/{room_id}") as second:
                second.send_json(
                    {
                        "type": "join",
                        "password": "team-secret",
                        "access_token": access_token,
                        "name": "Sam",
                        "client_id": "client-b",
                    }
                )
                assert second.receive_json()["type"] == "room:snapshot"
                assert first.receive_json()["type"] == "presence:sync"

                first.send_json(
                    {
                        "type": "stroke:start",
                        "stroke_id": "stroke-a",
                        "color": "#20252b",
                        "width": 5,
                        "x": 10,
                        "y": 10,
                    }
                )
                assert second.receive_json()["type"] == "board:stroke_start"
                first.send_json(
                    {
                        "type": "stroke:points",
                        "stroke_id": "stroke-a",
                        "points": [{"x": 20, "y": 20}],
                    }
                )
                points = second.receive_json()
                assert points["type"] == "board:stroke_points"
                assert points["points"] == [{"x": 20.0, "y": 20.0}]


def test_cursor_presence_is_relayed_but_not_saved_to_snapshot() -> None:
    with TestClient(app) as client:
        room_id, access_token = create_authenticated_room(client)
        with client.websocket_connect(f"/ws/rooms/{room_id}") as first:
            first.send_json(
                {
                    "type": "join",
                    "password": "team-secret",
                    "access_token": access_token,
                    "name": "Alex",
                    "client_id": "client-a",
                }
            )
            first.receive_json()
            with client.websocket_connect(f"/ws/rooms/{room_id}") as second:
                second.send_json(
                    {
                        "type": "join",
                        "password": "team-secret",
                        "access_token": access_token,
                        "name": "Sam",
                        "client_id": "client-b",
                    }
                )
                second.receive_json()
                first.receive_json()

                first.send_json(
                    {"type": "presence:cursor", "x": 12.5, "y": 24}
                )
                cursor = second.receive_json()
                assert cursor == {
                    "type": "presence:cursor",
                    "client_id": "client-a",
                    "name": "Alex",
                    "x": 12.5,
                    "y": 24.0,
                }

                first.send_json({"type": "presence:cursor_leave"})
                assert second.receive_json() == {
                    "type": "presence:cursor_leave",
                    "client_id": "client-a",
                }

                with client.websocket_connect(
                    f"/ws/rooms/{room_id}"
                ) as third:
                    third.send_json(
                        {
                            "type": "join",
                            "password": "team-secret",
                            "access_token": access_token,
                            "name": "Taylor",
                            "client_id": "client-c",
                        }
                    )
                    snapshot = third.receive_json()
                    assert snapshot["strokes"] == []


def test_invalid_cursor_presence_is_rejected() -> None:
    with TestClient(app) as client:
        room_id, access_token = create_authenticated_room(client)
        with client.websocket_connect(f"/ws/rooms/{room_id}") as socket:
            socket.send_json(
                {
                    "type": "join",
                    "password": "team-secret",
                    "access_token": access_token,
                    "name": "Alex",
                    "client_id": "client-a",
                }
            )
            socket.receive_json()

            socket.send_json(
                {"type": "presence:cursor", "x": 100001, "y": 24}
            )
            assert socket.receive_json() == {
                "type": "error",
                "message": "Invalid room message",
            }


def test_stroke_updates_and_deletes_are_shared_and_saved() -> None:
    with TestClient(app) as client:
        room_id, access_token = create_authenticated_room(client)
        with client.websocket_connect(f"/ws/rooms/{room_id}") as first:
            first.send_json(
                {
                    "type": "join",
                    "password": "team-secret",
                    "access_token": access_token,
                    "name": "Alex",
                    "client_id": "client-a",
                }
            )
            first.receive_json()
            with client.websocket_connect(f"/ws/rooms/{room_id}") as second:
                second.send_json(
                    {
                        "type": "join",
                        "password": "team-secret",
                        "access_token": access_token,
                        "name": "Sam",
                        "client_id": "client-b",
                    }
                )
                second.receive_json()
                first.receive_json()

                first.send_json(
                    {
                        "type": "stroke:start",
                        "stroke_id": "stroke-a",
                        "color": "#20252b",
                        "width": 5,
                        "x": 10,
                        "y": 10,
                    }
                )
                second.receive_json()
                first.send_json(
                    {
                        "type": "stroke:update",
                        "stroke": {
                            "id": "stroke-a",
                            "color": "#20252b",
                            "width": 5,
                            "points": [{"x": -10, "y": 25}, {"x": 5, "y": 40}],
                        },
                    }
                )
                update = second.receive_json()
                assert update["type"] == "board:stroke_update"
                assert update["stroke"]["points"] == [
                    {"x": -10.0, "y": 25.0},
                    {"x": 5.0, "y": 40.0},
                ]

                first.send_json(
                    {"type": "stroke:delete", "stroke_ids": ["stroke-a"]}
                )
                deleted = second.receive_json()
                assert deleted["type"] == "board:stroke_delete"
                assert deleted["stroke_ids"] == ["stroke-a"]

        with client.websocket_connect(f"/ws/rooms/{room_id}") as socket:
            socket.send_json(
                {
                    "type": "join",
                    "password": "team-secret",
                    "access_token": access_token,
                    "name": "Taylor",
                    "client_id": "client-c",
                }
            )
            assert socket.receive_json()["strokes"] == []


def test_board_replace_broadcast_and_snapshot() -> None:
    replacement_note = {
        "id": "imported-note",
        "x": 50,
        "y": 60,
        "width": 220,
        "height": 160,
        "text": "Imported",
        "color": "#fff3b0",
    }
    replacement = [
        {
            "id": "imported-a",
            "color": "#4382d7",
            "width": 8,
            "points": [{"x": 10, "y": 20}, {"x": 30, "y": 40}],
        }
    ]
    with TestClient(app) as client:
        room_id, access_token = create_authenticated_room(client)
        with client.websocket_connect(f"/ws/rooms/{room_id}") as first:
            first.send_json(
                {
                    "type": "join",
                    "password": "team-secret",
                    "access_token": access_token,
                    "name": "Alex",
                    "client_id": "client-a",
                }
            )
            first.receive_json()
            with client.websocket_connect(f"/ws/rooms/{room_id}") as second:
                second.send_json(
                    {
                        "type": "join",
                        "password": "team-secret",
                        "access_token": access_token,
                        "name": "Sam",
                        "client_id": "client-b",
                    }
                )
                second.receive_json()
                first.receive_json()

                first.send_json(
                    {
                        "type": "board:replace",
                        "strokes": replacement,
                        "notes": [replacement_note],
                    }
                )
                event = second.receive_json()
                assert event["type"] == "board:replace"
                assert event["strokes"] == [
                    {
                        "id": "imported-a",
                        "color": "#4382d7",
                        "width": 8.0,
                        "points": [{"x": 10.0, "y": 20.0}, {"x": 30.0, "y": 40.0}],
                    }
                ]
                assert event["notes"] == [
                    {**replacement_note, "x": 50.0, "y": 60.0, "width": 220.0, "height": 160.0}
                ]

        with client.websocket_connect(f"/ws/rooms/{room_id}") as socket:
            socket.send_json(
                {
                    "type": "join",
                    "password": "team-secret",
                    "access_token": access_token,
                    "name": "Taylor",
                    "client_id": "client-c",
                }
            )
            snapshot = socket.receive_json()
            assert snapshot["strokes"][0]["id"] == "imported-a"
            assert snapshot["notes"][0]["id"] == "imported-note"


def test_notes_are_synced_and_saved() -> None:
    note = {
        "id": "note-a",
        "x": 20,
        "y": 30,
        "width": 220,
        "height": 160,
        "text": "first",
        "color": "#fff3b0",
    }
    with TestClient(app) as client:
        room_id, access_token = create_authenticated_room(client)
        with client.websocket_connect(f"/ws/rooms/{room_id}") as first:
            first.send_json(
                {
                    "type": "join",
                    "password": "team-secret",
                    "access_token": access_token,
                    "name": "Alex",
                    "client_id": "client-a",
                }
            )
            first.receive_json()
            with client.websocket_connect(f"/ws/rooms/{room_id}") as second:
                second.send_json(
                    {
                        "type": "join",
                        "password": "team-secret",
                        "access_token": access_token,
                        "name": "Sam",
                        "client_id": "client-b",
                    }
                )
                second.receive_json()
                first.receive_json()

                first.send_json({"type": "note:create", "note": note})
                created = second.receive_json()
                assert created["type"] == "board:note_create"
                assert created["note"]["text"] == "first"

                updated_note = {**note, "text": "updated"}
                first.send_json({"type": "note:update", "note": updated_note})
                updated = second.receive_json()
                assert updated["type"] == "board:note_update"
                assert updated["note"]["text"] == "updated"

                first.send_json({"type": "note:delete", "note_id": "note-a"})
                assert second.receive_json() == {
                    "type": "board:note_delete",
                    "note_id": "note-a",
                    "client_id": "client-a",
                }

        with client.websocket_connect(f"/ws/rooms/{room_id}") as socket:
            socket.send_json(
                {
                    "type": "join",
                    "password": "team-secret",
                    "access_token": access_token,
                    "name": "Taylor",
                    "client_id": "client-c",
                }
            )
            assert socket.receive_json()["notes"] == []


def test_texts_are_synced_and_saved() -> None:
    text = {
        "id": "text-a",
        "x": 40,
        "y": 50,
        "width": 240,
        "text": "hello",
        "color": "#34473d",
        "font_size": 24,
    }
    join = {
        "type": "join",
        "password": "team-secret",
        "name": "Alex",
    }
    with TestClient(app) as client:
        room_id, access_token = create_authenticated_room(client)
        join["access_token"] = access_token
        with client.websocket_connect(f"/ws/rooms/{room_id}") as first:
            first.send_json({**join, "client_id": "client-a"})
            assert first.receive_json()["texts"] == []
            with client.websocket_connect(f"/ws/rooms/{room_id}") as second:
                second.send_json({**join, "client_id": "client-b"})
                second.receive_json()
                first.receive_json()

                first.send_json({"type": "text:create", "text": text})
                created = second.receive_json()
                assert created["type"] == "board:text_create"
                assert created["text"]["text"] == "hello"

                # IDs are shared across item kinds.
                first.send_json(
                    {"type": "note:create", "note": {
                        "id": "text-a", "x": 0, "y": 0, "width": 220,
                        "height": 160, "text": "", "color": "#fff3b0",
                    }}
                )

                first.send_json(
                    {"type": "text:update", "text": {**text, "text": "updated"}}
                )
                updated = second.receive_json()
                assert updated["type"] == "board:text_update"
                assert updated["text"]["text"] == "updated"

        with client.websocket_connect(f"/ws/rooms/{room_id}") as socket:
            socket.send_json({**join, "client_id": "client-c"})
            snapshot = socket.receive_json()
            assert snapshot["notes"] == []
            assert snapshot["texts"][0]["text"] == "updated"
            socket.send_json({"type": "text:delete", "text_id": "text-a"})

        with client.websocket_connect(f"/ws/rooms/{room_id}") as socket:
            socket.send_json({**join, "client_id": "client-d"})
            assert socket.receive_json()["texts"] == []


def test_board_replace_rejects_duplicate_stroke_ids() -> None:
    duplicate = [
        {
            "id": "duplicate",
            "color": "#4382d7",
            "width": 5,
            "points": [{"x": 10, "y": 20}],
        },
        {
            "id": "duplicate",
            "color": "#4382d7",
            "width": 5,
            "points": [{"x": 30, "y": 40}],
        },
    ]
    with TestClient(app) as client:
        room_id, access_token = create_authenticated_room(client)
        with client.websocket_connect(f"/ws/rooms/{room_id}") as socket:
            socket.send_json(
                {
                    "type": "join",
                    "password": "team-secret",
                    "access_token": access_token,
                    "name": "Alex",
                    "client_id": "client-a",
                }
            )
            socket.receive_json()
            socket.send_json({"type": "board:replace", "strokes": duplicate})
            assert socket.receive_json() == {
                "type": "error",
                "message": "Invalid room message",
            }
            socket.send_json(
                {
                    "type": "board:replace",
                    "strokes": [duplicate[0]],
                    "notes": [
                        {
                            "id": "duplicate",
                            "x": 0,
                            "y": 0,
                            "width": 220,
                            "height": 160,
                            "text": "collision",
                            "color": "#fff3b0",
                        }
                    ],
                }
            )
            assert socket.receive_json() == {
                "type": "error",
                "message": "Invalid room message",
            }


def restart_rooms() -> None:
    """Empties memory as a restart would; the database is kept."""
    app.state.rooms = RoomService(InMemoryRoomRepository(), app.state.boards)


def wait_for_server(socket) -> None:
    """Waits until the server has handled every message sent before."""
    socket.send_json({"type": "unknown"})
    assert socket.receive_json()["type"] == "error"


def test_board_is_saved_and_loaded_after_restart() -> None:
    note = {
        "id": "note-a", "x": 0, "y": 0, "width": 220, "height": 160,
        "text": "keep me", "color": "#fff3b0",
    }
    text = {
        "id": "text-a", "x": 5, "y": 6, "width": 160, "text": "hello",
        "color": "#20252b", "font_size": 24,
    }
    image = {
        "id": "image-a", "x": 10, "y": 20, "width": 320, "height": 200,
        "src": "https://example.com/cat.png",
    }
    with TestClient(app) as client:
        room_id, access_token = create_authenticated_room(client)
        with client.websocket_connect(f"/ws/rooms/{room_id}") as socket:
            socket.send_json(join_message(access_token, "client-a"))
            socket.receive_json()
            for stroke_id in ("stroke-a", "stroke-b", "stroke-unfinished"):
                socket.send_json(
                    {
                        "type": "stroke:start", "stroke_id": stroke_id,
                        "color": "#20252b", "width": 5, "x": 1, "y": 2,
                    }
                )
                socket.send_json(
                    {
                        "type": "stroke:points", "stroke_id": stroke_id,
                        "points": [{"x": 3, "y": 4}],
                    }
                )
                if stroke_id != "stroke-unfinished":
                    socket.send_json({"type": "stroke:end", "stroke_id": stroke_id})
            socket.send_json({"type": "note:create", "note": note})
            socket.send_json({"type": "text:create", "text": text})
            socket.send_json({"type": "image:create", "image": image})
            socket.send_json({"type": "image:update", "image": {**image, "x": 99}})
            socket.send_json({"type": "stroke:delete", "stroke_ids": ["stroke-a"]})
            wait_for_server(socket)
            client.portal.call(app.state.rooms.save_changes)

        restart_rooms()
        with client.websocket_connect(f"/ws/rooms/{room_id}") as socket:
            socket.send_json(join_message(access_token, "client-b"))
            snapshot = socket.receive_json()
            # A stroke is saved when it ends, so the unfinished one is lost.
            assert [stroke["id"] for stroke in snapshot["strokes"]] == ["stroke-b"]
            assert snapshot["strokes"][0]["points"] == [
                {"x": 1.0, "y": 2.0},
                {"x": 3.0, "y": 4.0},
            ]
            assert snapshot["notes"] == [note]
            assert snapshot["texts"] == [text]
            assert snapshot["images"] == [{**image, "x": 99}]

            socket.send_json(
                {
                    "type": "board:replace",
                    "strokes": [],
                    "notes": [{**note, "id": "note-b"}],
                    "texts": [],
                    "images": [],
                }
            )
            wait_for_server(socket)
            client.portal.call(app.state.rooms.save_changes)

        restart_rooms()
        with client.websocket_connect(f"/ws/rooms/{room_id}") as socket:
            socket.send_json(join_message(access_token, "client-c"))
            snapshot = socket.receive_json()
            assert snapshot["strokes"] == []
            assert [item["id"] for item in snapshot["notes"]] == ["note-b"]
            assert snapshot["texts"] == []
            assert snapshot["images"] == []


def test_stored_room_is_loaded_after_restart() -> None:
    with TestClient(app) as client:
        room_id, access_token = create_authenticated_room(client)
        headers = {"Authorization": f"Bearer {access_token}"}

        # A restart empties memory; the room table still has the room.
        restart_rooms()

        # The password can change while the room is not in memory.
        changed = client.put(
            f"/api/rooms/{room_id}/password",
            headers=headers,
            json={"password": "new-secret"},
        )
        assert changed.status_code == 204
        assert client.get(f"/api/rooms/{room_id}", headers=headers).status_code == 200
        assert (
            client.get(f"/api/rooms/{uuid4().hex}", headers=headers).status_code
            == 404
        )

        restart_rooms()
        with client.websocket_connect(f"/ws/rooms/{room_id}") as socket:
            socket.send_json(
                join_message(access_token, "client-a") | {"password": "new-secret"}
            )
            snapshot = socket.receive_json()
            assert snapshot["type"] == "room:snapshot"
            assert snapshot["strokes"] == []
            assert snapshot["peers"][0]["is_admin"] is True


def test_user_lists_only_own_rooms() -> None:
    with TestClient(app) as client:
        _, access_token = create_authenticated_user(client)
        headers = {"Authorization": f"Bearer {access_token}"}
        own_ids = {
            client.post(
                "/api/rooms", headers=headers, json={"password": "secret"}
            ).json()["room_id"]
            for _ in range(2)
        }
        create_authenticated_room(client)  # Someone else's room.

        listed = client.get("/api/rooms", headers=headers)
        assert listed.status_code == 200
        assert {room["room_id"] for room in listed.json()} == own_ids
        assert all(room["created_at"] for room in listed.json())
        assert client.get("/api/rooms").status_code == 401


def test_room_rejects_wrong_password() -> None:
    with TestClient(app) as client:
        room_id, access_token = create_authenticated_room(
            client,
            password="correct-password",
        )
        with client.websocket_connect(f"/ws/rooms/{room_id}") as socket:
            socket.send_json(
                {
                    "type": "join",
                    "password": "incorrect",
                    "access_token": access_token,
                    "name": "Guest",
                    "client_id": "client-a",
                }
            )
            with pytest.raises(WebSocketDisconnect):
                socket.receive_json()


def test_room_management_enforces_admin_and_persists_updates() -> None:
    with TestClient(app) as client:
        assert (
            client.post("/api/rooms", json={"password": "team-secret"}).status_code
            == 401
        )
        admin_id, admin_token = create_authenticated_user(client, "Admin")
        guest_id, guest_token = create_authenticated_user(client, "Guest")
        created = client.post(
            "/api/rooms",
            headers={"Authorization": f"Bearer {admin_token}"},
            json={"password": "team-secret"},
        )
        assert created.status_code == 201
        room_id = created.json()["room_id"]
        admin_headers = {"Authorization": f"Bearer {admin_token}"}
        guest_headers = {"Authorization": f"Bearer {guest_token}"}

        assert client.get(f"/api/rooms/{room_id}/banned", headers=guest_headers).status_code == 403
        assert client.get(f"/api/rooms/{room_id}/banned", headers=admin_headers).json() == []

        with client.websocket_connect(f"/ws/rooms/{room_id}") as admin_socket:
            admin_socket.send_json(
                {
                    "type": "join",
                    "password": "team-secret",
                    "access_token": admin_token,
                    "client_id": "admin-client",
                }
            )
            admin_socket.receive_json()

            with client.websocket_connect(f"/ws/rooms/{room_id}") as guest_socket:
                guest_socket.send_json(
                    {
                        "type": "join",
                        "password": "team-secret",
                        "access_token": guest_token,
                        "client_id": "guest-client",
                    }
                )
                guest_socket.receive_json()
                admin_socket.receive_json()

                banned = client.post(
                    f"/api/rooms/{room_id}/banned",
                    headers=admin_headers,
                    json={"user_id": guest_id},
                )
                assert banned.status_code == 204
                with pytest.raises(WebSocketDisconnect):
                    guest_socket.receive_json()
                assert admin_socket.receive_json()["type"] == "presence:sync"

            banned_users = client.get(
                f"/api/rooms/{room_id}/banned",
                headers=admin_headers,
            )
            assert banned_users.json() == [
                {"user_id": guest_id, "username": "Guest"}
            ]

            with client.websocket_connect(f"/ws/rooms/{room_id}") as blocked_socket:
                blocked_socket.send_json(
                    {
                        "type": "join",
                        "password": "team-secret",
                        "access_token": guest_token,
                        "client_id": "blocked-client",
                    }
                )
                with pytest.raises(WebSocketDisconnect):
                    blocked_socket.receive_json()

            unbanned = client.delete(
                f"/api/rooms/{room_id}/banned/{guest_id}",
                headers=admin_headers,
            )
            assert unbanned.status_code == 204

            with client.websocket_connect(f"/ws/rooms/{room_id}") as guest_socket:
                guest_socket.send_json(
                    {
                        "type": "join",
                        "password": "team-secret",
                        "access_token": guest_token,
                        "client_id": "guest-client",
                    }
                )
                guest_socket.receive_json()
                admin_socket.receive_json()

                transferred = client.put(
                    f"/api/rooms/{room_id}/admin",
                    headers=admin_headers,
                    json={"user_id": guest_id},
                )
                assert transferred.status_code == 204
                admin_peers = admin_socket.receive_json()["peers"]
                guest_peers = guest_socket.receive_json()["peers"]
                assert next(peer for peer in admin_peers if peer["user_id"] == admin_id)["is_admin"] is False
                assert next(peer for peer in guest_peers if peer["user_id"] == guest_id)["is_admin"] is True

                forbidden = client.post(
                    f"/api/rooms/{room_id}/banned",
                    headers=admin_headers,
                    json={"user_id": guest_id},
                )
                assert forbidden.status_code == 403

                changed = client.put(
                    f"/api/rooms/{room_id}/password",
                    headers=guest_headers,
                    json={"password": "new-secret"},
                )
                assert changed.status_code == 204

        with client.websocket_connect(f"/ws/rooms/{room_id}") as socket:
            socket.send_json(
                {
                    "type": "join",
                    "password": "new-secret",
                    "access_token": admin_token,
                    "client_id": "new-password-client",
                }
            )
            assert socket.receive_json()["type"] == "room:snapshot"


def test_websocket_client_id_cannot_replace_another_user() -> None:
    with TestClient(app) as client:
        admin_id, admin_token = create_authenticated_user(client, "Admin")
        guest_id, guest_token = create_authenticated_user(client, "Guest")
        observer_id, observer_token = create_authenticated_user(client, "Observer")
        created = client.post(
            "/api/rooms",
            headers={"Authorization": f"Bearer {admin_token}"},
            json={"password": "team-secret"},
        )
        room_id = created.json()["room_id"]

        with client.websocket_connect(f"/ws/rooms/{room_id}") as admin_socket:
            admin_socket.send_json(
                {
                    "type": "join",
                    "password": "team-secret",
                    "access_token": admin_token,
                    "client_id": "shared-client-id",
                }
            )
            admin_socket.receive_json()

            with client.websocket_connect(f"/ws/rooms/{room_id}") as guest_socket:
                guest_socket.send_json(
                    {
                        "type": "join",
                        "password": "team-secret",
                        "access_token": guest_token,
                        "client_id": "shared-client-id",
                    }
                )
                with pytest.raises(WebSocketDisconnect) as disconnected:
                    guest_socket.receive_json()
                assert disconnected.value.code == 4409

            with client.websocket_connect(f"/ws/rooms/{room_id}") as observer_socket:
                observer_socket.send_json(
                    {
                        "type": "join",
                        "password": "team-secret",
                        "access_token": observer_token,
                        "client_id": "observer-client",
                    }
                )
                peers = observer_socket.receive_json()["peers"]
                assert len(peers) == 2
                assert {peer["user_id"] for peer in peers} == {admin_id, observer_id}
                assert all(peer["user_id"] != guest_id for peer in peers)


PNG_BYTES = (
    b"\x89PNG\r\n\x1a\n\x00\x00\x00\rIHDR\x00\x00\x00\x01\x00\x00\x00\x01"
    b"\x08\x06\x00\x00\x00\x1f\x15\xc4\x89\x00\x00\x00\rIDATx\x9cc\xf8\x0f"
    b"\x00\x00\x01\x01\x00\x05\x18\xd8N\x00\x00\x00\x00IEND\xaeB`\x82"
)


def join_message(access_token: str, client_id: str) -> dict:
    return {
        "type": "join",
        "password": "team-secret",
        "access_token": access_token,
        "name": "Alex",
        "client_id": client_id,
    }


def test_image_upload_requires_joined_room_and_valid_image() -> None:
    with TestClient(app) as client:
        room_id, access_token = create_authenticated_room(client)
        headers = {
            "Authorization": f"Bearer {access_token}",
            "Content-Type": "image/png",
        }
        url = f"/api/rooms/{room_id}/images"

        assert client.post(url, content=PNG_BYTES).status_code == 401
        assert client.post(url, headers=headers, content=PNG_BYTES).status_code == 403

        with client.websocket_connect(f"/ws/rooms/{room_id}") as socket:
            socket.send_json(join_message(access_token, "client-a"))
            socket.receive_json()

            uploaded = client.post(url, headers=headers, content=PNG_BYTES)
            assert uploaded.status_code == 201
            src = uploaded.json()["src"]
            assert src.startswith("/api/images/") and src.endswith(".png")

            served = client.get(src)
            assert served.status_code == 200
            assert served.headers["content-type"] == "image/png"
            assert served.content == PNG_BYTES

            # An SVG (or anything that is not a raster image) is refused.
            svg = b'<svg xmlns="http://www.w3.org/2000/svg"><script/></svg>'
            assert client.post(url, headers=headers, content=svg).status_code == 415

            settings = app.state.settings
            previous_limit = settings.max_image_bytes
            settings.max_image_bytes = 10
            try:
                too_large = client.post(url, headers=headers, content=PNG_BYTES)
            finally:
                settings.max_image_bytes = previous_limit
            assert too_large.status_code == 413

        assert client.get("/api/images/../secret.png").status_code == 404
        assert client.get("/api/images/not-a-real-name.png").status_code == 404


def test_images_are_synced_and_saved() -> None:
    image = {
        "id": "image-a",
        "x": 10,
        "y": 20,
        "width": 320,
        "height": 200,
        "src": "https://example.com/cat.png",
    }
    with TestClient(app) as client:
        room_id, access_token = create_authenticated_room(client)
        with client.websocket_connect(f"/ws/rooms/{room_id}") as first:
            first.send_json(join_message(access_token, "client-a"))
            assert first.receive_json()["images"] == []
            with client.websocket_connect(f"/ws/rooms/{room_id}") as second:
                second.send_json(join_message(access_token, "client-b"))
                second.receive_json()
                first.receive_json()

                first.send_json({"type": "image:create", "image": image})
                created = second.receive_json()
                assert created["type"] == "board:image_create"
                assert created["image"]["src"] == image["src"]

                for bad_src in (
                    "javascript:alert(1)",
                    "data:image/png;base64,AAAA",
                    "/api/images/../../etc/passwd",
                ):
                    first.send_json(
                        {
                            "type": "image:create",
                            "image": {**image, "id": "bad", "src": bad_src},
                        }
                    )
                    assert first.receive_json() == {
                        "type": "error",
                        "message": "Invalid room message",
                    }

                moved = {**image, "x": 99}
                first.send_json({"type": "image:update", "image": moved})
                updated = second.receive_json()
                assert updated["type"] == "board:image_update"
                assert updated["image"]["x"] == 99

        with client.websocket_connect(f"/ws/rooms/{room_id}") as socket:
            socket.send_json(join_message(access_token, "client-c"))
            snapshot = socket.receive_json()
            assert [item["id"] for item in snapshot["images"]] == ["image-a"]
            socket.send_json({"type": "image:delete", "image_id": "image-a"})

        with client.websocket_connect(f"/ws/rooms/{room_id}") as socket:
            socket.send_json(join_message(access_token, "client-d"))
            assert socket.receive_json()["images"] == []
