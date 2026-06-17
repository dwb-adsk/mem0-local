import { useState, useEffect } from 'react'
import { useDebounce } from 'use-debounce'
import { searchMemories } from '../api/mem0'
import type { SearchResult } from '../types/mem0'

export function useSearch(query: string, profileId: string) {
  const [results, setResults] = useState<SearchResult[]>([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [debouncedQuery] = useDebounce(query, 400)

  useEffect(() => {
    if (!debouncedQuery.trim() || !profileId) {
      setResults([])
      return
    }
    let cancelled = false
    setLoading(true)
    setError(null)
    searchMemories(debouncedQuery, profileId)
      .then((data) => { if (!cancelled) setResults(data.results) })
      .catch((e) => { if (!cancelled) setError(e instanceof Error ? e.message : 'Search failed') })
      .finally(() => { if (!cancelled) setLoading(false) })
    return () => { cancelled = true }
  }, [debouncedQuery, profileId])

  return { results, loading, error }
}
