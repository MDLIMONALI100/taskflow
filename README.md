# TaskFlow

[![CI](https://github.com/MDLIMONALI100/taskflow/actions/workflows/ci.yml/badge.svg)](https://github.com/MDLIMONALI100/taskflow/actions/workflows/ci.yml)
![TypeScript](https://img.shields.io/badge/TypeScript-strict-3178c6)
![License: MIT](https://img.shields.io/badge/license-MIT-green)

A full-stack Kanban board for organising work. Create boards, add columns and cards, and drag cards between columns. Every user's data is private to their account.

![TaskFlow board screenshot](docs/screenshot-board.jpg)

## Features

- **Accounts:** sign up and log in with email and password (bcrypt hashing, JWT sessions).
- **Boards, columns, cards:** full create, rename, edit and delete. New boards start with *To do / In progress / Done*.
- **Drag and drop:** move cards within or between columns. The UI updates instantly (optimistic updates) and rolls back if the server rejects the change.
- **Accessible:** cards can also be moved from the card editor with the keyboard. Light and dark themes follow your system setting.
- **Secure by default:** every query is scoped to the owner, so another user's board looks exactly like a missing one (404). Input is validated with Zod, and Helmet sets security headers.

## Tech stack

| Layer | Tools |
|---|---|
| Frontend | React 19, TypeScript, Vite, React Router, native HTML5 drag and drop |
| Backend | Node.js, Express 5, Zod, JSON Web Tokens, bcrypt |
| Database | PostgreSQL with Drizzle ORM and SQL migrations; embedded [PGlite](https://pglite.dev) for local dev and tests |
| Testing | Vitest and Supertest (API integration tests against a real Postgres engine) |
| DevOps | Docker Compose (Postgres + API + Nginx), GitHub Actions CI |

## Architecture

```
client/  React SPA ──fetch /api──▶  server/  Express REST API ──Drizzle──▶ PostgreSQL
                                       │
                                       └── same code runs on PGlite (in-process Postgres)
                                           for zero-setup local dev and fast tests
```

The server picks its database from `DATABASE_URL`: a `postgres://` URL connects to a real Postgres server, and anything else runs PGlite, a WebAssembly build of Postgres. That means you can clone the repo and run it **without installing Postgres or Docker**, while production still uses real Postgres. Tests run against PGlite too, so they exercise real SQL, constraints and transactions instead of mocks.

## Getting started

Requires Node.js 22 or newer.

```bash
git clone https://github.com/MDLIMONALI100/taskflow.git
cd taskflow
npm install
npm run dev
```

Open http://localhost:5173. The API runs on http://localhost:4000 and stores data in `server/.data/`.

To use your own Postgres server, copy `server/.env.example` to `server/.env` and set `DATABASE_URL`.

### Run with Docker

```bash
docker compose up --build
```

Open http://localhost:8080. This starts Postgres, the API and an Nginx container serving the built frontend.

## Scripts

| Command | What it does |
|---|---|
| `npm run dev` | Start the API and the frontend with hot reload |
| `npm test` | Run the API integration tests and frontend unit tests |
| `npm run typecheck` | Type-check both packages |
| `npm run build` | Production build of both packages |
| `npm run db:generate -w server` | Generate a SQL migration after changing `server/src/db/schema.ts` |

## API

All routes except auth require an `Authorization: Bearer <token>` header.

| Method | Route | Description |
|---|---|---|
| `POST` | `/api/auth/register` | Create an account, returns `{ token, user }` |
| `POST` | `/api/auth/login` | Log in, returns `{ token, user }` |
| `GET` | `/api/auth/me` | Current user |
| `GET` | `/api/boards` | List your boards |
| `POST` | `/api/boards` | Create a board with default columns |
| `GET` | `/api/boards/:id` | Board with its columns and cards |
| `PATCH` / `DELETE` | `/api/boards/:id` | Rename or delete a board |
| `POST` | `/api/boards/:id/columns` | Add a column |
| `PATCH` / `DELETE` | `/api/columns/:id` | Rename, reorder (`position`) or delete a column |
| `POST` | `/api/columns/:id/cards` | Add a card |
| `PATCH` | `/api/cards/:id` | Edit `title` / `description`, or move with `columnId` and `position` |
| `DELETE` | `/api/cards/:id` | Delete a card |

Errors use one shape: `{ "error": "message" }`, plus an `issues` array for validation errors.

## Project structure

```
server/
  src/
    app.ts          Express app (middleware, routes, error handling)
    auth.ts         JWT signing and the requireAuth middleware
    access.ts       Owner-scoped lookups used by every route
    db/             Drizzle schema and connection (Postgres or PGlite)
    routes/         auth and boards/columns/cards routers
  drizzle/          Generated SQL migrations
  test/             API integration tests
client/
  src/
    api.ts          Typed API client
    moveCard.ts     Pure function for optimistic card moves (unit tested)
    pages/          Login, boards list and board view
    components/     Header and card editor dialog
```

## License

MIT © [Md Limon Ali](https://mdlimonali.com)
