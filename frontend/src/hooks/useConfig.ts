import { useState, useEffect, useCallback } from 'react'
import { getConfig, updateConfig } from '../api/mem0'
import type { ConfigResponse } from '../types/mem0'

export function useConfig() {
  const [config, setConfig] = useState<ConfigResponse | null>(null)
  const [loading, setLoading] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const reload = useCallback(() => {
    setLoading(true)
    setError(null)
    return getConfig()
      .then(setConfig)
      .catch((e) => setError(e instanceof Error ? e.message : 'Failed to load config'))
      .finally(() => setLoading(false))
  }, [])

  useEffect(() => { void reload() }, [reload])

  const save = useCallback(
    async (newConfig: Partial<ConfigResponse>) => {
      setSaving(true)
      try {
        await updateConfig(newConfig)
        await reload()
      } finally {
        setSaving(false)
      }
    },
    [reload],
  )

  return { config, loading, saving, error, reload, save }
}
