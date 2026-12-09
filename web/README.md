# Web UI

Browser interface for searching 5-second segments of the MONET thermal drone videos with natural-language queries. React + Vite + TypeScript, plain CSS. The API contract is in `../docs/api_contract.md`.

## Setup

```
cd web
npm install
```

## Run

Real backend (start the API first, from the repository root):

```
$env:HF_HUB_OFFLINE='1'
.venv\Scripts\python.exe -m uvicorn monet.api.app:app --app-dir src --port 8000
```

then, in `web/`:

```
npm run dev
```

Open http://127.0.0.1:5173. The dev server proxies `/api`, `/videos` and `/thumbs` to `http://127.0.0.1:8000`.

Mock data (no backend needed):

```
npm run dev:mock
```

Search responses come from `src/mocks/`. Media requests are still proxied: with the backend running, real thumbnails and videos appear; without it, placeholders are shown.

## Build

```
npm run build
```

Type-checks and writes the static app to `web/dist/` (`base: "/"`), to be served next to the API.

## Single-command run

Build the UI once (again after UI changes):

```
cd web
npm run build
```

then, from the repository root:

```
.venv\Scripts\python.exe scripts\serve.py
```

Open http://127.0.0.1:8000. One server provides the API, the media files and the built UI; no Vite dev server is needed. Search URLs such as `/?q=people%20walking&lang=en` can be bookmarked or reloaded. `--open` opens the browser once the index is loaded. If `web/dist/` is missing, the API still runs and the root page explains how to build the UI.

## Player

Selecting a result plays the clip from the segment start and loops the segment. Click the timeline (or focus it and use the arrow keys, Shift for 5 s steps) to seek anywhere in the clip; seeking outside the segment pauses the loop, and "Loop segment" returns to it.
