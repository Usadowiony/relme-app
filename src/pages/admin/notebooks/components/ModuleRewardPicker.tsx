import { useMemo, useState } from 'react'
import { Check, Search, X } from 'lucide-react'
import type { ModuleListItem } from '../../../../types/modules'
import type { Path } from '../../../../types/paths'
import { modulePositions } from '../../../../utils/notebooks'
import { ModuleKindIcon } from '../../../../components/admin/ModuleKindIcon'
import { MODULE_KIND_COLORS } from '../../../../components/admin/moduleKind'

type Props = {
  modules: ModuleListItem[]
  selected: string[]
  onChange: (ids: string[]) => void
  /** Paths of the page's notebook: modules standing there come first. */
  notebookPathIds: string[]
  paths: Path[]
}

/**
 * Reward modules of a page. Modules standing in the published layout of one
 * of the notebook's paths are listed first (in path order); the rest are
 * greyed out — they can be picked, but give the page nowhere to appear yet.
 */
export function ModuleRewardPicker({ modules, selected, onChange, notebookPathIds, paths }: Props) {
  const [query, setQuery] = useState('')

  const { matching, other, wherePlaced } = useMemo(() => {
    const notebookPaths = paths.filter(p => notebookPathIds.includes(p.id))
    const placed = new Map<string, { names: string[]; ord: number }>()
    notebookPaths.forEach((path, pathIndex) => {
      for (const [moduleId, ord] of modulePositions(path.layout)) {
        const entry = placed.get(moduleId) ?? { names: [], ord: pathIndex * 1000 + ord }
        entry.names.push(path.name)
        placed.set(moduleId, entry)
      }
    })
    const q = query.trim().toLowerCase()
    const visible = modules.filter(m => !q || m.title.toLowerCase().includes(q))
    return {
      matching: visible.filter(m => placed.has(m.id)).sort((a, b) => placed.get(a.id)!.ord - placed.get(b.id)!.ord),
      other: visible.filter(m => !placed.has(m.id)),
      wherePlaced: placed,
    }
  }, [modules, notebookPathIds, paths, query])

  const toggle = (id: string) => onChange(selected.includes(id) ? selected.filter(s => s !== id) : [...selected, id])
  const titleOf = (id: string) => modules.find(m => m.id === id)?.title ?? 'Usunięty moduł'

  return (
    <div className="flex flex-col gap-3">
      {selected.length > 0 ? (
        <div className="flex flex-wrap gap-2">
          {selected.map(id => (
            <span key={id} className="flex items-center gap-1.5 rounded-full bg-dark px-3 py-1.5 text-[12px] font-semibold text-white">
              {titleOf(id)}
              {!wherePlaced.has(id) && <span className="text-white/50">(poza ścieżkami zeszytu)</span>}
              <button type="button" title="Odepnij" onClick={() => toggle(id)} className="rounded-full hover:bg-white/20 cursor-pointer">
                <X className="size-3.5" />
              </button>
            </span>
          ))}
        </div>
      ) : (
        <p className="text-[12px] text-[#B26B00]">
          Strona bez modułu-nagrody nigdy się nie odkryje. Wybierz co najmniej jeden moduł.
        </p>
      )}

      <div className="relative">
        <Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-dark/40" />
        <input
          type="text"
          value={query}
          onChange={e => setQuery(e.target.value)}
          placeholder="Szukaj modułu…"
          className="w-full rounded-xl border border-gray bg-white py-2.5 pl-9 pr-4 text-sm focus:outline-none focus:ring-2 focus:ring-dark/20"
        />
      </div>

      <div className="max-h-[260px] overflow-y-auto rounded-xl border border-gray custom-scrollbar">
        {matching.length === 0 && other.length === 0 && (
          <p className="px-4 py-6 text-center text-[13px] text-dark/50">Żaden moduł nie pasuje.</p>
        )}
        {matching.map(m => (
          <ModuleRow key={m.id} module={m} checked={selected.includes(m.id)} hint={wherePlaced.get(m.id)?.names.join(', ')} onToggle={() => toggle(m.id)} />
        ))}
        {other.length > 0 && (
          <>
            <div className="border-y border-gray bg-neutral px-4 py-2 text-[11px] font-bold uppercase tracking-widest text-dark/40">
              Poza ścieżkami tego zeszytu
            </div>
            {other.map(m => (
              <ModuleRow key={m.id} module={m} checked={selected.includes(m.id)} dimmed onToggle={() => toggle(m.id)} />
            ))}
          </>
        )}
      </div>
    </div>
  )
}

function ModuleRow({ module: m, checked, hint, dimmed = false, onToggle }: {
  module: ModuleListItem
  checked: boolean
  hint?: string
  dimmed?: boolean
  onToggle: () => void
}) {
  return (
    <button
      type="button"
      onClick={onToggle}
      className={`flex w-full items-center gap-3 border-b border-gray/50 px-4 py-2.5 text-left last:border-b-0 hover:bg-neutral cursor-pointer ${
        dimmed && !checked ? 'opacity-45' : ''
      }`}
    >
      <span
        className={`flex size-4 shrink-0 items-center justify-center rounded-[5px] border-2 ${
          checked ? 'border-dark bg-dark text-white' : 'border-dark/30'
        }`}
      >
        {checked && <Check className="size-3" strokeWidth={3} />}
      </span>
      <span style={{ color: MODULE_KIND_COLORS[m.kind] }}>
        <ModuleKindIcon kind={m.kind} className="size-4" />
      </span>
      <span className="min-w-0 flex-1 truncate text-[13px] font-semibold text-dark">{m.title}</span>
      {hint && <span className="shrink-0 text-[11px] text-dark/40">{hint}</span>}
      {!m.live_version_id && <span className="shrink-0 text-[11px] text-amber-700">nieopublikowany</span>}
    </button>
  )
}
