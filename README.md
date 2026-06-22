# mem0-local

An **all-local** [mem0](https://github.com/mem0ai/mem0) memory stack — no API keys, no
Ollama, no LLM calls. A vendored mem0 FastAPI backend (configured to store memories
verbatim) plus a focused React frontend and a Claude Code MCP server.

Memories are embedded by a local HuggingFace model and stored in Qdrant; everything runs
on your machine and offline at runtime.

> For the design rationale, the models in play, and how the pieces fit together with mem0,
> see **[docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)**.

## How it fits together

```
Claude Code ──(stdio MCP)──▶ mcp/server.js ─┐
                                            ├──▶ mem0 REST API ──▶ Qdrant   (vectors, :6333)
Browser ──▶ frontend (Vite :5173) ──/api──▶ │      (:8888)     └──▶ Postgres (auth/app data, :8432)
                                            ┘
```

The backend is mem0's own server (`mem0ai`) vendored into `vendor/mem0` and patched with the
files in `overrides/server/`. A single **`config.toml`** at the repo root configures every
component.

## Prerequisites

- Podman 4.9.3 + podman-compose 1.0.6
- Node.js v22
- An internet connection for the **first** `make setup` / image build only (clones mem0 and
  pre-caches the HuggingFace embedder model into the image). The running stack is fully
  offline — no Ollama, no API keys.

## Quick start

```bash
# One-time: vendor mem0, apply overrides + config.toml, install npm deps
make setup

# Terminal 1: start backend containers (mem0 API + Postgres + Qdrant)
make up

# Terminal 2: start the frontend dev server
make frontend-dev
```

Open http://localhost:5173

`make setup` clones `mem0ai/mem0` into `vendor/mem0` (or fast-forward pulls it), copies
`overrides/server/` on top of `vendor/mem0/server`, and copies `config.toml` into the backend
(mounted into the container at `/app/config.toml`). `vendor/` is git-ignored.

## Configuration

**`config.toml` at the repo root is the single source of truth.** There is no `.env` file.
Every runtime reads this one file:

- **Make** — extracts individual values via `scripts/toml-get.py` (Make can't parse TOML),
  used to inject the Postgres bootstrap credentials for `make up`.
- **Backend** — `overrides/server/config_loader.py` loads it with `tomllib` and maps the
  values onto the environment variables the stock mem0 server already expects.
- **MCP server** — `mcp/server.js` parses it with `smol-toml`.
- **Frontend** — `frontend/vite.config.ts` parses it with `smol-toml` to set the dev proxy
  target and the default profile.

| Section | Keys | Purpose |
|---|---|---|
| `[api]` | `url` | mem0 REST API URL (frontend proxy target + MCP base) |
| `[profile]` | `default`, `model_tag` | Active profile/namespace and the default model tag applied to new memories |
| `[embedder]` | `model`, `dims` | Local HuggingFace embedder and its embedding dimensions (feeds both the embedder and the Qdrant collection) |
| `[memory]` | `infer` | `false` → store memories verbatim, never call an LLM |
| `[qdrant]` | `host`, `port`, `collection` | Vector store (semantic search) |
| `[postgres]` | `host`, `port`, `db`, `user`, `password`, `app_db` | App/auth database |
| `[server]` | `auth_disabled`, `jwt_secret`, `dashboard_url`, `telemetry`, `request_log_retention_days` | Backend server settings |

> `jwt_secret` and `[postgres].password` ship as **change-me placeholders** — generate real
> values before exposing this stack beyond localhost.

## Features

### Model tagging

The **Add** form includes a model selector (Fable / Opus / Sonnet / Haiku). Each saved memory
is tagged with `metadata.model`, and the **Memories** and **Search** tabs render colour-coded
badges so you can see at a glance which model produced each entry. This tag is purely
organizational metadata — no model is ever invoked.

### Profiles

A *profile* is a named memory namespace (mem0's `user_id`). The **EntitySelector** dropdown in
the UI switches the active profile; the MCP server tracks an active profile per session.

### MCP server

`mcp/` contains a Claude Code MCP server (stdio JSON-RPC) that exposes **five tools**:

| Tool | Description |
|---|---|
| `remember` | Store a memory under the active profile, tagged with a model. Pass `model: "all"` to store one copy per model (fable/opus/sonnet/haiku). |
| `recall` | Semantic search over the active profile's memories. |
| `list-profiles` | List all profiles and their memory counts. |
| `new-profile` | Switch the active profile for this session (created implicitly on first `remember`). |
| `delete-profile` | Delete a profile and all its memories. |

The default model tag comes from `config.toml [profile].model_tag` (or the `MEM0_MODEL` env var
when set); override it per call via the `model` argument on `remember`.

#### Register with Claude Code

```bash
make mcp-install   # claude mcp add mem0-local --scope user -- <node> mcp/server.js
```

`mcp-install` registers the server with **no `--env` flags** — the server resolves
`config.toml` relative to `server.js`. After running it, type `/mcp` in Claude Code to connect.

To print an equivalent env-var-based config snippet without installing:

```bash
make mcp-print-config
```

## Testing

```bash
make test       # Playwright frontend tests (7, mocked, fast)
make mcp-test    # MCP JSON-RPC smoke tests against the live backend
```

`make test` requires the Vite dev server (`make frontend-dev`). `make mcp-test` requires the
backend (`make up`); it asserts `tools/list` returns 5 tools and exercises
`remember` / `recall` / `list-profiles` / `new-profile`.

## Makefile targets

| Target | Description |
|---|---|
| `setup` | Vendor mem0, apply overrides + `config.toml`, install npm deps (frontend + mcp) |
| `up` | Start backend containers (mem0 API + Postgres + Qdrant) |
| `down` | Stop containers |
| `frontend-dev` | Vite dev server on :5173 |
| `frontend-build` | Production build to `frontend/dist/` |
| `build-dashboard` | Rebuild the mem0 dashboard image (uses `~/.npmrc` as a build secret — only needed if you run the optional dashboard) |
| `health` | Check API, Postgres, Qdrant, and frontend status |
| `logs` | Tail mem0 API container logs |
| `mcp-install` | Register the `mem0-local` MCP server (`claude mcp add`) |
| `mcp-print-config` | Print a Claude Code MCP JSON snippet |
| `mcp-test` | MCP protocol smoke tests (live backend) |
| `test` | Playwright frontend tests (mocked) |

## Ports

| Service | Port |
|---|---|
| mem0 REST API | 8888 |
| Postgres | 8432 |
| Qdrant | 6333 |
| Frontend (dev) | 5173 |
| Dashboard (optional) | 3000 |
