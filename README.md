# InkSync

Just a fun Sunday project: an open-source, self-hosted notebook for visual learning.

Working today: sign-in, notebooks and pages, typed notes with a handwriting-style font, and saving that survives a server crash. Git history, formulas, drawing, import, dictation and shared editing are planned in the [backlog](docs/architecture/05-backlog.md).

## Run it

Needs Node 22.18 or newer and PostgreSQL 16.

```sh
npm ci
createdb inksync
cp .env.example .env        # then set AUTH_SECRET
npm run build
npm start                   # http://localhost:3000
```

The first account created is the owner. After that, sign-up is closed unless `SIGN_UP=open`. There is no password reset yet, because InkSync does not send mail.

To reach it from another device, put an HTTPS reverse proxy in front and set `PUBLIC_URL` to its address. The proxy must pass WebSocket connections on `/live`.

Back up the PostgreSQL database. It holds everything until Git history is built.

## Work on it

Set `PUBLIC_URL=http://localhost:5173` in `.env`, then run `npm run dev` and open that address.

```sh
npm run typecheck
export TEST_DATABASE_URL=postgres://postgres@localhost:5432/postgres
npm test                    # server, against a real database
npx playwright install chromium
npm run e2e                 # browser, against a real server that the tests kill
```

The tests create and drop their own databases, so the role in `TEST_DATABASE_URL` must be allowed to create them.

| Folder | Holds |
|---|---|
| `apps/server` | API, live documents, storage |
| `apps/web` | Browser app |
| `packages/shared` | Types and limits used by both |
| `experiments` | Evidence behind the architecture. Not part of the app |
| `docs` | Requirements and [architecture](docs/architecture/README.md) |

MIT licence.
