# Canvas

A small, password-protected collaborative whiteboard. Room state and active
connections live in the FastAPI process memory; rooms and drawings are lost
when that process restarts. This MVP is intended for a single backend worker.

## Run locally

### Backend

```powershell
cd backend
python -m venv .venv
.\.venv\Scripts\Activate.ps1
python -m pip install -e ".[dev]"
uvicorn app.main:app --reload
```

The API listens on `http://localhost:8000`. Set `FRONTEND_ORIGIN` if the Vite
frontend is served from a different origin.

### Frontend

```powershell
cd frontend
npm install
npm run dev
```

Open the Vite URL, create a room with a password, then use **Share** to copy
the room link and password for collaborators. To point the frontend at another
backend, set `VITE_API_URL` before starting or building Vite.

## Run with Docker Compose

From the project root:

```powershell
docker compose up --build
```

Open `http://localhost:5173`. The frontend container serves the built app and
proxies API and WebSocket traffic to the backend container. The API is also
available directly at `http://localhost:8000`. Stop the services with
`Ctrl+C`, or run `docker compose down` in another terminal.

## MVP behavior

- Create a room and protect it with a password.
- Join by room link and password; each join receives the latest board snapshot.
- Draw freehand with live stroke synchronization and reconnect snapshot refresh.
- Select, move, and resize individual strokes; erase strokes by dragging.
- Choose pen size and color from the pen palette, including a custom color picker.
- Pan with the hand tool or middle mouse button, and zoom with the wheel or
  canvas controls.
- Clear the shared board.
- Rooms, presence, and strokes are in-memory and are not durable or shared
  across multiple backend workers.
