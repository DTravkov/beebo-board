# Beebo Board

A password-protected, open-source, collaborative whiteboard.
Create a room, share its link and password, and learn together in real time.

## Quickstart

### Docker Compose

From the project root, run:

```powershell
docker compose up --build
```

Open **[http://localhost:5173](http://localhost:5173/)**. Stop with `Ctrl+C`
or run `docker compose down`.

### npm

Requires Node.js 22.12+. Start the frontend:

```powershell
npm --prefix frontend ci
npm --prefix frontend run dev
```

In another terminal, start the backend:

```powershell
cd backend
python -m pip install -e .
python -m uvicorn app.main:app --reload
```

Open **[http://localhost:5173](http://localhost:5173/)**.

## Tech Stack

- **Frontend:** React, TypeScript, Vite, and React Router
- **Backend:** Python, FastAPI, and WebSockets
- **Deployment:** Docker, Docker Compose and Nginx

## Contributing

See the [contribution guide](CONTRIBUTING.md) before opening an issue or pull
request.

## License

The project is being developed under [Apache-2.0](LICENSE).
[Code-of-Conduct](CODE_OF_CONDUCT.md).
