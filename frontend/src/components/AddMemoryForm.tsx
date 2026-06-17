import { useState } from 'react'
import { addMemory } from '../api/mem0'

const ALL_MODEL_IDS = ['fable', 'opus', 'sonnet', 'haiku'] as const

const MODEL_OPTIONS = [
  { id: 'fable',  label: 'Fable'  },
  { id: 'opus',   label: 'Opus'   },
  { id: 'sonnet', label: 'Sonnet' },
  { id: 'haiku',  label: 'Haiku'  },
  { id: 'all',    label: 'All models' },
]

interface Props {
  profileId: string
  onAdded: () => void
}

export function AddMemoryForm({ profileId, onAdded }: Props) {
  const [text, setText] = useState('')
  const [model, setModel] = useState('sonnet')
  const [status, setStatus] = useState<'idle' | 'loading' | 'error'>('idle')
  const [error, setError] = useState<string | null>(null)

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    if (!text.trim()) return
    setStatus('loading')
    setError(null)
    try {
      const targets = model === 'all' ? ALL_MODEL_IDS : [model]
      await Promise.all(targets.map((m) => addMemory(text.trim(), profileId, { model: m })))
      setText('')
      setStatus('idle')
      onAdded()
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to add memory')
      setStatus('error')
    }
  }

  return (
    <form onSubmit={handleSubmit} className="max-w-xl">
      <label className="block text-sm text-gray-400 mb-2">
        Add memory to profile <strong className="text-white">{profileId || 'default'}</strong>
      </label>
      <textarea
        value={text}
        onChange={(e) => setText(e.target.value)}
        placeholder="e.g. I prefer TypeScript over JavaScript"
        rows={4}
        className="w-full bg-gray-900 border border-gray-700 rounded px-4 py-2 text-white placeholder-gray-500 focus:outline-none focus:border-purple-500 resize-none mb-3"
      />
      <div className="flex items-center gap-3 mb-4">
        <label className="text-xs text-gray-500" htmlFor="model-select">Model:</label>
        <select
          id="model-select"
          value={model}
          onChange={(e) => setModel(e.target.value)}
          className="bg-gray-900 border border-gray-700 rounded px-2 py-1 text-sm text-white focus:outline-none focus:border-purple-500"
        >
          {MODEL_OPTIONS.map((m) => (
            <option key={m.id} value={m.id}>{m.label}</option>
          ))}
        </select>
      </div>
      {error && <p className="text-red-400 text-sm mb-3">{error}</p>}
      <button
        type="submit"
        disabled={status === 'loading' || !text.trim()}
        className="bg-purple-600 hover:bg-purple-700 disabled:opacity-50 disabled:cursor-not-allowed text-white px-4 py-2 rounded text-sm transition-colors"
      >
        {status === 'loading'
          ? model === 'all' ? 'Adding to all models...' : 'Adding...'
          : 'Add Memory'}
      </button>
    </form>
  )
}
