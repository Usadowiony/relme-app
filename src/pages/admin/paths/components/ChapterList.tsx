import { ChevronDown, ChevronUp, CircleAlert, Plus, Trash2 } from 'lucide-react'
import type { PathChapter } from '../../../../types/paths'

type Props = {
  chapters: PathChapter[]
  selectedId: string | null
  issueChapterIds: Set<string>
  onSelect: (id: string) => void
  onAdd: () => void
  onMove: (id: string, delta: -1 | 1) => void
  onRemove: (chapter: PathChapter) => void
}

/** Left column: chapters of the path in order (the order users go through them). */
export function ChapterList({ chapters, selectedId, issueChapterIds, onSelect, onAdd, onMove, onRemove }: Props) {
  return (
    <div className="rounded-[20px] bg-white border border-gray shadow-sm p-3 flex flex-col gap-1.5">
      <div className="px-2 pt-1 pb-2 text-[10px] font-bold tracking-widest uppercase text-dark/50">Rozdziały</div>

      {chapters.length === 0 && (
        <p className="px-2 pb-2 text-[12px] leading-snug text-dark/50">Ścieżka nie ma jeszcze rozdziałów.</p>
      )}

      {chapters.map((ch, index) => {
        const active = ch.id === selectedId
        return (
          <div
            key={ch.id}
            onClick={() => onSelect(ch.id)}
            className={`group flex items-center gap-2 rounded-[14px] px-3 py-2.5 cursor-pointer transition-colors ${
              active ? 'bg-dark text-white' : 'hover:bg-neutral text-dark'
            }`}
          >
            <div className="min-w-0 flex-1">
              <div className={`text-[10px] font-bold uppercase tracking-widest ${active ? 'text-white/60' : 'text-[#2B8AA6]'}`}>
                Rozdział {index + 1}
              </div>
              <div className="flex items-center gap-1.5">
                <span className={`truncate text-[13px] font-semibold ${ch.title.trim() ? '' : 'italic opacity-60'}`}>
                  {ch.title.trim() || 'Bez nazwy'}
                </span>
                {issueChapterIds.has(ch.id) && <CircleAlert className="size-3.5 shrink-0 text-[#D9822B]" />}
              </div>
              <div className={`text-[11px] ${active ? 'text-white/60' : 'text-dark/45'}`}>
                {ch.nodes.length} {ch.nodes.length === 1 ? 'moduł' : ch.nodes.length > 1 && ch.nodes.length < 5 ? 'moduły' : 'modułów'}
              </div>
            </div>

            <div className={`flex flex-col ${active ? '' : 'opacity-0 group-hover:opacity-100'}`}>
              <IconButton title="Wyżej" disabled={index === 0} onClick={() => onMove(ch.id, -1)}>
                <ChevronUp className="size-3.5" />
              </IconButton>
              <IconButton title="Niżej" disabled={index === chapters.length - 1} onClick={() => onMove(ch.id, 1)}>
                <ChevronDown className="size-3.5" />
              </IconButton>
            </div>
            <div className={active ? '' : 'opacity-0 group-hover:opacity-100'}>
              <IconButton title="Usuń rozdział" onClick={() => onRemove(ch)} danger>
                <Trash2 className="size-3.5" />
              </IconButton>
            </div>
          </div>
        )
      })}

      <button
        type="button"
        onClick={onAdd}
        className="mt-1 flex items-center justify-center gap-2 rounded-[14px] border border-dashed border-dark/25 py-2.5 text-[12px] font-semibold text-dark/60 hover:border-dark/50 hover:text-dark cursor-pointer"
      >
        <Plus className="size-4" /> Dodaj rozdział
      </button>
    </div>
  )
}

function IconButton({ title, disabled, danger, onClick, children }: {
  title: string
  disabled?: boolean
  danger?: boolean
  onClick: () => void
  children: React.ReactNode
}) {
  return (
    <button
      type="button"
      title={title}
      disabled={disabled}
      onClick={e => {
        e.stopPropagation()
        onClick()
      }}
      className={`flex size-6 items-center justify-center rounded-full disabled:opacity-20 cursor-pointer disabled:cursor-not-allowed ${
        danger ? 'hover:bg-red-500/20' : 'hover:bg-black/10'
      }`}
    >
      {children}
    </button>
  )
}
