#!/usr/bin/env node

import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { parse as parseToml } from "smol-toml";

// config.toml at the repo root is the single source of truth. Env vars, if set,
// override it (used by `make mcp-test`).
function loadConfig() {
  try {
    const here = dirname(fileURLToPath(import.meta.url));
    const raw = readFileSync(join(here, "..", "config.toml"), "utf8");
    return parseToml(raw);
  } catch {
    return {};
  }
}

const CFG = loadConfig();

const BASE_URL = process.env.MEM0_BASE_URL || CFG.api?.url || "http://localhost:8888";
const MODEL    = process.env.MEM0_MODEL    || CFG.profile?.model_tag || "sonnet";
const INFER    = CFG.memory?.infer ?? false;

// Session-level active profile — persists for the life of this process
let ACTIVE_PROFILE =
  process.env.MEM0_PROFILE || CFG.profile?.default || "default";

async function apiCall(method, path, body) {
  const res = await fetch(`${BASE_URL}${path}`, {
    method,
    headers: { "Content-Type": "application/json" },
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  });
  if (!res.ok) throw new Error(`mem0 ${res.status}: ${await res.text()}`);
  return res.json();
}

const apiPost = (path, body) => apiCall("POST", path, body);
const apiGet  = (path)       => apiCall("GET", path);
const apiDel  = (path)       => apiCall("DELETE", path);

function send(obj) {
  process.stdout.write(JSON.stringify(obj) + "\n");
}

function ok(id, result) {
  send({ jsonrpc: "2.0", id, result });
}

function err(id, code, message) {
  send({ jsonrpc: "2.0", id, error: { code, message } });
}

const TOOLS = [
  {
    name: "remember",
    description: "Store a new memory in mem0 under the active profile.",
    inputSchema: {
      type: "object",
      properties: {
        content: { type: "string", description: "The text to remember." },
        model: { type: "string", description: "Claude model name (fable/opus/sonnet/haiku/all). Use 'all' to store for every model. Defaults to MEM0_MODEL env var." },
      },
      required: ["content"],
    },
  },
  {
    name: "recall",
    description: "Search memories in mem0 for the active profile.",
    inputSchema: {
      type: "object",
      properties: { query: { type: "string", description: "What to search for." } },
      required: ["query"],
    },
  },
  {
    name: "list-profiles",
    description: "List all available memory profiles.",
    inputSchema: { type: "object", properties: {} },
  },
  {
    name: "new-profile",
    description: "Switch to a named profile for this session. Creates it implicitly on first remember call.",
    inputSchema: {
      type: "object",
      properties: {
        name: { type: "string", description: "Profile name to activate." },
      },
      required: ["name"],
    },
  },
  {
    name: "delete-profile",
    description: "Delete all memories for a profile.",
    inputSchema: {
      type: "object",
      properties: {
        name: { type: "string", description: "Profile name to delete." },
      },
      required: ["name"],
    },
  },
];

async function handleCall(id, name, args) {
  try {
    if (name === "remember") {
      const model = args.model || MODEL;
      const targets = model === "all" ? ["fable", "opus", "sonnet", "haiku"] : [model];
      const results = await Promise.all(
        targets.map((m) =>
          apiPost("/memories", {
            messages: [{ role: "user", content: args.content }],
            user_id: ACTIVE_PROFILE,
            metadata: { model: m },
            infer: INFER,
          })
        )
      );
      const stored = results.flatMap((r) => r.results ?? []).length;
      ok(id, { content: [{ type: "text", text: `Stored ${stored} memory entries for profile "${ACTIVE_PROFILE}" (models: ${targets.join(", ")})` }] });

    } else if (name === "recall") {
      const result = await apiPost("/search", { query: args.query, user_id: ACTIVE_PROFILE });
      const memories = result.results ?? [];
      const text = memories.length
        ? memories.map((m, i) => `${i + 1}. ${m.memory}`).join("\n")
        : `No memories found for profile "${ACTIVE_PROFILE}".`;
      ok(id, { content: [{ type: "text", text }] });

    } else if (name === "list-profiles") {
      const entities = await apiGet("/entities");
      const profiles = (Array.isArray(entities) ? entities : entities.results ?? [])
        .filter((e) => e.type === "user");
      const text = profiles.length
        ? `Profiles (active: "${ACTIVE_PROFILE}"):\n` + profiles.map((p) => `  • ${p.id} (${p.total_memories ?? 0} memories)`).join("\n")
        : `No profiles found. Active: "${ACTIVE_PROFILE}"`;
      ok(id, { content: [{ type: "text", text }] });

    } else if (name === "new-profile") {
      const prev = ACTIVE_PROFILE;
      ACTIVE_PROFILE = args.name;
      ok(id, { content: [{ type: "text", text: `Switched profile: "${prev}" → "${ACTIVE_PROFILE}". Memories from now will go to this profile.` }] });

    } else if (name === "delete-profile") {
      await apiDel(`/entities/user/${encodeURIComponent(args.name)}`);
      const note = ACTIVE_PROFILE === args.name ? ` Active profile reset to "default".` : "";
      if (ACTIVE_PROFILE === args.name) ACTIVE_PROFILE = "default";
      ok(id, { content: [{ type: "text", text: `Deleted profile "${args.name}" and all its memories.${note}` }] });

    } else {
      err(id, -32601, `Unknown tool: ${name}`);
    }
  } catch (e) {
    err(id, -32000, e.message);
  }
}

let buffer = "";
const pending = new Set();

process.stdin.setEncoding("utf8");
process.stdin.on("data", (chunk) => {
  buffer += chunk;
  const lines = buffer.split("\n");
  buffer = lines.pop();
  for (const line of lines) {
    if (!line.trim()) continue;
    let msg;
    try { msg = JSON.parse(line); } catch { continue; }
    const { id, method, params } = msg;
    if (method === "initialize") {
      ok(id, {
        protocolVersion: params.protocolVersion,
        capabilities: { tools: {} },
        serverInfo: { name: "mem0-local", version: "0.2.0" },
      });
    } else if (method === "tools/list") {
      ok(id, { tools: TOOLS });
    } else if (method === "tools/call") {
      const p = handleCall(id, params.name, params.arguments ?? {});
      pending.add(p);
      p.finally(() => pending.delete(p));
    } else if (id != null) {
      err(id, -32601, `Method not found: ${method}`);
    }
  }
});

process.stdin.on("end", () => {
  Promise.allSettled(pending).then(() => process.exit(0));
});
