import { useEffect, useRef, useState } from 'react'
import type { DragEvent, PointerEvent as ReactPointerEvent } from 'react'
import { ArrowDownToLine, CircleAlert, Plus, Trash2, X } from 'lucide-react'
import type { ModuleListItem } from '../../../../types/modules'
import { PATH_COLUMNS, type PathChapter, type PathNode } from '../../../../types/paths'
import { entryNodeIds, nodeAt } from '../../../../utils/pathLayout'
import { MODULE_KIND_COLORS } from '../../../../components/admin/moduleKind'
import { ModuleKindIcon } from '../../../../components/admin/ModuleKindIcon'
import type { EdgeToggleResult } from '../hooks/usePathLayout'

// Canvas geometry (px). The grid mirrors the app: 3 columns, any number of rows.
const COL_W = 124
const ROW_H = 128
const NODE = 60
const NODE_TOP = 16
const CANVAS_W = COL_W * PATH_COLUMNS

/** dataTransfer types (custom MIME, so drops from elsewhere are ignored). */
export const DND_MODULE = 'application/x-relme-module'
const DND_NODE = 'application/x-relme-node'

const center = (n: Pick<PathNode, 'row' | 'col'>) => ({
  x: n.col * COL_W + COL_W / 2,
  y: n.row * ROW_H + NODE_TOP + NODE / 2,
})

type Props = {
  chapter: PathChapter
  modulesById: Map<string, ModuleListItem>
  selectedNodeId: string | null
  issueNodeIds: Set<string>
  onSelectNode: (nodeId: string | null) => void
  onDropModule: (moduleId: string, row: number, col: number) => void
  onMoveNode: (nodeId: string, row: number, col: number) => void
  onToggleEdge: (aId: string, bId: string) => EdgeToggleResult | null
  onRemoveEdge: (from: string, to: string) => void
  onInsertRow: (row: number) => void
  onRemoveRow: (row: number) => void
  onNotify: (message: string) => void
}

type Connecting = { fromId: string; x: number; y: number }

