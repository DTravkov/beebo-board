import asyncio
import hashlib
import hmac
import secrets
from typing import Any

from fastapi import WebSocket


def hash_password(password: str) -> str:
    salt = secrets.token_bytes(16)
    digest = hashlib.scrypt(password.encode(), salt=salt, n=2**14, r=8, p=1)
    return f"{salt.hex()}:{digest.hex()}"


def verify_password(password: str, stored_hash: str) -> bool:
    salt_hex, digest_hex = stored_hash.split(":", maxsplit=1)
    salt = bytes.fromhex(salt_hex)
    expected = bytes.fromhex(digest_hex)
    actual = hashlib.scrypt(password.encode(), salt=salt, n=2**14, r=8, p=1)
    return hmac.compare_digest(actual, expected)


class RoomManager:
    def __init__(self) -> None:
        self._rooms: dict[str, dict[str, Any]] = {}
        self._lock = asyncio.Lock()

    def create_room(self, room_id: str, password_hash: str) -> None:
        self._rooms[room_id] = {
            "password_hash": password_hash,
            "strokes": [],
            "clients": {},
        }

    def has_room(self, room_id: str) -> bool:
        return room_id in self._rooms

    def authenticate(self, room_id: str, password: str) -> bool:
        room = self._rooms.get(room_id)
        return room is not None and verify_password(password, room["password_hash"])

    async def join(
        self, room_id: str, socket: WebSocket, client_id: str, name: str
    ) -> None:
        async with self._lock:
            room = self._rooms[room_id]
            room["clients"][client_id] = {"socket": socket, "name": name}
            await socket.send_json(
                {
                    "type": "room:snapshot",
                    "strokes": room["strokes"],
                    "peers": self._peers(room),
                }
            )
            await self._broadcast(
                room,
                {
                    "type": "presence:sync",
                    "peers": self._peers(room),
                },
                exclude=client_id,
            )

    async def leave(
        self, room_id: str, client_id: str, socket: WebSocket
    ) -> None:
        async with self._lock:
            room = self._rooms.get(room_id)
            if (
                room is None
                or client_id not in room["clients"]
                or room["clients"][client_id]["socket"] is not socket
            ):
                return
            del room["clients"][client_id]
            await self._broadcast(
                room,
                {"type": "presence:sync", "peers": self._peers(room)},
            )

    async def publish_cursor(
        self, room_id: str, client_id: str, x: float, y: float
    ) -> None:
        async with self._lock:
            room = self._rooms.get(room_id)
            if room is None or client_id not in room["clients"]:
                return
            client = room["clients"][client_id]
            await self._broadcast(
                room,
                {
                    "type": "presence:cursor",
                    "client_id": client_id,
                    "name": client["name"],
                    "x": x,
                    "y": y,
                },
                exclude=client_id,
            )

    async def clear_cursor(self, room_id: str, client_id: str) -> None:
        async with self._lock:
            room = self._rooms.get(room_id)
            if room is None or client_id not in room["clients"]:
                return
            await self._broadcast(
                room,
                {"type": "presence:cursor_leave", "client_id": client_id},
                exclude=client_id,
            )

    async def apply(self, room_id: str, client_id: str, operation: Any) -> None:
        async with self._lock:
            room = self._rooms.get(room_id)
            if room is None or client_id not in room["clients"]:
                return

            if operation.type == "stroke:start":
                stroke = {
                    "id": operation.stroke_id,
                    "color": operation.color,
                    "width": operation.width,
                    "points": [{"x": operation.x, "y": operation.y}],
                }
                room["strokes"].append(stroke)
                event = {
                    "type": "board:stroke_start",
                    "stroke": stroke,
                    "client_id": client_id,
                }
            elif operation.type == "stroke:point":
                stroke = self._find_stroke(room["strokes"], operation.stroke_id)
                if stroke is None or len(stroke["points"]) >= 10000:
                    return
                point = {"x": operation.x, "y": operation.y}
                stroke["points"].append(point)
                event = {
                    "type": "board:stroke_point",
                    "stroke_id": operation.stroke_id,
                    "point": point,
                    "client_id": client_id,
                }
            elif operation.type == "stroke:points":
                stroke = self._find_stroke(room["strokes"], operation.stroke_id)
                points = [
                    {"x": point.x, "y": point.y} for point in operation.points
                ]
                if stroke is None or len(stroke["points"]) + len(points) > 10000:
                    return
                stroke["points"].extend(points)
                event = {
                    "type": "board:stroke_points",
                    "stroke_id": operation.stroke_id,
                    "points": points,
                    "client_id": client_id,
                }
            elif operation.type == "stroke:end":
                event = {
                    "type": "board:stroke_end",
                    "stroke_id": operation.stroke_id,
                    "client_id": client_id,
                }
            elif operation.type == "stroke:update":
                stroke = self._find_stroke(room["strokes"], operation.stroke.id)
                if stroke is None:
                    return
                updated_stroke = operation.stroke.model_dump()
                stroke.update(updated_stroke)
                event = {
                    "type": "board:stroke_update",
                    "stroke": updated_stroke,
                    "client_id": client_id,
                }
            elif operation.type == "stroke:delete":
                deleted_ids = set(operation.stroke_ids)
                room["strokes"] = [
                    stroke
                    for stroke in room["strokes"]
                    if stroke["id"] not in deleted_ids
                ]
                event = {
                    "type": "board:stroke_delete",
                    "stroke_ids": operation.stroke_ids,
                    "client_id": client_id,
                }
            else:
                room["strokes"].clear()
                event = {"type": "board:clear", "client_id": client_id}

            await self._broadcast(room, event, exclude=client_id)

    @staticmethod
    def _find_stroke(strokes: list[dict[str, Any]], stroke_id: str) -> dict[str, Any] | None:
        return next((stroke for stroke in reversed(strokes) if stroke["id"] == stroke_id), None)

    @staticmethod
    def _peers(room: dict[str, Any]) -> list[dict[str, str]]:
        return [
            {"id": client_id, "name": client["name"]}
            for client_id, client in room["clients"].items()
        ]

    @staticmethod
    async def _broadcast(
        room: dict[str, Any], event: dict[str, Any], exclude: str | None = None
    ) -> None:
        for client_id, client in list(room["clients"].items()):
            if client_id != exclude:
                await client["socket"].send_json(event)
