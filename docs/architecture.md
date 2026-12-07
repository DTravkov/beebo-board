# Architecture & API

## Components

```
Browser (React + Vite, served by Nginx)
   │  REST (/api, /auth)      WebSocket (/ws/rooms/{id})
   ▼
FastAPI backend ── services ── repositories ── PostgreSQL
   └── image storage (Docker volume)
```

- `frontend/src/features/` – auth, rooms and whiteboard code
- `frontend/src/routes/` – pages (home, create, room)
- `backend/app/api/` – HTTP and WebSocket endpoints
- `backend/app/services/` – business logic
- `backend/app/repositories/` – database access
- `backend/app/models.py` – SQLAlchemy models

## REST API

| Method | Path | Description |
| --- | --- | --- |
| POST | `/auth/register` | Register a user |
| POST | `/auth/jwt/login` | Log in, returns a JWT |
| GET | `/api/rooms` | List rooms owned by the current user |
| POST | `/api/rooms` | Create a room |
| GET | `/api/rooms/{room_id}` | Get a room |
| PUT | `/api/rooms/{room_id}/password` | Change the room password |
| PUT | `/api/rooms/{room_id}/admin` | Update admin rights |
| GET | `/api/rooms/{room_id}/banned` | List banned users |
| POST | `/api/rooms/{room_id}/banned` | Ban a user |
| DELETE | `/api/rooms/{room_id}/banned/{user_id}` | Unban a user |
| POST | `/api/rooms/{room_id}/images` | Upload an image to a room |
| GET | `/api/images/{name}` | Fetch an image |

Full, always up-to-date schemas are served by FastAPI at `/docs`.

## WebSocket

`/ws/rooms/{room_id}`: the client sends a join message first; invalid joins
are closed with code `4400`. After joining, board updates are broadcast to all
members of the room.