export function ChapterCanvas({
  chapter,
  modulesById,
  selectedNodeId,
  issueNodeIds,
  onSelectNode,
  onDropModule,
  onMoveNode,
  onToggleEdge,
  onRemoveEdge,
  onInsertRow,
  onRemoveRow,
  onNotify,
}: Props) {
  const canvasRef = useRef<HTMLDivElement>(null)
  const [dropTarget, setDropTarget] = useState<string | null>(null) // "row:col"
  const [connecting, setConnecting] = useState<Connecting | null>(null)
  const [hoveredEdge, setHoveredEdge] = useState<string | null>(null)

  const nodesById = new Map(chapter.nodes.map(n => [n.id, n]))
  const entries = entryNodeIds(chapter)
  const height = chapter.rows * ROW_H

  // --- Connecting: drag from a node's handle to another node ---
  useEffect(() => {
    if (!connecting) return
    const fromId = connecting.fromId

    const toLocal = (e: PointerEvent) => {
      const rect = canvasRef.current?.getBoundingClientRect()
      return rect ? { x: e.clientX - rect.left, y: e.clientY - rect.top } : { x: 0, y: 0 }
    }
    const handleMove = (e: PointerEvent) => setConnecting({ fromId, ...toLocal(e) })
    const handleUp = (e: PointerEvent) => {
      setConnecting(null)
      const target = document.elementFromPoint(e.clientX, e.clientY)?.closest<HTMLElement>('[data-node-id]')
      const toId = target?.dataset.nodeId
      if (!toId || toId === fromId) return
      const result = onToggleEdge(fromId, toId)
      if (result === 'same-row') onNotify('Połączenie musi prowadzić w dół – te moduły leżą w tym samym rzędzie.')
      if (result === 'removed') onNotify('Usunięto połączenie.')
    }

    window.addEventListener('pointermove', handleMove)
    window.addEventListener('pointerup', handleUp, { once: true })
    return () => {
      window.removeEventListener('pointermove', handleMove)
      window.removeEventListener('pointerup', handleUp)
    }
  }, [connecting?.fromId]) // eslint-disable-line react-hooks/exhaustive-deps -- restart only when a new drag starts

  const startConnecting = (e: ReactPointerEvent, node: PathNode) => {
    e.preventDefault()
    e.stopPropagation()
    const c = center(node)
    setConnecting({ fromId: node.id, x: c.x, y: c.y + NODE / 2 })
  }

  // --- Drag & drop (module from the library, or a node moved within the grid) ---
  const acceptsDrop = (e: DragEvent) =>
    e.dataTransfer.types.includes(DND_MODULE) || e.dataTransfer.types.includes(DND_NODE)

  const handleDragOver = (e: DragEvent, row: number, col: number) => {
    if (!acceptsDrop(e)) return
    e.preventDefault()
    e.dataTransfer.dropEffect = 'move'
    setDropTarget(`${row}:${col}`)
  }

  const handleDrop = (e: DragEvent, row: number, col: number) => {
    e.preventDefault()
    setDropTarget(null)
    const nodeId = e.dataTransfer.getData(DND_NODE)
    if (nodeId) {
      onMoveNode(nodeId, row, col)
      return
    }
    const moduleId = e.dataTransfer.getData(DND_MODULE)
    if (!moduleId) return
    if (nodeAt(chapter, row, col)) {
      onNotify('To pole jest zajęte – upuść moduł na puste pole.')
      return
    }
    onDropModule(moduleId, row, col)
  }

  const cells = []
  for (let row = 0; row < chapter.rows; row++) {
    for (let col = 0; col < PATH_COLUMNS; col++) {
      const key = `${row}:${col}`
      const occupied = nodeAt(chapter, row, col) !== undefined
      const isTarget = dropTarget === key
      cells.push(
        <div
          key={key}
          className="absolute"
          style={{ left: col * COL_W, top: row * ROW_H, width: COL_W, height: ROW_H }}
          onDragOver={e => handleDragOver(e, row, col)}
          onDragLeave={() => setDropTarget(t => (t === key ? null : t))}
          onDrop={e => handleDrop(e, row, col)}
          onClick={() => onSelectNode(null)}
        >
          {!occupied && (
            <div
              className={`absolute rounded-full border-2 border-dashed transition-colors ${
                isTarget ? 'border-[#2B8AA6] bg-[#2B8AA6]/10' : 'border-dark/10'
              }`}
              style={{ left: (COL_W - NODE) / 2, top: NODE_TOP, width: NODE, height: NODE }}
            />
          )}
          {occupied && isTarget && (
            <div
              className="absolute rounded-full ring-4 ring-[#2B8AA6]/30"
              style={{ left: (COL_W - NODE) / 2, top: NODE_TOP, width: NODE, height: NODE }}
            />
          )}
        </div>
      )
    }
  }

  return (
    <div className="flex gap-3">
      {/* Row controls */}
      <div className="flex flex-col pt-0" style={{ height }}>
        {Array.from({ length: chapter.rows }, (_, row) => {
          const empty = !chapter.nodes.some(n => n.row === row)
          return (
            <div key={row} className="group flex flex-col items-center justify-start gap-1 pt-6" style={{ height: ROW_H }}>
              <span className="text-[10px] font-bold uppercase tracking-widest text-dark/40">{row + 1}</span>
              <button
                type="button"
                title="Wstaw pusty rząd nad tym"
                onClick={() => onInsertRow(row)}
                className="size-7 rounded-full flex items-center justify-center text-dark/40 opacity-0 group-hover:opacity-100 hover:bg-neutral hover:text-dark cursor-pointer"
              >
                <ArrowDownToLine className="size-3.5 rotate-180" />
              </button>
              <button
                type="button"
                title={empty ? 'Usuń pusty rząd' : 'Rząd zawiera moduły – najpierw je przenieś lub usuń'}
                disabled={!empty || chapter.rows <= 1}
                onClick={() => onRemoveRow(row)}
                className="size-7 rounded-full flex items-center justify-center text-[#D15F5F] opacity-0 group-hover:opacity-100 hover:bg-red-50 disabled:text-dark/20 disabled:hover:bg-transparent cursor-pointer disabled:cursor-not-allowed"
              >
                <Trash2 className="size-3.5" />
              </button>
            </div>
          )
        })}
      </div>

      <div className="flex flex-col items-center">
        <div
          ref={canvasRef}
          className="relative rounded-[20px] bg-[#FBFAF7]"
          style={{
            width: CANVAS_W,
            height,
            backgroundImage:
              'linear-gradient(rgba(38,56,80,0.05) 1px, transparent 1px), linear-gradient(90deg, rgba(38,56,80,0.05) 1px, transparent 1px)',
            backgroundSize: '24px 24px',
          }}
        >
          {cells}

          {/* Connections */}
          <svg className="pointer-events-none absolute inset-0" width={CANVAS_W} height={height}>
            <defs>
              <marker id={`arrow-${chapter.id}`} viewBox="0 0 10 10" refX="8" refY="5" markerWidth="5" markerHeight="5" orient="auto-start-reverse">
                <path d="M 0 0 L 10 5 L 0 10 z" fill="#7A8590" />
              </marker>
            </defs>
            {chapter.edges.map(edge => {
              const from = nodesById.get(edge.from)
              const to = nodesById.get(edge.to)
              if (!from || !to) return null
              const a = center(from)
              const b = center(to)
              const len = Math.hypot(b.x - a.x, b.y - a.y) || 1
              const trim = NODE / 2 + 6
              const ux = (b.x - a.x) / len
              const uy = (b.y - a.y) / len
              const key = `${edge.from}>${edge.to}`
              const active = selectedNodeId === edge.from || selectedNodeId === edge.to || hoveredEdge === key
              return (
                <g key={key}>
                  <line
                    x1={a.x + ux * trim}
                    y1={a.y + uy * trim}
                    x2={b.x - ux * trim}
                    y2={b.y - uy * trim}
                    stroke={active ? '#2B8AA6' : '#A7AEB7'}
                    strokeWidth={3}
                    strokeDasharray={active ? undefined : '6 6'}
                    strokeLinecap="round"
                    markerEnd={`url(#arrow-${chapter.id})`}
                  />
                  {/* wide invisible hit area */}
                  <line
                    x1={a.x + ux * trim}
                    y1={a.y + uy * trim}
                    x2={b.x - ux * trim}
                    y2={b.y - uy * trim}
                    stroke="transparent"
                    strokeWidth={16}
                    className="pointer-events-auto cursor-pointer"
                    onMouseEnter={() => setHoveredEdge(key)}
                    onMouseLeave={() => setHoveredEdge(h => (h === key ? null : h))}
                  />
                </g>
              )
            })}
            {connecting && (() => {
              const from = nodesById.get(connecting.fromId)
              if (!from) return null
              const a = center(from)
              return (
                <line x1={a.x} y1={a.y + NODE / 2} x2={connecting.x} y2={connecting.y} stroke="#2B8AA6" strokeWidth={3} strokeDasharray="4 6" strokeLinecap="round" />
              )
            })()}
          </svg>

          {/* Remove button at the middle of the hovered connection */}
          {chapter.edges.map(edge => {
            const key = `${edge.from}>${edge.to}`
            if (hoveredEdge !== key) return null
            const from = nodesById.get(edge.from)
            const to = nodesById.get(edge.to)
            if (!from || !to) return null
            const a = center(from)
            const b = center(to)
            return (
              <button
                key={key}
                type="button"
                title="Usuń połączenie"
                onMouseEnter={() => setHoveredEdge(key)}
                onMouseLeave={() => setHoveredEdge(null)}
                onClick={() => {
                  onRemoveEdge(edge.from, edge.to)
                  setHoveredEdge(null)
                }}
                className="absolute z-20 flex size-6 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full bg-white text-[#C03448] shadow-md ring-1 ring-red-200 hover:bg-red-50 cursor-pointer"
                style={{ left: (a.x + b.x) / 2, top: (a.y + b.y) / 2 }}
              >
                <X className="size-3.5" />
              </button>
            )
          })}

          {/* Modules */}
          {chapter.nodes.map(node => {
            const module = modulesById.get(node.module_id)
            const c = center(node)
            const kind = module?.kind ?? 'lesson'
            const color = module ? MODULE_KIND_COLORS[kind] : '#C03448'
            const selected = selectedNodeId === node.id
            const hasIssue = issueNodeIds.has(node.id)
            return (
              <div
                key={node.id}
                className="absolute z-10 flex flex-col items-center"
                style={{ left: c.x - COL_W / 2, top: c.y - NODE / 2, width: COL_W }}
                onDragOver={e => handleDragOver(e, node.row, node.col)}
                onDrop={e => handleDrop(e, node.row, node.col)}
              >
                <div
                  data-node-id={node.id}
                  draggable
                  onDragStart={e => {
                    e.dataTransfer.setData(DND_NODE, node.id)
                    e.dataTransfer.effectAllowed = 'move'
                    onSelectNode(node.id)
                  }}
                  onDragEnd={() => setDropTarget(null)}
                  onClick={e => {
                    e.stopPropagation()
                    onSelectNode(selected ? null : node.id)
                  }}
                  title={module ? `${module.title} – przeciągnij, aby przenieść` : 'Moduł został usunięty'}
                  className={`relative flex items-center justify-center rounded-full bg-white cursor-grab active:cursor-grabbing transition-shadow ${
                    selected ? 'ring-4' : ''
                  }`}
                  style={{
                    width: NODE,
                    height: NODE,
                    border: `3px solid ${hasIssue ? '#C03448' : color}`,
                    color,
                    boxShadow: `0 4px 0 ${hasIssue ? '#C03448' : color}55`,
                    ['--tw-ring-color' as string]: `${color}40`,
                  }}
                >
                  {module ? <ModuleKindIcon kind={kind} className="size-6" /> : <CircleAlert className="size-6" />}
                  {entries.has(node.id) && (
                    <span className="absolute -top-2 -left-3 rounded-full bg-[#E1EFF3] px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wide text-[#226C81]">
                      start
                    </span>
                  )}
                  {module && !module.live_version_id && (
                    <span title="Moduł nie jest opublikowany" className="absolute -top-1 -right-1 size-3.5 rounded-full border-2 border-white bg-[#D9822B]" />
                  )}
                </div>

                {/* Connection handle */}
                <div
                  title="Przeciągnij do modułu poniżej lub powyżej, aby połączyć (ponownie – aby rozłączyć)"
                  onPointerDown={e => startConnecting(e, node)}
                  className={`-mt-1 size-3.5 rounded-full border-2 border-white bg-[#2B8AA6] shadow cursor-crosshair transition-opacity ${
                    selected || connecting ? 'opacity-100' : 'opacity-40 hover:opacity-100'
                  }`}
                />

                <span className="mt-1 line-clamp-2 px-1 text-center text-[11px] font-semibold leading-tight text-dark/80">
                  {module?.title ?? 'Usunięty moduł'}
                </span>
              </div>
            )
          })}
        </div>

        <button
          type="button"
          onClick={() => onInsertRow(chapter.rows)}
          className="mt-4 flex items-center gap-2 rounded-full border border-dashed border-dark/25 px-4 py-2 text-[12px] font-semibold text-dark/60 hover:border-dark/50 hover:text-dark cursor-pointer"
        >
          <Plus className="size-4" /> Dodaj rząd
        </button>
      </div>
    </div>
  )
}
