import { useRef } from 'react'
import type { PointerEvent, RefObject } from 'react'
import { Reorder, useDragControls } from 'framer-motion'
import { useNavigate } from 'react-router-dom'
import { FileText, GripVertical, Pencil, Trash2 } from 'lucide-react'
import type { NotebookListItem } from '../../../types/notebooks'
import type { Path } from '../../../types/paths'
import { plural } from '../../../utils/notebooks'
import { NotebookCover } from './components/NotebookCover'

type Props = {
  notebooks: NotebookListItem[]
  paths: Path[]
  onReorder: (next: NotebookListItem[]) => void
  /** Called when a drag ends: persist the current order. */
  onReorderEnd: () => void
  onEdit: (nb: NotebookListItem) => void
  onDelete: (nb: NotebookListItem) => void
}

/** All notebooks in the one global shelf order (drag to reorder). */
export function NotebooksTab({ notebooks, paths, onReorder, onReorderEnd, onEdit, onDelete }: Props) {
  const listRef = useRef<HTMLUListElement>(null)
  const pathNames = new Map(paths.map(p => [p.id, p.name]))

  if (notebooks.length === 0) {
    return (
      <div className="rounded-[24px] border border-dashed border-dark/20 py-16 text-center text-dark/50">
        <p className="text-lg font-manrope">Nie ma jeszcze żadnego zeszytu</p>
        <p className="text-sm mt-1">Kliknij „Nowy zeszyt”, aby utworzyć pierwszy.</p>
      </div>
    )
  }

  return (
    <div className="flex flex-col gap-3">
      <p className="text-[12px] text-dark/50">
        Przeciągnij, aby zmienić kolejność. W aplikacji zeszyty leżą na półce w stosie: numer 1 na samej górze (pod
        wiśnią), kolejne pod nim. Na każdej ścieżce widać tylko zeszyty, które do niej należą, w tej samej kolejności.
      </p>
      <Reorder.Group ref={listRef} axis="y" values={notebooks} onReorder={onReorder} className="flex flex-col gap-3">
        {notebooks.map((nb, i) => (
          <NotebookRow
            key={nb.id}
            order={i + 1}
            notebook={nb}
            pathNames={pathNames}
            boundsRef={listRef}
            onDragEnd={onReorderEnd}
            onEdit={() => onEdit(nb)}
            onDelete={() => onDelete(nb)}
          />
        ))}
      </Reorder.Group>
    </div>
  )
}

function NotebookRow({ order, notebook: nb, pathNames, boundsRef, onDragEnd, onEdit, onDelete }: {
  order: number
  notebook: NotebookListItem
  pathNames: Map<string, string>
  boundsRef: RefObject<HTMLElement | null>
  onDragEnd: () => void
  onEdit: () => void
  onDelete: () => void
}) {
  const navigate = useNavigate()
  const controls = useDragControls()

  const handlePointerDown = (e: PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return
    if ((e.target as HTMLElement).closest('button, a')) return
    e.preventDefault()
    controls.start(e)
  }

  const drafts = nb.page_count - nb.published_count

  return (
    <Reorder.Item
      value={nb}
      dragListener={false}
      dragControls={controls}
      dragConstraints={boundsRef}
      dragElastic={0}
      onDragEnd={onDragEnd}
      whileDrag={{ scale: 1.01, zIndex: 10 }}
    >
      <div
        onPointerDown={handlePointerDown}
        title="Przeciągnij, aby zmienić kolejność"
        className="flex items-center gap-4 rounded-2xl border border-gray bg-white p-4 pr-5 shadow-sm select-none cursor-grab active:cursor-grabbing"
      >
        <GripVertical className="size-4 shrink-0 text-dark/30" />
        <span
          title={`Miejsce ${order} na półce`}
          className="flex size-8 shrink-0 items-center justify-center rounded-full bg-neutral border border-gray text-[13px] font-bold text-dark/70 tabular-nums"
        >
          {order}
        </span>
        <NotebookCover colorKey={nb.color_key} />
        <div className="flex min-w-0 flex-1 flex-col gap-1.5">
          <h3 className="truncate text-lg font-manrope font-semibold">{nb.name}</h3>
          <div className="flex flex-wrap items-center gap-2">
            {nb.path_ids.length === 0 ? (
              <span className="rounded-full bg-amber-50 border border-amber-200 px-2.5 py-1 text-[11px] font-semibold text-amber-800">
                Bez ścieżki
              </span>
            ) : (
              nb.path_ids.map(id => (
                <span key={id} className="rounded-full bg-neutral border border-gray px-2.5 py-1 text-[11px] font-semibold text-dark/60">
                  {pathNames.get(id) ?? 'Ścieżka'}
                </span>
              ))
            )}
            <span className="text-[12px] text-dark/50">
              {nb.published_count} {plural(nb.published_count, 'strona opublikowana', 'strony opublikowane', 'stron opublikowanych')}
              {drafts > 0 && ` · ${drafts} ${plural(drafts, 'szkic', 'szkice', 'szkiców')}`}
            </span>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => navigate(`/admin/notebooks/${nb.id}`)}
            className="flex items-center gap-2 cursor-pointer px-5 py-2.5 rounded-xl bg-dark text-white font-manrope font-medium text-sm transition-all hover:bg-dark/90 active:scale-[0.98]"
          >
            <FileText className="size-4" /> Strony
          </button>
          <button
            type="button"
            title="Ustawienia zeszytu"
            onClick={onEdit}
            className="size-10 rounded-full flex items-center justify-center text-dark/60 hover:bg-neutral cursor-pointer"
          >
            <Pencil className="size-4" />
          </button>
          <button
            type="button"
            title="Usuń zeszyt"
            onClick={onDelete}
            className="size-10 rounded-full flex items-center justify-center text-[#D15F5F] hover:bg-red-50 cursor-pointer"
          >
            <Trash2 className="size-4" />
          </button>
        </div>
      </div>
    </Reorder.Item>
  )
}
