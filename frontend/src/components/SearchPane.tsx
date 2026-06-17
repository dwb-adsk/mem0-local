import { useState } from 'react'
import { useSearch } from '../hooks/useSearch'

const MODEL_COLORS: Record<string, string> = {
  fable:  'bg-yellow-600/20 text-yellow-400',
  opus:   'bg-purple-700/20 text-purple-400',
  sonnet: 'bg-blue-600/20 text-blue-400',
  haiku:  'bg-teal-600/20 text-teal-400',
}

export function SearchPane({ profileId }: { profileId: string }) {
  const [query, setQuery] = useState('')
  const { results, loading, error } = useSearch(query, profileId)

  return (
    <div className="max-w-2xl">
      <input
        type="search"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        placeholder="Search memories..."
        className="w-full bg-gray-900 border border-gray-700 rounded px-4 py-2 text-white placeholder-gray-500 focus:outline-none focus:border-purple-500 mb-4"
      />
      {loading && <div className="text-gray-400 text-sm">Searching...</div>}
      {error && <div className="text-red-400 text-sm">Error: {error}</div>}
      {!loading && query && results.length === 0 && (
        <p className="text-gray-500 text-sm">No results for &ldquo;{query}&rdquo;</p>
      )}
      <div className="space-y-2">
        {results.map((r) => (
          <div key={r.id} className="bg-gray-900 border border-gray-800 rounded p-3">
            <p className="text-gray-200 text-sm">{r.memory}</p>
            {(() => {
              const modelTag = r.metadata?.model as string | undefined
              return modelTag ? (
                <span className={`inline-block mt-1 px-2 py-0.5 rounded text-xs font-medium ${MODEL_COLORS[modelTag] ?? 'bg-gray-700/30 text-gray-400'}`}>
                  {modelTag}
                </span>
              ) : null
            })()}
            {r.score !== undefined && (
              <p className="text-gray-600 text-xs mt-1">score: {r.score.toFixed(3)}</p>
            )}
          </div>
        ))}
      </div>
    </div>
  )
}
