import { useState, useCallback } from 'react'
import { useEntities } from './hooks/useEntities'
import { EntitySelector } from './components/EntitySelector'
import { MemoryTable } from './components/MemoryTable'
import { SearchPane } from './components/SearchPane'
import { AddMemoryForm } from './components/AddMemoryForm'
import { ConfigPanel } from './components/ConfigPanel'

type Tab = 'memories' | 'search' | 'add' | 'config'

const DEFAULT_PROFILE = (import.meta.env.VITE_DEFAULT_PROFILE as string | undefined) ?? 'default'

export default function App() {
  const [tab, setTab] = useState<Tab>('memories')
  const [profileId, setProfileId] = useState<string>(DEFAULT_PROFILE)
  const { entities } = useEntities()

  const handleMemoryAdded = useCallback(() => setTab('memories'), [])

  return (
    <div className="min-h-screen bg-gray-950 text-gray-100">
      <header className="border-b border-gray-800 px-6 py-3 flex items-center gap-6">
        <h1 className="text-lg font-semibold text-purple-400">mem0 local</h1>
        <EntitySelector entities={entities} value={profileId} onChange={setProfileId} />
        <nav className="ml-auto flex gap-1">
          {(['memories', 'search', 'add', 'config'] as Tab[]).map((t) => (
            <button
              key={t}
              onClick={() => setTab(t)}
              className={`px-3 py-1.5 rounded text-sm capitalize transition-colors ${
                tab === t
                  ? 'bg-purple-600 text-white'
                  : 'text-gray-400 hover:text-white hover:bg-gray-800'
              }`}
            >
              {t}
            </button>
          ))}
        </nav>
      </header>
      <main className="p-6">
        {tab === 'memories' && <MemoryTable profileId={profileId} />}
        {tab === 'search'   && <SearchPane profileId={profileId} />}
        {tab === 'add'      && <AddMemoryForm profileId={profileId} onAdded={handleMemoryAdded} />}
        {tab === 'config'   && <ConfigPanel />}
      </main>
    </div>
  )
}
