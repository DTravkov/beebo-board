# Beebo Board

A password-protected, open-source, collaborative whiteboard.
Create a room, share its link and password, and learn together in real time.

## Quickstart

### Docker Compose

From the project root, create the ignored local environment file from the
template, then start the services:

```powershell
Copy-Item .env.example .env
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
- **Backend:** Python, FastAPI, WebSockets, SQLAlchemy, and PostgreSQL
- **Deployment:** Docker, Docker Compose and Nginx

Docker Compose reads PostgreSQL credentials and the backend connection URL from
the root `.env` file. Keep `.env` local and update `.env.example` when adding
environment variables. User registration is available at `/auth/register`; login is
available at `/auth/jwt/login`. Set a stable, randomly generated `AUTH_SECRET`
for deployments so JWTs remain valid across restarts. Room and board state is
still held in backend memory; it is not persisted to the database yet, and
board routes are not yet restricted to authenticated users.

## DPG Compliance

We tried our best to ensure compliance to Apache-2.0 License and to [Digital Public Goods Standard](https://digitalpublicgoods.net/standard).

| DPG indicator | Project alignment |
| --- | --- |
| 1. Relevance to the SDGs | Supports **SDG 4: Quality Education** by providing solution for group work without paid subscription or any service costs. |
| 2. OSI Approved open license | The source is distributed under the [Apache-2.0 license](LICENSE). |
| 3. Clear ownership | Ownership for the source code is documented within [Notice](NOTICE) |
| 4. Platform independence | Uses open-source components, designed to run in containerized environment, accessible from most popular browsers |
| 5. Documentation | The [README](README.md), [contribution guide](CONTRIBUTING.md) for now, and we plan to expand documentation further |
| 6. Data and content extraction | Board data can be exported to and imported from a JSON file. |
| 7. Privacy and applicable laws | Room passwords are stored as salted scrypt hashes; Board data, that is sent through backend, will be encrypted in near future |
| 8. Standards and best practices | Uses standard web, HTTP, WebSocket, container, and open-source software practices. Architecture of different services is being inspected and overhauled. |
| 9. Do No Harm by Design | Room passwords limit access and collaboration is not dependent on an external service; Further authentication and authorization updates will allow to adminisrate rooms, its members, and prevent abuse. |
| 9a. Data privacy and security | Board and presence data are held in backend memory. Passwords are hashed, and runtime data will be encrypted in future update. |
| 9b. Inappropriate and illegal content | In future updates, the administrator of a room will be able to block and kick any user who poses harm. Application, by design, is not able to itself spread the explicit content |
| 9c. Protection from harassment | In future updates, the administrator of a room will be able to block and kick any user who poses harm. Application, by design, is not able to be used in harrassing people |

## Contributing

See the [contribution guide](CONTRIBUTING.md) before opening an issue or pull
request.

## License

The project is being developed under [Apache-2.0](LICENSE).
[Code-of-Conduct](CODE_OF_CONDUCT.md).


## Ownership

Copyright notice can be found in [Notice](NOTICE)