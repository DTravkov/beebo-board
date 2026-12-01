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
