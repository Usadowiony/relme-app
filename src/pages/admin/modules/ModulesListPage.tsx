import { useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { getModules, createModule, deleteModule } from '../../../api/modules.api'
import { getPaths } from '../../../api/paths.api'
import type { ModuleListItem, ModuleSettings } from '../../../types/modules'
import { MODULE_KINDS, MODULE_KIND_LABELS, type ModuleKind, type Path } from '../../../types/paths'
import { ConfirmDialog } from '../../../components/ui/popups/ConfirmDialog'
import { MODULE_KIND_COLORS } from '../../../components/admin/moduleKind'
import { ModuleKindIcon } from '../../../components/admin/ModuleKindIcon'
import { ModuleSettingsModal } from './components/ModuleSettingsModal'

const NEW_MODULE: ModuleSettings = { title: '', description: null, kind: 'lesson', pathIds: [] }

/** 'all' | 'universal' | path id */
type PathFilter = string

export function ModulesListPage() {
  const navigate = useNavigate()
  const [modules, setModules] = useState<ModuleListItem[]>([])
  const [paths, setPaths] = useState<Path[]>([])
  const [toDelete, setToDelete] = useState<ModuleListItem | null>(null)
  const [isLoading, setIsLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [isCreateOpen, setIsCreateOpen] = useState(false)
  const [kindFilter, setKindFilter] = useState<ModuleKind | 'all'>('all')
  const [pathFilter, setPathFilter] = useState<PathFilter>('all')

  useEffect(() => {
    void loadModules()
  }, [])

  const pathNames = useMemo(() => new Map(paths.map(p => [p.id, p.name])), [paths])

  // A path filter shows modules that may be used on that path (universal ones too).
  const visibleModules = modules.filter(m => {
    if (kindFilter !== 'all' && m.kind !== kindFilter) return false
    if (pathFilter === 'universal') return m.path_ids.length === 0
    if (pathFilter !== 'all') return m.path_ids.length === 0 || m.path_ids.includes(pathFilter)
    return true
  })

  async function loadModules() {
    setIsLoading(true)
    setError(null)
    try {
      const [data, pathList] = await Promise.all([getModules(), getPaths()])
      setModules(data)
      setPaths(pathList)
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Nie udało się pobrać modułów.'
      setError(message)
    } finally {
      setIsLoading(false)
    }
  }

  /** Errors are shown inside the modal. */
  async function handleCreate(settings: ModuleSettings) {
    const created = await createModule(settings)
    setIsCreateOpen(false)
    navigate(`/admin/modules/${created.id}`)
  }

  /** Errors are shown inside the confirm dialog. */
  async function handleDelete(id: string) {
    await deleteModule(id)
    setToDelete(null)
    await loadModules()
  }

  return (
    <div className="flex flex-col max-w-5xl">
      {/* Header */}
      <div className="flex items-center justify-between mb-8">
        <div>
          <h1 className="text-3xl font-manrope font-semibold tracking-tight">
            Moduły Wiedzy
          </h1>
          <p className="mt-2 text-dark/70">
            Zarządzanie modułami edukacyjnymi — tworzenie, edycja i publikacja.
          </p>
        </div>
        <button
          onClick={() => setIsCreateOpen(true)}
          className="cursor-pointer px-6 py-3 rounded-xl bg-dark text-white font-manrope font-medium text-sm transition-all hover:bg-dark/90 active:scale-[0.98]"
        >
          + Nowy moduł
        </button>
      </div>

      {/* Error */}
      {error && (
        <div className="mb-6 px-4 py-3 rounded-xl bg-red-50 border border-red-200 text-red-700 text-sm font-manrope">
          {error}
        </div>
      )}

      {/* Filters */}
      {!isLoading && modules.length > 0 && (
        <div className="mb-6 flex flex-wrap items-center gap-x-6 gap-y-3">
          <FilterGroup
            label="Typ"
            value={kindFilter}
            onChange={v => setKindFilter(v as ModuleKind | 'all')}
            options={[{ value: 'all', label: 'Wszystkie' }, ...MODULE_KINDS.map(k => ({ value: k, label: MODULE_KIND_LABELS[k] }))]}
          />
          <FilterGroup
            label="Ścieżka"
            value={pathFilter}
            onChange={setPathFilter}
            options={[
              { value: 'all', label: 'Wszystkie' },
              { value: 'universal', label: 'Tylko uniwersalne' },
              ...paths.map(p => ({ value: p.id, label: p.name })),
            ]}
          />
        </div>
      )}

      {/* Loading */}
      {isLoading && (
        <div className="flex items-center justify-center py-20">
          <div className="size-8 border-3 border-dark/20 border-t-dark rounded-full animate-spin" />
        </div>
      )}

      {/* Modules List */}
      {!isLoading && modules.length === 0 && (
        <div className="flex flex-col items-center justify-center py-20 text-dark/50">
          <p className="text-lg font-manrope">Brak modułów</p>
          <p className="text-sm mt-1">Kliknij „+ Nowy moduł" aby utworzyć pierwszy.</p>
        </div>
      )}

      {!isLoading && modules.length > 0 && visibleModules.length === 0 && (
        <p className="py-12 text-center text-sm text-dark/50">Żaden moduł nie pasuje do filtrów.</p>
      )}

      {!isLoading && visibleModules.length > 0 && (
        <div className="flex flex-col gap-4">
          {visibleModules.map((mod) => {
            const viewCount = mod.draft_view_count

            return (
              <div
                key={mod.id}
                className="flex items-center justify-between p-6 rounded-2xl bg-white border border-gray shadow-sm hover:shadow-md transition-shadow"
              >
                <div className="flex flex-col gap-1 min-w-0 flex-1">
                  <div className="flex items-center gap-3">
                    <h3 className="text-lg font-manrope font-semibold truncate">
                      {mod.title}
                    </h3>
                    {mod.live_version ? (
                      <span className="px-3 py-1 rounded-full text-xs font-bold uppercase tracking-wide bg-green-100 text-green-800">
                        Live · v{mod.live_version.version_number}
                      </span>
                    ) : (
                      <span className="px-3 py-1 rounded-full text-xs font-bold uppercase tracking-wide bg-amber-100 text-amber-800">
                        Nieopublikowany
                      </span>
                    )}
                  </div>
                  <div className="flex flex-wrap items-center gap-2 mt-1">
                    <span
                      className="flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-bold"
                      style={{ backgroundColor: `${MODULE_KIND_COLORS[mod.kind]}1A`, color: MODULE_KIND_COLORS[mod.kind] }}
                    >
                      <ModuleKindIcon kind={mod.kind} className="size-3.5" />
                      {MODULE_KIND_LABELS[mod.kind]}
                    </span>
                    {mod.path_ids.length === 0 ? (
                      <span className="rounded-full bg-neutral border border-gray px-2.5 py-1 text-[11px] font-semibold text-dark/60">Uniwersalny</span>
                    ) : (
                      mod.path_ids.map(id => (
                        <span key={id} className="rounded-full bg-neutral border border-gray px-2.5 py-1 text-[11px] font-semibold text-dark/60">
                          {pathNames.get(id) ?? 'Ścieżka'}
                        </span>
                      ))
                    )}
                  </div>
                  {mod.live_version && (
                    <p className="text-xs text-dark/50 truncate mt-1">Wersja live: {mod.live_version.name}</p>
                  )}
                  {mod.description && (
                    <p className="text-sm text-dark/60 truncate">{mod.description}</p>
                  )}
                  <p className="text-xs text-dark/40 mt-1">
                    Szkic: {viewCount} {viewCount === 1 ? 'widok' : viewCount > 1 && viewCount < 5 ? 'widoki' : 'widoków'}
                    {' · '}
                    {new Date(mod.updated_at).toLocaleDateString('pl-PL', {
                      day: 'numeric', month: 'short', year: 'numeric',
                    })}
                  </p>
                </div>

                <div className="flex items-center gap-3 ml-6">
                  <button
                    onClick={() => navigate(`/admin/modules/${mod.id}`)}
                    className="cursor-pointer px-5 py-2.5 rounded-xl bg-dark text-white font-manrope font-medium text-sm transition-all hover:bg-dark/90 active:scale-[0.98]"
                  >
                    Edytuj
                  </button>
                  {/* A module that was ever published can never be deleted (DB enforces it too). */}
                  {!mod.live_version_id && (
                    <button
                      onClick={() => setToDelete(mod)}
                      className="cursor-pointer px-4 py-2.5 rounded-xl bg-red-50 text-red-600 font-manrope font-medium text-sm transition-all hover:bg-red-100 active:scale-[0.98]"
                    >
                      Usuń
                    </button>
                  )}
                </div>
              </div>
            )
          })}
        </div>
      )}

      <ModuleSettingsModal
        isOpen={isCreateOpen}
        mode="create"
        initial={NEW_MODULE}
        paths={paths}
        onSubmit={handleCreate}
        onClose={() => setIsCreateOpen(false)}
      />

      <ConfirmDialog
        open={toDelete !== null}
        tone="danger"
        title="Usunąć moduł?"
        description={<>Moduł <b>„{toDelete?.title}”</b> zostanie trwale usunięty.</>}
        consequences={[
          'Usunięty zostanie szkic i wszystkie zapisane wersje tego modułu.',
          'Jeśli moduł leży w szkicu którejś ścieżki, trzeba go będzie stamtąd usunąć przed publikacją ścieżki.',
          'Tej operacji nie można cofnąć.',
        ]}
        confirmLabel="Tak, usuń moduł"
        onConfirm={() => (toDelete ? handleDelete(toDelete.id) : undefined)}
        onCancel={() => setToDelete(null)}
      />
    </div>
  )
}

type FilterOption = { value: string; label: string }

function FilterGroup({ label, value, onChange, options }: {
  label: string
  value: string
  onChange: (value: string) => void
  options: FilterOption[]
}) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      <span className="text-[11px] font-bold uppercase tracking-widest text-dark/50">{label}</span>
      {options.map(o => (
        <button
          key={o.value}
          type="button"
          onClick={() => onChange(o.value)}
          className={`rounded-full px-3 py-1.5 text-[12px] font-semibold transition-colors cursor-pointer ${
            o.value === value ? 'bg-dark text-white' : 'bg-white border border-gray text-dark/70 hover:border-dark/30'
          }`}
        >
          {o.label}
        </button>
      ))}
    </div>
  )
}
