import { ExternalLink, Trash2 } from 'lucide-react'
import type { ModuleListItem } from '../../../../types/modules'
import { MODULE_KIND_LABELS, type PathChapter, type PathNode } from '../../../../types/paths'
import { MODULE_KIND_COLORS } from '../../../../components/admin/moduleKind'
import { ModuleKindIcon } from '../../../../components/admin/ModuleKindIcon'

type Props = {
  chapter: PathChapter
  node: PathNode
  modulesById: Map<string, ModuleListItem>
  onRemove: () => void
}

/** Details of the selected module on the grid: what unlocks it and what it unlocks. */
export function NodeInspector({ chapter, node, modulesById, onRemove }: Props) {
  const module = modulesById.get(node.module_id)
  const titleOf = (nodeId: string) => {
    const n = chapter.nodes.find(x => x.id === nodeId)
    return (n && modulesById.get(n.module_id)?.title) ?? 'Usunięty moduł'
  }
  const requires = chapter.edges.filter(e => e.to === node.id).map(e => titleOf(e.from))
  const unlocks = chapter.edges.filter(e => e.from === node.id).map(e => titleOf(e.to))
  const color = module ? MODULE_KIND_COLORS[module.kind] : '#C03448'

  return (
    <div className="rounded-[20px] bg-white border border-gray shadow-sm p-4 flex flex-col gap-4">
      <div className="text-[10px] font-bold tracking-widest uppercase text-dark/50">Zaznaczony moduł</div>

      <div className="flex items-start gap-3">
        <span
          className="flex size-10 shrink-0 items-center justify-center rounded-full"
          style={{ backgroundColor: `${color}1A`, color }}
        >
          {module && <ModuleKindIcon kind={module.kind} className="size-5" />}
        </span>
        <div className="min-w-0">
          <div className="text-[14px] font-semibold leading-snug text-dark">{module?.title ?? 'Usunięty moduł'}</div>
          {module && (
            <div className="text-[12px] text-dark/50">
              {MODULE_KIND_LABELS[module.kind]} · {module.live_version_id ? 'opublikowany' : <span className="font-semibold text-[#B26B00]">nieopublikowany</span>}
            </div>
          )}
        </div>
      </div>

      <InfoBlock label="Odblokowuje się">
        {requires.length === 0 ? (
          <span>Od razu po odblokowaniu rozdziału.</span>
        ) : (
          <>
            <span>Po ukończeniu {requires.length > 1 ? 'wszystkich' : ''}:</span>
            <ul className="mt-1 list-disc pl-4">
              {requires.map((t, i) => <li key={i}>{t}</li>)}
            </ul>
          </>
        )}
      </InfoBlock>

      <InfoBlock label="Po ukończeniu odblokowuje">
        {unlocks.length === 0 ? (
          <span>Nic – ślepy zaułek (ale trzeba go ukończyć, żeby zamknąć rozdział).</span>
        ) : (
          <ul className="list-disc pl-4">
            {unlocks.map((t, i) => <li key={i}>{t}</li>)}
          </ul>
        )}
      </InfoBlock>

      <p className="text-[11px] leading-snug text-dark/45">
        Łączenie: przeciągnij niebieską kropkę pod modułem na inny moduł. Ta sama operacja na połączonych modułach je rozłącza.
      </p>

      <div className="flex flex-wrap gap-2">
        {module && (
          <a
            href={`/admin/modules/${module.id}`}
            target="_blank"
            rel="noreferrer"
            className="flex items-center gap-1.5 rounded-full border border-dark/15 px-3 py-1.5 text-[12px] font-semibold text-dark/70 hover:bg-neutral"
          >
            <ExternalLink className="size-3.5" /> Otwórz moduł
          </a>
        )}
        <button
          type="button"
          onClick={onRemove}
          className="flex items-center gap-1.5 rounded-full bg-red-50 px-3 py-1.5 text-[12px] font-semibold text-red-600 hover:bg-red-100 cursor-pointer"
        >
          <Trash2 className="size-3.5" /> Usuń z rozdziału
        </button>
      </div>
    </div>
  )
}

function InfoBlock({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <div className="mb-1 text-[11px] font-bold uppercase tracking-wider text-dark/45">{label}</div>
      <div className="text-[13px] leading-snug text-dark/80">{children}</div>
    </div>
  )
}
