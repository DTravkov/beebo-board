from fastapi.testclient import TestClient
from starlette.websockets import WebSocketDisconnect

from app.main import app, rooms
import pytest


def test_room_password_and_board_snapshot() -> None:
    rooms._rooms.clear()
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
    rooms._rooms.clear()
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
    rooms._rooms.clear()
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
    rooms._rooms.clear()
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
    rooms._rooms.clear()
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


def test_room_rejects_wrong_password() -> None:
    rooms._rooms.clear()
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
