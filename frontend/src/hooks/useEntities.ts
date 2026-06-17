import { useState, useEffect } from 'react'
import { getEntities } from '../api/mem0'
import type { Entity } from '../types/mem0'

export function useEntities() {
  const [entities, setEntities] = useState<Entity[]>([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    setLoading(true)
    getEntities()
      .then(setEntities)
      .catch((e) => setError(e instanceof Error ? e.message : 'Failed to load entities'))
      .finally(() => setLoading(false))
  }, [])

  return { entities, loading, error }
}
