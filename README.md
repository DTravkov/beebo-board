# Beebo Board

An open-source, collaborative whiteboard.
Create a room, share its link and password, and learn together in real time.

## Contents

1. [Project description](#project-description)
2. [Problem & solution](#problem--solution)
3. [SDG alignment](#sdg-alignment)
4. [How to use the project](#how-to-use-the-project)
5. [How to contribute](#how-to-contribute)
6. [License](#license)
7. [Documentation](#documentation)
8. [Team members & roles](#team-members--roles)
9. [DPG compliance](#dpg-compliance)

## Project description

Beebo Board is a web-based whiteboard for real-time collaboration. Registered
users create password-protected rooms and share the link with others. Everyone
in the room draws on the same board and sees changes live. Room administrators
can moderate members, change the password and ban users. Boards can be exported
to and imported from JSON.

**Tech stack**

- **Frontend:** React, TypeScript, Vite, React Router
- **Backend:** Python, FastAPI, WebSockets, SQLAlchemy, PostgreSQL
- **Deployment:** Docker, Docker Compose, Nginx

## Problem & solution

**Problem.** Many online whiteboards are proprietary, require paid plans for
basic collaboration, or collect more personal data than needed. This limits
access for students, teachers and small learning groups, especially those with
limited budgets.

**Solution.** Beebo Board is a free, self-hostable whiteboard under an open
license. It needs only an email to sign up, keeps access control simple (an
account plus a room password), and runs with a single `docker compose up`, so
any school, community or individual can host their own instance.

## SDG alignment

Beebo Board supports **[SDG 4: Quality Education](https://sdgs.un.org/goals/goal4)**,
in particular inclusive and equitable access to learning tools. It gives
learners and teachers a free, open and privacy-conscious space to study and
work together remotely.

## How to use the project

### Run it (Docker Compose)

Requirements: [Docker](https://docs.docker.com/get-docker/) with Compose.

1. Copy `.env.example` to `.env` and fill in the values
   (see [docs/configuration.md](docs/configuration.md)).
2. Start the services:
   ```bash
   docker compose up --build
   ```
3. Open **<http://localhost:5173>**. Stop with `Ctrl+C` or `docker compose down`.

### Use it

1. Register an account and log in.
2. Create a room and set a room password.
3. Share the room link and password with your collaborators.
4. Draw and work together in real time. Room admins can moderate members.
5. Export the board as JSON at any time, or import a previously exported file.

See [docs/usage.md](docs/usage.md) for a fuller walkthrough.

### Run the tests

```bash
cd backend
pip install -e ".[dev]"
pytest
```

## How to contribute

Contributions are welcome. In short: **open an issue first**, wait for
maintainers to confirm the scope, then open a pull request that references it.
Small documentation fixes (typos, broken links) don't need an issue.

Read the full [contribution guide](CONTRIBUTING.md) and our
[Code of Conduct](CODE_OF_CONDUCT.md) before you start. Issue and pull request
templates are in [.github](.github).

## License

Beebo Board is released under the [Apache License 2.0](LICENSE).

In plain terms: you may use, modify and distribute the software, including for
commercial purposes, as long as you keep the license and copyright notice
([NOTICE](NOTICE)) and state significant changes. The software is provided
"as is", without warranty. This is a summary, not legal advice. The
[LICENSE](LICENSE) file is the authoritative text.

## Documentation

- [Usage guide](docs/usage.md): how to use the whiteboard
- [Configuration](docs/configuration.md): environment variables
- [Architecture & API](docs/architecture.md): components, endpoints, WebSocket

## Team members & roles

| Member | Role | GitHub |
| --- | --- | --- |
| Travkov Demid | Developer, project co-owner | [@DTravkov](https://github.com/DTravkov) |
| Titov Rodion | Developer, project co-owner | TODO: add GitHub handle |

<!-- TODO: confirm the exact roles (e.g. backend, frontend, documentation) and add any other team members. -->

## DPG compliance

We tried our best to ensure compliance with the Apache-2.0 License and the
[Digital Public Goods Standard](https://digitalpublicgoods.net/standard).

| DPG indicator | Project alignment |
| --- | --- |
| 1. Relevance to the SDGs | Supports **SDG 4: Quality Education** through a free, collaborative online whiteboard. |
| 2. OSI Approved open license | The source is available under the [Apache-2.0 license](LICENSE). |
| 3. Clear ownership | Source ownership is documented in [NOTICE](NOTICE). |
| 4. Platform independence | Uses open standards and technology in its stack, so it can run across various environments and browsers. |
| 5. Documentation | Installation and usage are documented in the [README](README.md) and [docs](docs/); contribution instructions are in [CONTRIBUTING.md](CONTRIBUTING.md). |
| 6. Data and content extraction | Users can export boards and import previously exported JSON files. |
| 7. Privacy and applicable laws | JWT-authenticated accounts and room passwords control access. Passwords use salted scrypt hashes. |
| 8. Standards and best practices | Built with open-source web, API, WebSocket, database, and container technologies, has a testing suite and a working CI pipeline on GitHub. |
| 9. Do No Harm by Design | Access is restricted by authentication and room passwords. Room administrators can moderate room members and content. |
| 9a. Data privacy and security | Presence data is held in backend memory only; rooms (owner and password hash), board contents and ban records are stored in the database. No PII is collected (except email). No PII is processed or shared. |
| 9b. Inappropriate and illegal content | No illegal or inappropriate content is embedded into the source code of the software. |
| 9c. Protection from harassment | The software design and interface are free from harassment, insults, and explicit content. |
