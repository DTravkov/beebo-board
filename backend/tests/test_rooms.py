from fastapi.testclient import TestClient
from starlette.websockets import WebSocketDisconnect

from app.main import app
import pytest


def test_room_password_and_board_snapshot() -> None:
    with TestClient(app) as client:
        created = client.post("/api/rooms", json={"password": "team-secret"})
        assert created.status_code == 201
        room_id = created.json()["room_id"]

        with client.websocket_connect(f"/ws/rooms/{room_id}") as socket:
            socket.send_json(
                {
                    "type": "join",
                    "password": "team-secret",
                    "name": "Alex",
                    "client_id": "client-a",
                }
            )
            snapshot = socket.receive_json()
            assert snapshot["type"] == "room:snapshot"
            assert snapshot["strokes"] == []
            assert snapshot["peers"] == [{"id": "client-a", "name": "Alex"}]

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
        room_id = client.post(
            "/api/rooms", json={"password": "team-secret"}
        ).json()["room_id"]
        with client.websocket_connect(f"/ws/rooms/{room_id}") as first:
            first.send_json(
                {
                    "type": "join",
                    "password": "team-secret",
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
        room_id = client.post(
            "/api/rooms", json={"password": "team-secret"}
        ).json()["room_id"]
        with client.websocket_connect(f"/ws/rooms/{room_id}") as first:
            first.send_json(
                {
                    "type": "join",
                    "password": "team-secret",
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
                            "name": "Taylor",
                            "client_id": "client-c",
                        }
                    )
                    snapshot = third.receive_json()
                    assert snapshot["strokes"] == []


def test_invalid_cursor_presence_is_rejected() -> None:
    with TestClient(app) as client:
        room_id = client.post(
            "/api/rooms", json={"password": "team-secret"}
        ).json()["room_id"]
        with client.websocket_connect(f"/ws/rooms/{room_id}") as socket:
            socket.send_json(
                {
                    "type": "join",
                    "password": "team-secret",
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
        room_id = client.post(
            "/api/rooms", json={"password": "team-secret"}
        ).json()["room_id"]
        with client.websocket_connect(f"/ws/rooms/{room_id}") as first:
            first.send_json(
                {
                    "type": "join",
                    "password": "team-secret",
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
        room_id = client.post(
            "/api/rooms", json={"password": "team-secret"}
        ).json()["room_id"]
        with client.websocket_connect(f"/ws/rooms/{room_id}") as first:
            first.send_json(
                {
                    "type": "join",
                    "password": "team-secret",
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
        room_id = client.post(
            "/api/rooms", json={"password": "team-secret"}
        ).json()["room_id"]
        with client.websocket_connect(f"/ws/rooms/{room_id}") as first:
            first.send_json(
                {
                    "type": "join",
                    "password": "team-secret",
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
                    "name": "Taylor",
                    "client_id": "client-c",
                }
            )
            assert socket.receive_json()["notes"] == []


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
        room_id = client.post(
            "/api/rooms", json={"password": "team-secret"}
        ).json()["room_id"]
        with client.websocket_connect(f"/ws/rooms/{room_id}") as socket:
            socket.send_json(
                {
                    "type": "join",
                    "password": "team-secret",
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


def test_room_rejects_wrong_password() -> None:
    with TestClient(app) as client:
        room_id = client.post(
            "/api/rooms", json={"password": "correct-password"}
        ).json()["room_id"]
        with client.websocket_connect(f"/ws/rooms/{room_id}") as socket:
            socket.send_json(
                {
                    "type": "join",
                    "password": "incorrect",
                    "name": "Guest",
                    "client_id": "client-a",
                }
            )
            with pytest.raises(WebSocketDisconnect):
                socket.receive_json()
