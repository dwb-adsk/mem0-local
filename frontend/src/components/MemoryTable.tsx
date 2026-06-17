import { useState } from 'react'
import { useMemories } from '../hooks/useMemories'
import type { Memory } from '../types/mem0'

const MODEL_COLORS: Record<string, string> = {
  fable:  'bg-yellow-600/20 text-yellow-400',
  opus:   'bg-purple-700/20 text-purple-400',
  sonnet: 'bg-blue-600/20 text-blue-400',
  haiku:  'bg-teal-600/20 text-teal-400',
}

interface RowProps {
  memory: Memory
  onEdit: (id: string, text: string) => Promise<void>
  onRemove: (id: string) => Promise<void>
}

function MemoryRow({ memory, onEdit, onRemove }: RowProps) {
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState(memory.memory)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const modelTag = memory.metadata?.model as string | undefined

  function startEdit() {
    setDraft(memory.memory)
    setError(null)
    setEditing(true)
  }

  async function save() {
    const text = draft.trim()
    if (!text || text === memory.memory) {
      setEditing(false)
      return
    }
    setBusy(true)
    setError(null)
    try {
      await onEdit(memory.id, text)
      setEditing(false)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to save')
    } finally {
      setBusy(false)
    }
  }

  return (
    <tr className="border-b border-gray-900 hover:bg-gray-900/50 align-top">
      <td className="py-2 pr-4 text-gray-200">
        {editing ? (
          <div>
            <textarea
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              rows={2}
              autoFocus
              className="w-full bg-gray-950 border border-gray-700 rounded px-2 py-1 text-gray-100 focus:outline-none focus:border-purple-500 resize-y"
            />
            {error && <p className="text-red-400 text-xs mt-1">{error}</p>}
          </div>
        ) : (
          memory.memory
        )}
      </td>
      <td className="py-2 pr-4">
        {modelTag && (
          <span className={`px-2 py-0.5 rounded text-xs font-medium ${MODEL_COLORS[modelTag] ?? 'bg-gray-700/30 text-gray-400'}`}>
            {modelTag}
          </span>
        )}
      </td>
      <td className="py-2 pr-4 text-gray-500 whitespace-nowrap text-xs">
        {memory.created_at ? new Date(memory.created_at).toLocaleDateString() : '—'}
      </td>
      <td className="py-2 whitespace-nowrap">
        {editing ? (
          <>
            <button
              onClick={() => void save()}
              disabled={busy}
              className="text-green-500 hover:text-green-400 disabled:opacity-50 text-xs px-2 py-1 rounded hover:bg-green-950 transition-colors"
            >
              {busy ? 'Saving…' : 'Save'}
            </button>
            <button
              onClick={() => setEditing(false)}
              disabled={busy}
              className="text-gray-400 hover:text-white text-xs px-2 py-1 rounded hover:bg-gray-800 transition-colors"
            >
              Cancel
            </button>
          </>
        ) : (
          <>
            <button
              onClick={startEdit}
              className="text-blue-400 hover:text-blue-300 text-xs px-2 py-1 rounded hover:bg-blue-950 transition-colors"
            >
              Edit
            </button>
            <button
              onClick={() => void onRemove(memory.id)}
              className="text-red-500 hover:text-red-400 text-xs px-2 py-1 rounded hover:bg-red-950 transition-colors"
            >
              Delete
            </button>
          </>
        )}
      </td>
    </tr>
  )
}

export function MemoryTable({ profileId }: { profileId: string }) {
  const { memories, loading, error, reload, remove, edit } = useMemories(profileId)

  if (loading) return <div className="text-gray-400 text-sm">Loading memories...</div>
  if (error) return (
    <div className="text-red-400 text-sm">
      Error: {error}{' '}
      <button onClick={reload} className="underline">Retry</button>
    </div>
  )

  return (
    <div>
      <div className="flex items-center justify-between mb-4">
        <span className="text-sm text-gray-400">
          {memories.length} {memories.length === 1 ? 'memory' : 'memories'}
          {profileId ? <> for <strong className="text-white">{profileId}</strong></> : ' (all profiles)'}
        </span>
        <button
          onClick={reload}
          className="text-xs text-gray-400 hover:text-white border border-gray-700 rounded px-2 py-1 transition-colors"
        >
          Refresh
        </button>
      </div>
      {memories.length === 0 ? (
        <p className="text-gray-500 text-sm">No memories found.</p>
      ) : (
        <table className="w-full text-sm border-collapse">
          <thead>
            <tr className="text-left text-gray-500 border-b border-gray-800">
              <th className="py-2 pr-4 font-medium">Memory</th>
              <th className="py-2 pr-4 font-medium w-20">Model</th>
              <th className="py-2 pr-4 font-medium w-32">Created</th>
              <th className="py-2 w-28" />
            </tr>
          </thead>
          <tbody>
            {memories.map((m) => (
              <MemoryRow key={m.id} memory={m} onEdit={edit} onRemove={remove} />
            ))}
          </tbody>
        </table>
      )}
    </div>
  )
}
