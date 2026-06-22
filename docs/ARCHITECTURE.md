# mem0-local — Architecture & Implementation

This document explains *how* the stack is built and *why*. It assumes you've skimmed the
[README](../README.md). The short version: `mem0-local` runs the mem0 memory engine with
**no LLM and no external services**, so it's deterministic, offline, free, and key-free. Every
design choice flows from that goal.

## Contents

1. [Topology](#1-topology)
2. [The central design decision: `infer = false`](#2-the-central-design-decision-infer--false)
3. [Which models the stack uses](#3-which-models-the-stack-uses)
4. [Config flow: one TOML, four runtimes](#4-config-flow-one-toml-four-runtimes)
5. [Components in detail](#5-components-in-detail)
6. [Data model & request flows](#6-data-model--request-flows)
7. [REST endpoint reference](#7-rest-endpoint-reference)
8. [Design rationale summary](#8-design-rationale-summary)

---

## 1. Topology

```
                         config.toml  (single source of truth)
                              │  read by all four runtimes
        ┌─────────────────────┼───────────────────────┬──────────────┐
        ▼                     ▼                        ▼              ▼
     Make               mcp/server.js          frontend (Vite)    backend
 (toml-get.py)          (smol-toml)             (smol-toml)     (config_loader.py)

  Claude Code ──(stdio JSON-RPC)──▶ mcp/server.js ──┐
                                                    │  HTTP
  Browser ──▶ frontend :5173 ──/api proxy──────────┤
                                                    ▼
                                          mem0 REST API :8888
                                          (overrides/server/main.py)
                                                    │
                              ┌─────────────────────┼─────────────────────┐
                              ▼                      ▼                     ▼
                       Qdrant :6333          Postgres :8432         SQLite history
                    (vectors + payload)    (auth / app data)     (/app/history/…)
```

The backend is mem0's own FastAPI server (`mem0ai`, vendored at `vendor/mem0`) with
`overrides/server/` copied over it. mem0's core `Memory` class does the embedding, storage, and
search; the overrides only change *configuration* and add a small entities/profiles router —
the core library is unmodified.

---

## 2. The central design decision: `infer = false`

mem0's `Memory.add()` has two completely different code paths, selected by the `infer` flag
(`vendor/mem0/mem0/memory/main.py`):

- **`infer = True` (mem0's default).** mem0 embeds the input, retrieves nearby existing
  memories, and **calls an LLM** to decide which facts to add, update, or delete. The LLM
  distills messages into concise "memories." This requires a real LLM (OpenAI, Anthropic,
  Ollama, …) with a key or endpoint.

- **`infer = false` (this stack).** Each message is stored **verbatim** — embedded directly and
  written as-is. **No LLM is called.** Storage is deterministic, offline, instant, and free.

This stack pins `infer = false` everywhere:

- `config.toml` → `[memory] infer = false`
- The MCP server reads it (`mcp/server.js`: `const INFER = CFG.memory?.infer ?? false`) and
  passes `infer` on every `POST /memories`.
- The frontend hard-codes it (`frontend/src/api/mem0.ts`: `infer: false, // store verbatim —
  backend has no LLM`).

**The trade-off:** you store raw text rather than LLM-distilled facts, and there is no automatic
dedup/merge/update of overlapping memories. Retrieval quality comes entirely from embedding
similarity (plus mem0's keyword/entity boosting), not from an LLM curating the store. For a
local, private, zero-dependency memory cache, that's the right trade.

---

## 3. Which models the stack uses

"Models" means three different things here. Only one of them actually runs.

### a. The embedding model — does the real work

A local HuggingFace sentence-transformers model, configured in
`overrides/server/main.py` (`DEFAULT_CONFIG`):

```python
"embedder": {
    "provider": "huggingface",
    "config": {"model": EMBEDDER_MODEL, "embedding_dims": EMBEDDING_DIMS},
}
```

- Default model: **`multi-qa-MiniLM-L6-cos-v1`**, **384 dimensions**
  (`config.toml [embedder]`).
- Runs **in-process** inside the mem0 container — no Ollama, no API.
- **Pre-cached at image build** so the runtime is offline:
  `overrides/server/dev.Dockerfile` runs
  `SentenceTransformer('multi-qa-MiniLM-L6-cos-v1')` during build, and the compose file sets
  `HF_HUB_OFFLINE=1` / `TRANSFORMERS_OFFLINE=1`.
- `[embedder].dims` feeds **both** the embedder and the Qdrant collection
  (`embedding_model_dims`). If you change the model, change `dims` to match or vector inserts
  will fail.

### b. The inert LLM — constructed but never called

mem0's `Memory.__init__` always builds an LLM client (`LlmFactory.create(...)`), even when you
never infer. To satisfy construction without a key or network call, the stack supplies a
deliberately inert OpenAI config (`overrides/server/main.py`):

```python
# The LLM is NEVER called — all adds use infer=false (verbatim storage).
# mem0 always constructs an LLM at init, so we provide an inert OpenAI client:
# it builds without any network call or key validation and is never invoked.
"llm": {
    "provider": "openai",
    "config": {"api_key": "unused-no-llm-calls-are-made", "model": "gpt-4o-mini"},
},
```

The OpenAI client constructs lazily (no key validation at init) and, because `infer = false`,
is never invoked. Think of it as a required-but-dead dependency.

### c. The Claude model *tags* — labels, not inference

Every memory is tagged with `metadata.model ∈ {fable, opus, sonnet, haiku}`. This is **pure
metadata** describing which Claude model created the memory — mem0 stores it in the Qdrant
payload and never acts on it.

- The MCP `remember` tool and the frontend Add form set the tag.
- `model: "all"` fans out — one stored copy per model (fable/opus/sonnet/haiku).
- Default tag: `config.toml [profile].model_tag` (or `MEM0_MODEL` when set).
- The UI renders colour-coded badges (`frontend/src/components/MemoryTable.tsx`,
  `SearchPane.tsx`): fable=yellow, opus=purple, sonnet=blue, haiku=teal.

---

## 4. Config flow: one TOML, four runtimes

`config.toml` is the single source of truth. Each runtime reads it differently because each
lives at a different boundary.

| Runtime | How it reads `config.toml` | What it consumes |
|---|---|---|
| **Make** | `scripts/toml-get.py <section> <key>` (Make can't parse TOML) | Injects `POSTGRES_USER` / `POSTGRES_PASSWORD` into the env for `make up` (the official Postgres image needs them as env vars) |
| **Backend** | `overrides/server/config_loader.py` (`tomllib`), imported **first** in `main.py` | Maps TOML → env vars the stock server already expects |
| **MCP server** | `mcp/server.js` (`smol-toml`) | API base URL, default profile, default model tag, `infer` |
| **Frontend** | `frontend/vite.config.ts` (`smol-toml`) | Dev proxy target (`[api].url`), `VITE_DEFAULT_PROFILE` (`[profile].default`) |

### How the backend maps TOML → environment

`config_loader.py` must be imported before `db.py` / `auth.py` / `telemetry.py`, because those
modules read `os.environ` at import time. It loads `/app/config.toml` (the compose mount) or a
repo-relative `config.toml`, then sets env vars with `setdefault` — so **a real environment
variable always wins** (this is how `make mcp-test` overrides values).

| `config.toml` | → environment variable | Used by |
|---|---|---|
| `[postgres].host/port/user/password/app_db` | `POSTGRES_HOST` / `POSTGRES_PORT` / `POSTGRES_USER` / `POSTGRES_PASSWORD` / `APP_DB_NAME` | `db.py` |
| `[qdrant].host/port/collection` | `QDRANT_HOST` / `QDRANT_PORT` / `QDRANT_COLLECTION_NAME` | `main.py` |
| `[embedder].model/dims` | `MEM0_DEFAULT_EMBEDDER_MODEL` / `EMBEDDING_DIMS` | `main.py` |
| `[server].jwt_secret` | `JWT_SECRET` | `auth.py` |
| `[server].dashboard_url` ‖ `[api].url` | `DASHBOARD_URL` | `main.py` (CORS) |
| `[server].auth_disabled` | `AUTH_DISABLED` | `auth.py` |
| `[server].telemetry` | `MEM0_TELEMETRY` | `telemetry.py` |
| `[server].request_log_retention_days` | `REQUEST_LOG_RETENTION_DAYS` | request logging |

`main.py` then reads `QDRANT_*`, `EMBEDDING_DIMS`, and `MEM0_DEFAULT_EMBEDDER_MODEL` into
`DEFAULT_CONFIG`. `overrides/server/alembic/env.py` imports `config_loader` first so migrations
see the same Postgres settings.

> Note: `[profile].model_tag` and `[memory].infer` are **not** consumed by the backend — they're
> client-side concerns (MCP server / frontend). The backend honours whatever `infer` value the
> client sends per request.

---

## 5. Components in detail

### MCP server — `mcp/server.js`

A dependency-light, hand-rolled **stdio JSON-RPC** server (only `smol-toml` is imported). It
implements `initialize`, `tools/list`, and `tools/call`, exposing five tools. Key behaviours:

- **Profile == mem0 `user_id`.** The active profile is process-session state (`ACTIVE_PROFILE`),
  initialised from `MEM0_PROFILE` / `config.toml [profile].default`. `new-profile` mutates it
  for the rest of the session; profiles are created implicitly on first `remember`.
- **`remember` fan-out.** `model: "all"` expands to `["fable","opus","sonnet","haiku"]` and
  issues one `POST /memories` per model (all with `infer: false`).

| Tool | REST call |
|---|---|
| `remember` | `POST /memories` `{messages:[{role:"user",content}], user_id, metadata:{model}, infer}` |
| `recall` | `POST /search` `{query, user_id}` |
| `list-profiles` | `GET /entities` (filtered to `type === "user"`) |
| `new-profile` | none — local session state change |
| `delete-profile` | `DELETE /entities/user/{name}` |

### Frontend — `frontend/src/`

React 19 + Vite 6 + Tailwind 4, dark theme. Four tabs (Memories / Search / Add / Config) over a
single active profile chosen by the **EntitySelector** dropdown.

- **API client** (`api/mem0.ts`): all calls go to `/api/*`, which Vite proxies to the backend.
  `addMemory` hard-codes `infer: false`. Types live in `types/mem0.ts`.
- **Hooks**: `useMemories` (list + optimistic edit/delete), `useSearch` (400 ms debounce +
  request cancellation), `useEntities` (profile list), `useConfig` (`GET/POST /configure`).
- **Components**: `AddMemoryForm` (model selector incl. `all`), `MemoryTable` (inline
  edit/delete, model badges), `SearchPane` (live search, scores + badges), `ConfigPanel` (raw
  JSON config editor), `EntitySelector` (active profile).

### Backend overrides — `overrides/server/`

Copied over `vendor/mem0/server/` by `make setup`:

- `config_loader.py` — TOML → env (see §4).
- `main.py` — builds `DEFAULT_CONFIG` (Qdrant + HuggingFace embedder + inert LLM + SQLite
  history) and exposes the REST API.
- `routers/entities.py` — adds `GET /entities` (scans up to 10 000 Qdrant payloads, buckets by
  `user_id`/`agent_id`/`run_id`, returns id/type/`total_memories`/timestamps) and
  `DELETE /entities/{type}/{id}` (calls `Memory.delete_all`). This is what powers "profiles."
- `docker-compose.yaml` — services `mem0` (built from `dev.Dockerfile`, `8888:8000`,
  `config.toml` mounted via `.:/app`), `postgres` (`pgvector/pgvector:pg17`, `8432:5432`,
  healthcheck), `qdrant` (`6333:6333`), and an optional `mem0-dashboard` (`3000`). The `mem0`
  command runs Alembic migrations then `uvicorn`.
- `dev.Dockerfile` — installs requirements, **pre-caches the embedder model**, installs vendored
  mem0 editable (`pip install -e .[graph]`), copies the server code.
- `alembic/env.py` — imports `config_loader` first so migrations get DB settings from TOML.

---

## 6. Data model & request flows

### Where data lives

- **Qdrant** (`:6333`) — the memory text's embedding **plus** the payload: `user_id`,
  `metadata.model`, `hash`, `created_at` / `updated_at`, lemmatized text, role. This is what
  search and the entities scan read.
- **Postgres** (`:8432`, `pgvector/pgvector:pg17`) — backs mem0's app/auth tables (users, API
  keys, request logs). Despite the `pgvector` image, **vector search is Qdrant's job**, not
  Postgres's.
- **SQLite** (`/app/history/history.db`) — mem0's change history for memories.

### Trace: `remember`

```
remember(content, model)            mcp/server.js
  → POST /memories                  overrides/server/main.py
      {messages:[{role:"user",content}], user_id=<profile>, metadata:{model}, infer:false}
  → Memory.add(infer=False)         vendor mem0: verbatim path — no LLM
  → embedder.encode(content)        HuggingFace, 384-dim
  → Qdrant upsert (vector + payload)
```

### Trace: `recall`

```
recall(query)                       mcp/server.js
  → POST /search {query, user_id}   overrides/server/main.py
  → Memory.search(...)              vendor mem0
      embed query → Qdrant semantic search (+ keyword/BM25 + entity boosting)
      filter by user_id, rank, threshold
  → results: [{id, memory, score, metadata, …}]
```

The MCP server formats results as a numbered list; the frontend renders them with model badges
and similarity scores.

### Profiles

`list-profiles` / `new-profile` / `delete-profile` (MCP) and the UI's EntitySelector all map to
mem0 *entities* of `type: "user"`. There is no separate "profile" table — a profile is just a
distinct `user_id` value appearing in stored memories, surfaced by `GET /entities`.

---

## 7. REST endpoint reference

Routes from `overrides/server/main.py` and `overrides/server/routers/entities.py`:

| Method & path | Purpose | Notable request/response |
|---|---|---|
| `POST /memories` | Create memories | `{messages, user_id?, agent_id?, run_id?, metadata?, infer?}`; at least one id required |
| `GET /memories?user_id=` | List memories | filtered by `user_id`/`agent_id`/`run_id`; `{results: [...]}` |
| `GET /memories/{id}` | Get one memory | — |
| `PUT /memories/{id}` | Update memory | `{text, metadata?}` |
| `DELETE /memories/{id}` | Delete memory | `{message}` |
| `GET /memories/{id}/history` | Change history | — |
| `DELETE /memories` | Delete all (admin) | requires a `user_id`/`agent_id`/`run_id` filter |
| `POST /search` | Semantic search | `{query, user_id?/filters?, top_k?, threshold?, explain?}` |
| `GET /entities` | List profiles/entities | `[{id, type, total_memories, created_at, updated_at}]` |
| `DELETE /entities/{type}/{id}` | Delete an entity's memories | `{message:"Entity deleted"}` |
| `GET/POST /configure` | Read/update mem0 config | powers the Config tab |
| `POST /reset` | Reset all memories (admin) | — |

A `Memory` record (`frontend/src/types/mem0.ts`) is `{id, memory, user_id, agent_id, run_id,
hash, metadata, created_at, updated_at}`; a search result adds an optional `score`.

---

## 8. Design rationale summary

| Choice | Why |
|---|---|
| `infer = false` | Offline, deterministic, instant, free — no LLM dependency. |
| HuggingFace embedder (in-process, pre-cached) | No API keys, reproducible, runs offline. |
| Qdrant for vectors | Fast semantic search with keyword/BM25 support, runs locally. |
| Inert OpenAI LLM config | mem0 requires an LLM at construction; an inert one satisfies init without keys or calls. |
| Postgres (pgvector image) for app data | mem0's auth/app schema; *not* used for vector search here. |
| SQLite for history | Lightweight, single-file change audit. |
| `metadata.model` tags | Track which Claude model produced each memory; pure metadata. |
| Profiles (= `user_id`) | Namespace isolation without extra schema. |
| `config.toml` as single source of truth | One file configures Make, backend, MCP, and frontend — no `.env` drift. |
