import { useState } from 'react'
import { Plus, Search } from 'lucide-react'
import type { ModuleListItem } from '../../../../types/modules'
import { MODULE_KINDS, MODULE_KIND_LABELS, type ModuleKind } from '../../../../types/paths'
import { isModuleAllowedOnPath } from '../../../../utils/pathLayout'
import { MODULE_KIND_COLORS } from '../../../../components/admin/moduleKind'
import { ModuleKindIcon } from '../../../../components/admin/ModuleKindIcon'
import { DND_MODULE } from './ChapterCanvas'

type Props = {
  modules: ModuleListItem[]
  pathId: string
  /** module id → chapter number where it already sits on this path */
  usedIn: Map<string, number>
  /** Click = add to the first free cell of the selected chapter. */
  onAdd: (moduleId: string) => void
  canAdd: boolean
}

/** Module library of the path editor: modules allowed on this path; drag onto the grid or click to add. */
export function ModulePalette({ modules, pathId, usedIn, onAdd, canAdd }: Props) {
  const [query, setQuery] = useState('')
  const [kind, setKind] = useState<ModuleKind | 'all'>('all')

  const q = query.trim().toLowerCase()
  const allowed = modules.filter(m => isModuleAllowedOnPath(m, pathId))
  const visible = allowed
    .filter(m => (kind === 'all' || m.kind === kind) && (!q || m.title.toLowerCase().includes(q)))
    // free modules first, then the ones already placed
    .sort((a, b) => Number(usedIn.has(a.id)) - Number(usedIn.has(b.id)) || a.title.localeCompare(b.title, 'pl'))

  return (
    <div className="rounded-[20px] bg-white border border-gray shadow-sm p-4 flex flex-col gap-3">
      <div>
        <div className="text-[10px] font-bold tracking-widest uppercase text-dark/50">Biblioteka modułów</div>
        <p className="mt-1 text-[12px] leading-snug text-dark/60">
          Przeciągnij moduł na pole siatki albo kliknij <b>+</b>, aby dodać go w pierwszym wolnym miejscu.
        </p>
      </div>

      <label className="flex items-center gap-2 rounded-xl border border-gray px-3 py-2 focus-within:ring-2 focus-within:ring-dark/10">
        <Search className="size-4 text-dark/40" />
        <input
          value={query}
          onChange={e => setQuery(e.target.value)}
          placeholder="Szukaj modułu…"
          className="w-full bg-transparent text-[13px] outline-none"
        />
      </label>

      <div className="flex flex-wrap gap-1.5">
        {(['all', ...MODULE_KINDS] as const).map(k => (
          <button
            key={k}
            type="button"
            onClick={() => setKind(k)}
            className={`rounded-full px-2.5 py-1 text-[11px] font-semibold cursor-pointer ${
              kind === k ? 'bg-dark text-white' : 'bg-neutral text-dark/60 hover:text-dark'
            }`}
          >
            {k === 'all' ? 'Wszystkie' : MODULE_KIND_LABELS[k]}
          </button>
        ))}
      </div>

      <div className="flex max-h-[60vh] flex-col gap-1.5 overflow-y-auto custom-scrollbar -mx-1 px-1">
        {visible.length === 0 && (
          <p className="py-6 text-center text-[12px] text-dark/40">
            {allowed.length === 0 ? 'Brak modułów dostępnych na tej ścieżce.' : 'Nic nie pasuje do wyszukiwania.'}
          </p>
        )}
        {visible.map(m => {
          const chapterNo = usedIn.get(m.id)
          const used = chapterNo !== undefined
          const color = MODULE_KIND_COLORS[m.kind]
          return (
            <div
              key={m.id}
              draggable={!used}
              onDragStart={e => {
                e.dataTransfer.setData(DND_MODULE, m.id)
                e.dataTransfer.effectAllowed = 'move'
              }}
              className={`flex items-center gap-3 rounded-[14px] border px-3 py-2.5 ${
                used ? 'border-transparent bg-neutral opacity-60' : 'border-gray bg-white cursor-grab active:cursor-grabbing hover:border-dark/20'
              }`}
            >
              <span
                className="flex size-8 shrink-0 items-center justify-center rounded-full"
                style={{ backgroundColor: `${color}1A`, color }}
              >
                <ModuleKindIcon kind={m.kind} className="size-4" />
              </span>
              <div className="min-w-0 flex-1">
                <div className="truncate text-[13px] font-semibold text-dark">{m.title}</div>
                <div className="flex items-center gap-1.5 text-[11px] text-dark/50">
                  <span>{MODULE_KIND_LABELS[m.kind]}</span>
                  {!m.live_version_id && <span className="font-semibold text-[#B26B00]">· nieopublikowany</span>}
                  {used && <span>· w rozdziale {chapterNo}</span>}
                </div>
              </div>
              {!used && (
                <button
                  type="button"
                  title={canAdd ? 'Dodaj do wybranego rozdziału' : 'Najpierw dodaj rozdział'}
                  disabled={!canAdd}
                  onClick={() => onAdd(m.id)}
                  className="flex size-7 shrink-0 items-center justify-center rounded-full text-dark/60 hover:bg-neutral hover:text-dark disabled:opacity-30 cursor-pointer disabled:cursor-not-allowed"
                >
                  <Plus className="size-4" />
                </button>
              )}
            </div>
          )
        })}
      </div>
    </div>
  )
}
