import { useState, useEffect, useCallback } from 'react'
import { getMemories, deleteMemory, updateMemory } from '../api/mem0'
import type { Memory } from '../types/mem0'

export function useMemories(profileId: string) {
  const [memories, setMemories] = useState<Memory[]>([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const load = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const data = await getMemories(profileId || undefined)
      setMemories(data.results)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Unknown error')
    } finally {
      setLoading(false)
    }
  }, [profileId])

  useEffect(() => { void load() }, [load])

  const remove = useCallback(async (id: string) => {
    await deleteMemory(id)
    setMemories((prev) => prev.filter((m) => m.id !== id))
  }, [])

  const edit = useCallback(async (id: string, text: string) => {
    await updateMemory(id, text)
    setMemories((prev) => prev.map((m) => (m.id === id ? { ...m, memory: text } : m)))
  }, [])

  return { memories, loading, error, reload: load, remove, edit }
}
