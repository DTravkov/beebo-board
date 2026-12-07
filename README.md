# Beebo Board

An open-source, collaborative whiteboard.
Create a room, share its link and password, and learn together in real time.

## Quickstart

### Docker Compose

1) Copy .env.example, rename it to .env, fill the missing values.
2) Start the services:
```powershell
docker compose up --build
```

Open **[http://localhost:5173](http://localhost:5173/)**. Stop with `Ctrl+C`
or run `docker compose down`.


## Tech Stack

- **Frontend:** React, TypeScript, Vite, and React Router
- **Backend:** Python, FastAPI, WebSockets, SQLAlchemy, and PostgreSQL
- **Deployment:** Docker, Docker Compose and Nginx


## DPG Compliance

We tried our best to ensure compliance to Apache-2.0 License and to [Digital Public Goods Standard](https://digitalpublicgoods.net/standard).

| DPG indicator | Project alignment |
| --- | --- |
| 1. Relevance to the SDGs | Supports **SDG 4: Quality Education** through a free, collaborative online whiteboard. |
| 2. OSI Approved open license | The source is available under the [Apache-2.0 license](LICENSE). |
| 3. Clear ownership | Source ownership is documented in [NOTICE](NOTICE). |
| 4. Platform independence | Uses open standards and technology in its stack, so it can run across various environments and browsers. |
| 5. Documentation | Installation and usage are documented in the [README](README.md); contribution instructions are in [CONTRIBUTING.md](CONTRIBUTING.md). |
| 6. Data and content extraction | Users can export boards and import previously exported JSON files. |
| 7. Privacy and applicable laws | JWT-authenticated accounts and room passwords control access. Passwords use salted scrypt hashes. |
| 8. Standards and best practices | Built with open-source web, API, WebSocket, database, and container technologies, has testing suite and working CI pipeline on GitHub. |
| 9. Do No Harm by Design | Access is restricted by authentication and room passwords. Room administrators allow to moderate room members and content.|
| 9a. Data privacy and security | Presence data is held in backend memory only; rooms (owner and password hash), board contents and ban records are stored in the database. No PII is collected(except email). No PII is processed or shared. |
| 9b. Inappropriate and illegal content | No illegal or inappropriate content is embedded into source code of the software. |
| 9c. Protection from harassment | The software design and interface are free from harrassment, insults, and explicit content. |

## Contributing

See the [contribution guide](CONTRIBUTING.md) before opening an issue or pull
request.

## License

The project is being developed under [Apache-2.0](LICENSE).
[Code-of-Conduct](CODE_OF_CONDUCT.md).


## Ownership

Copyright notice can be found in [Notice](NOTICE)