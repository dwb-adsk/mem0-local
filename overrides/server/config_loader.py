"""Load config.toml into os.environ before any other module reads the environment.

This module MUST be imported first in main.py (before `from auth import ...`,
`from db import ...`, etc.), because those modules read os.environ at import time.

config.toml is the single source of truth for the whole stack. By translating it
into the environment variables the stock backend already expects, db.py / auth.py /
telemetry.py stay completely unmodified. Real environment variables, if already set,
take precedence (this lets `make mcp-test` and ad-hoc runs override values).
"""

import os
import tomllib
from pathlib import Path

# Mounted into the container at /app/config.toml (via the `.:/app` compose mount).
# Falls back to a repo-relative path for host-side runs.
_CANDIDATES = [Path("/app/config.toml"), Path(__file__).resolve().parent / "config.toml"]


def _bool_str(value: object) -> str:
    return "true" if bool(value) else "false"


def _load() -> None:
    config_path = next((p for p in _CANDIDATES if p.exists()), None)
    if config_path is None:
        return  # nothing to load; rely on existing env / defaults

    with config_path.open("rb") as fh:
        cfg = tomllib.load(fh)

    api = cfg.get("api", {})
    embedder = cfg.get("embedder", {})
    qdrant = cfg.get("qdrant", {})
    postgres = cfg.get("postgres", {})
    server = cfg.get("server", {})

    mapping: dict[str, object] = {
        # Postgres app DB (db.py)
        "POSTGRES_HOST": postgres.get("host"),
        "POSTGRES_PORT": postgres.get("port"),
        "POSTGRES_USER": postgres.get("user"),
        "POSTGRES_PASSWORD": postgres.get("password"),
        "APP_DB_NAME": postgres.get("app_db"),
        # Qdrant vector store (main.py)
        "QDRANT_HOST": qdrant.get("host"),
        "QDRANT_PORT": qdrant.get("port"),
        "QDRANT_COLLECTION_NAME": qdrant.get("collection"),
        # Embedder (main.py)
        "MEM0_DEFAULT_EMBEDDER_MODEL": embedder.get("model"),
        "EMBEDDING_DIMS": embedder.get("dims"),
        # Server (auth.py / telemetry.py / main.py)
        "JWT_SECRET": server.get("jwt_secret"),
        "DASHBOARD_URL": server.get("dashboard_url") or api.get("url"),
        "AUTH_DISABLED": _bool_str(server.get("auth_disabled", False)),
        "MEM0_TELEMETRY": _bool_str(server.get("telemetry", False)),
        "REQUEST_LOG_RETENTION_DAYS": server.get("request_log_retention_days"),
    }

    for key, value in mapping.items():
        if value is None:
            continue
        os.environ.setdefault(key, str(value))  # real env wins


_load()
