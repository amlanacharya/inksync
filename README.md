# InkSync

Just a fun Sunday project: an open-source, self-hosted notebook for visual learning.

Working today:

- Sign-in, notebooks and pages, typed notes with a handwriting-style font, and saving that survives a server crash
- A continuous view and a sheet view
- Text colours, highlight colours, page colours, and boxed labels for coloured headings
- Your own handwriting as a font, if you add one
- Equations, graphs with sliders, vectors, charts, Mermaid diagrams, SVG pictures, sketches, wireframes and handwriting
- Markdown import and zip export, a local Git history for every notebook, and search

Dictation, document import and shared editing are planned in the [backlog](docs/architecture/05-backlog.md).

## Run it

Needs Node 22.18 or newer, PostgreSQL 16 and Git 2.38 or newer.

```sh
npm ci
createdb inksync
cp .env.example .env        # then set AUTH_SECRET
npm run build
npm start                   # http://localhost:3000
```

The first account created is the owner. After that, sign-up is closed unless `SIGN_UP=open`. There is no password reset yet, because InkSync does not send mail.

To reach it from another device, put an HTTPS reverse proxy in front and set `PUBLIC_URL` to its address. The proxy must pass WebSocket connections on `/live`.

To write in your own hand, put a WOFF2 font of it at `data/fonts/my-hand.woff2` (or under `DATA_DIR`) and reload. A "My hand" button appears. Everyone who signs in to that install can use it, and characters it lacks are drawn in Kalam.

Back up the PostgreSQL database. It is the only complete copy. Each notebook also has a bare Git repository under `data/` (or `DATA_DIR`), updated every 30 seconds, which you can clone to read its history. Purged notebooks are removed from there too.

## Work on it

Set `PUBLIC_URL=http://localhost:5173` in `.env`, then run `npm run dev` and open that address.

```sh
npm run typecheck
export TEST_DATABASE_URL=postgres://postgres@localhost:5432/postgres
npm test                    # content rules, and the server against a real database
npx playwright install chromium
npm run e2e                 # browser, against a real server that the tests kill
```

The tests create and drop their own databases, so the role in `TEST_DATABASE_URL` must be allowed to create them.

| Folder | Holds |
|---|---|
| `apps/server` | API, live documents, storage |
| `apps/web` | Browser app |
| `packages/shared` | Types and limits used by both |
| `packages/content` | Note schema, Markdown, visual definitions, import and export |
| `packages/math` | Checked formula evaluation |
| `experiments` | Evidence behind the architecture. Not part of the app |
| `docs` | Requirements and [architecture](docs/architecture/README.md) |

MIT licence.
