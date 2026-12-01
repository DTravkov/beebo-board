# Agent guide

## Stack

- Frontend: React 18, TypeScript, Vite, React Router, and CSS.
- Backend: Python 3.10+, FastAPI, Pydantic, and WebSockets; tests use pytest.
- Docker Compose runs the frontend and backend. The frontend's Nginx config proxies API and WebSocket requests.

## Repository map

```text
backend/
  app/
    main.py                 # HTTP routes, WebSocket schemas and dispatch
    room_manager.py         # Room membership, in-memory board state, broadcasts
  tests/                    # Backend API and WebSocket tests
  pyproject.toml            # Python dependencies and pytest configuration
  Dockerfile
frontend/
  src/
    main.tsx                 # React entry point
    App.tsx                  # Route table
    routes/                  # HomePage and RoomPage composition
    features/
      rooms/api/            # Room HTTP API
      whiteboard/
        components/         # Toolbar, CanvasStage, share UI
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
Rooms and strokes are held in backend memory; restarting or recreating the
backend loses active boards. Do not restart a live backend without approval.

## Architecture and guidelines

- In the frontend, `RoomPage` composes the screen and page-level state. Components handle presentation, local UI state, and simple event mapping; keep network setup and substantial domain logic out of them.
- Keep HTTP calls in feature `api/` modules and WebSocket lifecycle/state in hooks. Keep pointer/zoom behavior in `useCanvasInteractions`, canvas sizing/rendering in `CanvasStage`, and reusable geometry in `canvasGeometry.ts`.
- Backend `main.py` owns routes, message schemas, validation, and WebSocket dispatch; `RoomManager` owns room state and broadcasts. Frontend and backend message schemas are separate implementations, so update both when changing the protocol.
- Keep transient presence separate from persisted strokes. Follow existing typed patterns, styles, and error handling; make focused changes and add tests for behavior changes.
- Keep modules focused by responsibility, but split code when it improves clarity or testability—not just to reduce file length. Avoid unnecessary abstractions and dependencies.
- Room state is in-memory and the backend assumes one worker. Don’t imply persistence or multi-worker support.

## Validation

- Frontend (`frontend/`): `npm run build`
- Backend (`backend/`): `python -m pytest -q`
- The frontend currently has no test or lint scripts; `npm run build` runs TypeScript checks and the production build.
