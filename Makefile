.PHONY: help setup up down frontend-dev frontend-build build-dashboard health logs mcp-install mcp-print-config mcp-test test

help:
	@echo ""
	@echo "mem0-local — local memory stack"
	@echo ""
	@echo "  setup            Pull mem0 src, apply overrides + config.toml, npm install"
	@echo "  up               Start backend containers (postgres + qdrant + mem0 API)"
	@echo "  down             Stop backend containers"
	@echo "  frontend-dev     Start Vite dev server  →  http://localhost:5173"
	@echo "  frontend-build   Production build to frontend/dist/"
	@echo "  build-dashboard  Rebuild mem0-dashboard podman image"
	@echo "  health           Check API, postgres, qdrant, frontend status"
	@echo "  logs             Tail mem0 API container logs"
	@echo "  mcp-install      Register mem0-local MCP server (claude mcp add)"
	@echo "  mcp-test         MCP server protocol smoke tests"
	@echo "  mcp-print-config Print MCP config JSON snippet"
	@echo "  test             Run Playwright frontend tests (needs frontend-dev running)"
	@echo ""

# config.toml is the single source of truth. Make reads the few values it needs
# via the toml-get.py helper (Make can't parse TOML natively). No .env exists.
MEM0_API_URL  := $(shell python3 scripts/toml-get.py api url 2>/dev/null || echo http://localhost:8888)
MEM0_PROFILE  := $(shell python3 scripts/toml-get.py profile default 2>/dev/null || echo default)
MEM0_MODEL    := $(shell python3 scripts/toml-get.py profile model_tag 2>/dev/null || echo sonnet)
MEM0_REPO     ?= https://github.com/mem0ai/mem0.git
VENDOR_DIR    := $(abspath vendor/mem0)
# Use vendored copy if present, fall back to sibling repo
BACKEND_DIR   := $(if $(wildcard $(VENDOR_DIR)/server),$(VENDOR_DIR)/server,$(abspath ../mem0/server))
FRONTEND_DIR  := $(abspath frontend)
MCP_DIR       := $(abspath mcp)

# ── One-time setup ────────────────────────────────────────────────────────────
# Fully local: no Ollama, no API keys. The embedder runs in-process (HuggingFace
# sentence-transformers, baked into the mem0 image). All config lives in config.toml.
setup:
	@echo "==> Pulling mem0 source into vendor/mem0..."
	@if [ -d vendor/mem0/.git ]; then \
	    git -C vendor/mem0 pull --ff-only; \
	else \
	    git clone --depth=1 $(MEM0_REPO) vendor/mem0; \
	fi
	@echo "==> Applying local overrides to vendor/mem0/server..."
	@cp -r overrides/server/. vendor/mem0/server/
	@echo "==> Copying config.toml into the backend (mounted at /app/config.toml)..."
	@cp config.toml vendor/mem0/server/config.toml
	@rm -f vendor/mem0/server/.env   # config.toml is the sole config source now
	@echo "==> Installing frontend dependencies..."
	cd $(FRONTEND_DIR) && npm install
	@echo "==> Installing MCP dependencies..."
	cd $(MCP_DIR) && npm install
	@echo ""
	@echo "Setup complete. Backend: $(BACKEND_DIR)"
	@echo "Run 'make up' then 'make frontend-dev' in a second terminal."

# ── Backend containers (postgres + mem0 API, no dashboard) ───────────────────
up:
	@echo "==> Starting mem0 + postgres + qdrant containers..."
	@# postgres/qdrant images can't read TOML — inject the 2 bootstrap creds from config.toml
	export POSTGRES_USER=$$(python3 scripts/toml-get.py postgres user) \
	       POSTGRES_PASSWORD=$$(python3 scripts/toml-get.py postgres password); \
	cd $(BACKEND_DIR) && podman-compose up -d mem0 postgres qdrant
	@echo "==> Waiting for API..."
	@until curl -fsS "$(MEM0_API_URL)/docs" >/dev/null 2>&1; do printf '.'; sleep 2; done; echo " ready."
	@echo ""
	@echo "Backend is up."
	@echo "  API:      $(MEM0_API_URL)"
	@echo "  Postgres: localhost:8432"
	@echo "  Qdrant:   localhost:6333"
	@echo ""
	@echo "Run 'make frontend-dev' in a second terminal to start the UI."

down:
	@echo "==> Stopping containers..."
	cd $(BACKEND_DIR) && podman-compose down

# ── Frontend ──────────────────────────────────────────────────────────────────
frontend-dev:
	cd $(FRONTEND_DIR) && npm run dev

frontend-build:
	cd $(FRONTEND_DIR) && npm run build

# ── Dashboard image (podman build with Autodesk npm secret) ───────────────────
build-dashboard:
	@echo "==> Rebuilding mem0-dashboard podman image..."
	cd $(BACKEND_DIR) && podman build \
	    --network=host \
	    --secret id=npmrc,src=$$HOME/.npmrc \
	    -t mem0-dev_mem0-dashboard \
	    ./dashboard

# ── Observability ─────────────────────────────────────────────────────────────
health:
	@echo "API ($(MEM0_API_URL)):"
	@curl -s -o /dev/null -w "  HTTP %{http_code}\n" "$(MEM0_API_URL)/docs" || echo "  UNREACHABLE"
	@echo "Postgres (8432):"
	@ss -tlnp 2>/dev/null | grep -q ':8432 ' && echo "  listening" || echo "  not running"
	@echo "Qdrant (6333):"
	@curl -s -o /dev/null -w "  HTTP %{http_code}\n" "http://localhost:6333/healthz" || echo "  UNREACHABLE"
	@echo "Frontend (5173):"
	@ss -tlnp 2>/dev/null | grep -q ':5173 ' && echo "  listening" || echo "  not started"

logs:
	cd $(BACKEND_DIR) && podman-compose logs -f mem0

# ── Tests ─────────────────────────────────────────────────────────────────────
test:
	cd $(FRONTEND_DIR) && npm test

# ── MCP server registration ───────────────────────────────────────────────────
CLAUDE_SETTINGS := $(HOME)/.claude/settings.json

NODE_BIN := $(shell which node)

mcp-install:
	@claude mcp remove mem0-local --scope user 2>/dev/null || true
	@# No --env flags: the server reads config.toml (resolved relative to server.js).
	@claude mcp add mem0-local --scope user --transport stdio \
	    -- $(NODE_BIN) $(MCP_DIR)/server.js
	@echo "Run /mcp in Claude Code to connect."

# ── MCP server test ───────────────────────────────────────────────────────────
mcp-test:
	@echo "==> node binary: $(NODE_BIN)"
	@echo "==> server:      $(MCP_DIR)/server.js"
	@echo ""
	@printf '{"jsonrpc":"2.0","id":1,"method":"initialize","params":{"protocolVersion":"2025-03-26","capabilities":{},"clientInfo":{"name":"test","version":"1"}}}\n{"jsonrpc":"2.0","method":"notifications/initialized","params":{}}\n{"jsonrpc":"2.0","id":2,"method":"tools/list","params":{}}\n{"jsonrpc":"2.0","id":3,"method":"tools/call","params":{"name":"remember","arguments":{"content":"mcp-test memory","model":"sonnet"}}}\n{"jsonrpc":"2.0","id":4,"method":"tools/call","params":{"name":"recall","arguments":{"query":"mcp-test"}}}\n{"jsonrpc":"2.0","id":5,"method":"tools/call","params":{"name":"list-profiles","arguments":{}}}\n{"jsonrpc":"2.0","id":6,"method":"tools/call","params":{"name":"new-profile","arguments":{"name":"work"}}}\n' \
	  | MEM0_BASE_URL=$(MEM0_API_URL) MEM0_PROFILE=$(MEM0_PROFILE) MEM0_MODEL=sonnet $(NODE_BIN) $(MCP_DIR)/server.js 2>&1 \
	  | python3 -c "\
import sys, json; \
lines = [l for l in sys.stdin.read().splitlines() if l.strip()]; \
msgs = {m['id']: m for l in lines for m in [json.loads(l)] if 'id' in m}; \
ok = True; \
tests = [(1, 'initialize',          lambda r: 'protocolVersion' in r.get('result',{})), \
         (2, 'tools/list (5 tools)', lambda r: len(r.get('result',{}).get('tools',[])) == 5), \
         (3, 'tools/call remember',  lambda r: 'content' in r.get('result',{})), \
         (4, 'tools/call recall',    lambda r: 'content' in r.get('result',{})), \
         (5, 'tools/call list-profiles', lambda r: 'content' in r.get('result',{})), \
         (6, 'tools/call new-profile',   lambda r: 'content' in r.get('result',{}))]; \
[print(('PASS' if (mid in msgs and t(msgs[mid])) else (ok:=False) or 'FAIL') + '  ' + name, '—', msgs.get(mid,{}).get('result', msgs.get(mid,{}).get('error','MISSING'))) for mid, name, t in tests]; \
sys.exit(0 if ok else 1) \
"
	@echo ""
	@echo "==> Claude Code config:"
	@python3 -c "\
import json; \
cfg=json.load(open('$(CLAUDE_SETTINGS)')); \
s=cfg.get('mcpServers',{}).get('mem0-local',{}); \
print('  command:', s.get('command','MISSING')); \
print('  args:   ', s.get('args',[])); \
print('  cwd:    ', s.get('cwd','(none)')); \
"

# ── MCP server config snippet ─────────────────────────────────────────────────
mcp-print-config:
	@echo ""
	@echo "Add this to the 'mcpServers' block in ~/.claude/settings.json:"
	@echo ""
	@printf '    "mem0-local": {\n'
	@printf '      "type": "stdio",\n'
	@printf '      "command": "%s",\n' "$(NODE_BIN)"
	@printf '      "args": ["%s/server.js"],\n' "$(MCP_DIR)"
	@printf '      "env": {\n'
	@printf '        "MEM0_BASE_URL": "%s",\n' "$(MEM0_API_URL)"
	@printf '        "MEM0_PROFILE": "%s",\n' "$(MEM0_PROFILE)"
	@printf '        "MEM0_MODEL": "%s"\n' "$(MEM0_MODEL)"
	@printf '      }\n'
	@printf '    }\n'
	@echo ""
