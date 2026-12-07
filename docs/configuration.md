# Configuration

Copy `.env.example` to `.env` before starting. Docker Compose reads it.

| Variable | Purpose |
| --- | --- |
| `POSTGRES_DB` | PostgreSQL database name |
| `POSTGRES_USER` | PostgreSQL user |
| `POSTGRES_PASSWORD` | PostgreSQL password. Use a strong value. |
| `DATABASE_URL` | Backend database connection string (async, `postgresql+asyncpg://...`) |
| `AUTH_SECRET` | Secret used to sign JWTs. Use a long random value and keep it private. |
| `FRONTEND_ORIGIN` | Origin the frontend is served from (used for CORS), e.g. `http://localhost:5173` |
| `VITE_API_URL` | API base URL used by the frontend build. Leave empty to use the same origin. |

Never commit your real `.env` file.

## Ports

| Service | Port |
| --- | --- |
| Frontend (Nginx) | 5173 |
| Backend (FastAPI) | 8000 |

Backend health check: `GET /health`. Interactive API docs (FastAPI default):
`/docs`.
