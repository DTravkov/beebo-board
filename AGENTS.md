# Agent guide

## Stack

- Frontend: React 18, TypeScript, Vite, React Router, and CSS.
- Backend: Python 3.10+, FastAPI, Pydantic, and WebSockets; tests use pytest.
- Docker Compose runs the frontend and backend. The frontend's Nginx config proxies API and WebSocket requests.

## Repository map

```text
backend/
  app/
    api/
      auth.py               # Registration and JWT authentication routes
      rooms.py              # Room creation and admin HTTP endpoints
      websocket.py          # Authenticated room WebSocket protocol
    core/
      config.py             # Application and database settings
      database.py           # SQLAlchemy engine, sessions and table setup
      security.py           # Password hashing and verification
    repositories/
      room_metadata_repository.py # SQLAlchemy persistence for room metadata and bans
      room_repository.py    # Active in-memory room storage abstraction
    services/
      room_service.py       # Room membership, board state and broadcasts
    main.py                 # FastAPI app assembly and lifespan
    models.py               # SQLAlchemy user, room metadata and ban models
    schemas.py              # Pydantic API and WebSocket message schemas
  tests/                    # Backend auth, model, API and WebSocket tests
  pyproject.toml            # Python dependencies and pytest configuration
  Dockerfile
frontend/
  src/
    main.tsx                 # React entry point
    App.tsx                  # Route table
    routes/                  # HomePage and RoomPage composition
    features/
      auth/                 # Auth state, API calls and login/register UI
      rooms/api/            # Room HTTP API
      whiteboard/
        components/         # Toolbar, CanvasStage, People and share UI
        hooks/              # WebSocket state and canvas interactions
        types/              # Frontend board and message types
        utils/              # Canvas geometry
    lib/                    # Shared frontend configuration
    styles.css              # Application styles
  package.json              # Frontend dependencies and scripts
  vite.config.ts
  Dockerfile
  nginx.conf                # Static hosting and API/WebSocket proxy
docker-compose.yml
README.md
```

## Run with Docker

From the repository root:

```powershell
docker compose up --build
```

Open `http://localhost:5173`. Stop with `Ctrl+C` or run `docker compose down`.
Active room state, strokes, notes, and connected clients are held in backend
memory; restarting or recreating the backend loses active boards. Room metadata
and bans are stored in the database. Do not restart a live backend without
approval.

## Architecture and guidelines

- In the frontend, `RoomPage` composes the screen and page-level state. Components handle presentation, local UI state, and simple event mapping; keep network setup and substantial domain logic out of them.
- Keep HTTP calls in feature `api/` modules and WebSocket lifecycle/state in hooks. Keep pointer/zoom behavior in `useCanvasInteractions`, canvas sizing/rendering in `CanvasStage`, and reusable geometry in `canvasGeometry.ts`.
- Frontend and backend message schemas are separate implementations, so update both when changing the WebSocket protocol.
- Keep transient presence separate from persisted strokes. Follow existing typed patterns, styles, and error handling; make focused changes and add tests for behavior changes.
- Keep modules focused by responsibility, but split code when it improves clarity or testability—not just to reduce file length. Avoid unnecessary abstractions and dependencies.
- Room state is in-memory and the backend assumes one worker. Don’t imply persistence or multi-worker support.

### Backend: three-layer architecture

1. **API/transport layer (`app/api/`, `app/schemas.py`)** handles HTTP and WebSocket requests, authentication, validation, response codes, and orchestration. Keep protocol-specific handling in the relevant router.
2. **Service/domain layer (`app/services/`)** owns room behavior: membership, board operations, transient presence, and broadcasts. It should not depend on FastAPI or SQLAlchemy sessions.
3. **Repository/data-access layer (`app/repositories/`)** encapsulates storage. `RoomRepository` abstracts active in-memory room state; `RoomMetadataRepository` uses an `AsyncSession` for room metadata and banned-user queries. Use repositories instead of accessing these models through a session in API or WebSocket handlers.

SQLAlchemy models live in `app/models.py`; engine and session setup live in `app/core/database.py`.

## Validation

- Frontend (`frontend/`): `npm run build`
- Backend (`backend/`): `python -m pytest -q`
- The frontend currently has no test or lint scripts; `npm run build` runs TypeScript checks and the production build.
