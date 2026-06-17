import type { Entity } from '../types/mem0'

interface Props {
  entities: Entity[]
  value: string
  onChange: (id: string) => void
}

export function EntitySelector({ entities, value, onChange }: Props) {
  const profiles = entities.filter((e) => e.type === 'user')

  return (
    <div className="flex items-center gap-2">
      <label className="text-xs text-gray-500">Profile:</label>
      <select
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="bg-gray-900 border border-gray-700 rounded px-2 py-1 text-sm text-white focus:outline-none focus:border-purple-500"
      >
        <option value="">All</option>
        {profiles.map((e) => (
          <option key={e.id} value={e.id}>
            {e.id} ({e.total_memories})
          </option>
        ))}
        {value && !profiles.find((e) => e.id === value) && (
          <option value={value}>{value} (custom)</option>
        )}
      </select>
    </div>
  )
}
