# mem0-local

Local mem0 memory stack: focused frontend SPA + MCP server for Claude Code.

Connects to `../mem0/server` backend (FastAPI + pgvector via podman-compose).

## Prerequisites

- Podman 4.9.3 + podman-compose 1.0.6
- Node.js v22
- Ollama running (`systemctl status ollama`)
- `~/.npmrc` configured for Autodesk npm proxy

## Quick start

```bash
# One-time: install npm deps (frontend + mcp)
make setup

# Terminal 1: start backend containers
make up

# Terminal 2: start frontend dev server
make frontend-dev
```

Open http://localhost:5173

## Features

### Model tagging

The Add form includes a model selector (Fable / Opus / Sonnet / Haiku). Each
saved memory is tagged with `metadata.model`. The Memories and Search tabs
display colour-coded badges so you can see at a glance which model produced
each entry.

### MCP server

The `mcp/` directory contains a Claude Code MCP server that exposes two tools:

- `remember` — stores a memory in the local mem0 API, tagged with the active
  model
- `recall` — searches memories and returns the closest matches

`MEM0_MODEL` (set in `.env`, default `sonnet`) controls which model tag the
`remember` tool applies. You can override it per-call by passing the `model`
argument directly.

#### Register with Claude Code

```bash
make mcp-install   # runs: claude mcp add mem0-local --scope user ...
```

This calls `claude mcp add` with the full node binary path and the env vars
from your `.env`. After running it, type `/mcp` in Claude Code to connect.

To inspect the generated config without installing:

```bash
make mcp-print-config
```

## Testing

```bash
make test       # 5 Playwright frontend tests (mocked, fast)
make mcp-test   # 4 MCP protocol smoke tests against the live backend
```

`make test` requires the Vite dev server to be running (`make frontend-dev`).
`make mcp-test` requires the backend to be up (`make up`).

## Makefile targets

| Target | Description |
|---|---|
| `setup` | Install npm deps (frontend + mcp) |
| `up` | Start mem0 + postgres containers |
| `down` | Stop containers |
| `frontend-dev` | Vite dev server on :5173 |
| `frontend-build` | Production build to frontend/dist/ |
| `build-dashboard` | Rebuild dashboard podman image (uses npmrc secret) |
| `health` | Check API, postgres, Ollama, frontend status |
| `logs` | Tail mem0 container logs |
| `mcp-install` | Register mem0-local MCP server (`claude mcp add`) |
| `mcp-print-config` | Print Claude Code MCP JSON snippet |
| `mcp-test` | MCP protocol smoke tests (4 tests, live backend) |
| `test` | Playwright frontend tests (5 tests, mocked) |

## Environment variables

Copy `.env.example` to `.env` and adjust as needed.

| Variable | Default | Description |
|---|---|---|
| `MEM0_API_URL` | `http://localhost:8888` | mem0 backend URL |
| `MEM0_USER_ID` | `david` | User ID for memory isolation |
| `MEM0_MODEL` | `sonnet` | Default model tag for MCP `remember` calls |
