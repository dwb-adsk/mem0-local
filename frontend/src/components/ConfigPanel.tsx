import { useState } from 'react'
import { useConfig } from '../hooks/useConfig'
import type { ConfigResponse } from '../types/mem0'

export function ConfigPanel() {
  const { config, loading, saving, error, reload, save } = useConfig()
  const [draft, setDraft] = useState('')
  const [parseError, setParseError] = useState<string | null>(null)

  if (loading) return <div className="text-gray-400 text-sm">Loading config...</div>
  if (error) return (
    <div className="text-red-400 text-sm">
      Error: {error}{' '}
      <button onClick={reload} className="underline">Retry</button>
    </div>
  )

  const displayJson = draft || JSON.stringify(config, null, 2)

  function handleEdit(raw: string) {
    setDraft(raw)
    setParseError(null)
  }

  async function handleSave() {
    try {
      const parsed = JSON.parse(draft) as Partial<ConfigResponse>
      await save(parsed)
      setDraft('')
    } catch (e) {
      setParseError(e instanceof Error ? e.message : 'Invalid JSON')
    }
  }

  return (
    <div className="max-w-2xl">
      <div className="flex items-center justify-between mb-4">
        <h2 className="text-sm font-medium text-gray-300">LLM / Embedder Configuration</h2>
        <button
          onClick={reload}
          className="text-xs text-gray-500 hover:text-white border border-gray-700 rounded px-2 py-1 transition-colors"
        >
          Reload
        </button>
      </div>
      <textarea
        value={displayJson}
        onChange={(e) => handleEdit(e.target.value)}
        rows={22}
        spellCheck={false}
        className="w-full bg-gray-900 border border-gray-700 rounded px-4 py-3 text-xs font-mono text-gray-200 focus:outline-none focus:border-purple-500 resize-none mb-3"
      />
      {parseError && <p className="text-red-400 text-xs mb-3">{parseError}</p>}
      <button
        onClick={() => void handleSave()}
        disabled={saving || !draft}
        className="bg-purple-600 hover:bg-purple-700 disabled:opacity-50 disabled:cursor-not-allowed text-white px-4 py-2 rounded text-sm transition-colors"
      >
        {saving ? 'Saving...' : 'Save Configuration'}
      </button>
    </div>
  )
}
