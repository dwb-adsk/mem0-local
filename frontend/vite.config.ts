/// <reference types="node" />
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { parse as parseToml } from 'smol-toml'

// config.toml at the repo root is the single source of truth.
function loadConfig(): Record<string, any> {
  try {
    const here = dirname(fileURLToPath(import.meta.url))
    return parseToml(readFileSync(join(here, '..', 'config.toml'), 'utf8')) as Record<string, any>
  } catch {
    return {}
  }
}

export default defineConfig(() => {
  const cfg = loadConfig()
  const apiUrl: string = cfg.api?.url ?? 'http://localhost:8888'
  const defaultProfile: string = cfg.profile?.default ?? 'default'

  return {
    plugins: [react(), tailwindcss()],
    define: {
      'import.meta.env.VITE_DEFAULT_PROFILE': JSON.stringify(defaultProfile),
    },
    server: {
      port: 5173,
      proxy: {
        '/api': {
          target: apiUrl,
          rewrite: (path) => path.replace(/^\/api/, ''),
          changeOrigin: true,
        },
      },
    },
  }
})
