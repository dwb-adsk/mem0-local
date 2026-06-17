export interface Memory {
  id: string
  memory: string
  user_id: string | null
  agent_id: string | null
  run_id: string | null
  hash: string | null
  metadata: Record<string, unknown>
  created_at: string | null
  updated_at: string | null
}

export interface MemoryListResponse {
  results: Memory[]
}

export interface SearchResult extends Memory {
  score?: number
}

export interface SearchResponse {
  results: SearchResult[]
}

export interface Entity {
  id: string
  type: 'user' | 'agent' | 'run'
  total_memories: number
  created_at: string | null
  updated_at: string | null
}

export interface ProviderConfig {
  model: string
  temperature?: number
  ollama_base_url?: string
  [key: string]: unknown
}

export interface ConfigResponse {
  version: string
  llm: { provider: string; config: ProviderConfig }
  embedder: { provider: string; config: ProviderConfig }
  vector_store?: Record<string, unknown>
  history_db_path?: string
}
