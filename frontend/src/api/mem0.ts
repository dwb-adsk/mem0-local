import type {
  MemoryListResponse,
  SearchResponse,
  Entity,
  ConfigResponse,
} from '../types/mem0'

const BASE = '/api'

async function apiFetch<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${BASE}${path}`, {
    headers: { 'Content-Type': 'application/json', ...init?.headers },
    ...init,
  })
  if (!res.ok) {
    const text = await res.text()
    throw new Error(`${res.status} ${res.statusText}: ${text}`)
  }
  return res.json() as Promise<T>
}

export function getMemories(profileId?: string): Promise<MemoryListResponse> {
  const params = profileId ? `?user_id=${encodeURIComponent(profileId)}` : ''
  return apiFetch<MemoryListResponse>(`/memories${params}`)
}

export function addMemory(
  content: string,
  profileId: string,
  metadata?: Record<string, unknown>,
): Promise<unknown> {
  return apiFetch('/memories', {
    method: 'POST',
    body: JSON.stringify({
      messages: [{ role: 'user', content }],
      user_id: profileId,
      infer: false, // store verbatim — backend has no LLM
      ...(metadata ? { metadata } : {}),
    }),
  })
}

export function deleteMemory(id: string): Promise<unknown> {
  return apiFetch(`/memories/${encodeURIComponent(id)}`, { method: 'DELETE' })
}

export function updateMemory(id: string, text: string): Promise<unknown> {
  return apiFetch(`/memories/${encodeURIComponent(id)}`, {
    method: 'PUT',
    body: JSON.stringify({ text }),
  })
}

export function searchMemories(query: string, profileId: string): Promise<SearchResponse> {
  return apiFetch<SearchResponse>('/search', {
    method: 'POST',
    body: JSON.stringify({ query, user_id: profileId }),
  })
}

export function getEntities(): Promise<Entity[]> {
  return apiFetch<Entity[]>('/entities')
}

export function getConfig(): Promise<ConfigResponse> {
  return apiFetch<ConfigResponse>('/configure')
}

export function updateConfig(config: Partial<ConfigResponse>): Promise<unknown> {
  return apiFetch('/configure', {
    method: 'POST',
    body: JSON.stringify(config),
  })
}
