import type { ModuleListItem } from '../types/modules'
import {
  PATH_LAYOUT_SCHEMA_VERSION,
  type PathChapter,
  type PathEdge,
  type PathLayout,
  type PathNode,
} from '../types/paths'

// ============================================================
// Path layout — pure helpers for the path editor (T7).
// The DB re-validates on publish (validate_path_layout); this mirror only
// gives the admin readable messages before clicking "Opublikuj".
// ============================================================

export const DEFAULT_CHAPTER_ROWS = 3

export function emptyLayout(): PathLayout {
  return { schema_version: PATH_LAYOUT_SCHEMA_VERSION, chapters: [] }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function toInt(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? Math.trunc(value) : fallback
}

/** Reads a layout from the DB defensively (unknown fields dropped, bad entries skipped). */
export function normalizeLayout(raw: unknown): PathLayout {
  if (!isRecord(raw) || !Array.isArray(raw.chapters)) return emptyLayout()

  const chapters: PathChapter[] = raw.chapters.filter(isRecord).map(ch => {
    const nodes: PathNode[] = (Array.isArray(ch.nodes) ? ch.nodes : []).filter(isRecord).flatMap(n =>
      typeof n.id === 'string' && typeof n.module_id === 'string'
        ? [{ id: n.id, module_id: n.module_id, row: toInt(n.row, 0), col: toInt(n.col, 0) }]
        : []
    )
    const nodeIds = new Set(nodes.map(n => n.id))
    const edges: PathEdge[] = (Array.isArray(ch.edges) ? ch.edges : []).filter(isRecord).flatMap(e =>
      typeof e.from === 'string' && typeof e.to === 'string' && nodeIds.has(e.from) && nodeIds.has(e.to)
        ? [{ from: e.from, to: e.to }]
        : []
    )
    const maxRow = nodes.reduce((max, n) => Math.max(max, n.row), -1)
    return {
      id: typeof ch.id === 'string' ? ch.id : crypto.randomUUID(),
      title: typeof ch.title === 'string' ? ch.title : '',
      rows: Math.max(toInt(ch.rows, DEFAULT_CHAPTER_ROWS), maxRow + 1, 1),
      nodes,
      edges,
    }
  })

  return { schema_version: PATH_LAYOUT_SCHEMA_VERSION, chapters }
}

/** Deep equality of two layouts (draft vs published). */
export function layoutsEqual(a: PathLayout, b: PathLayout): boolean {
  return JSON.stringify(canonical(a)) === JSON.stringify(canonical(b))
}

/** Order-insensitive form for comparison: nodes/edges sorted (their order carries no meaning). */
function canonical(layout: PathLayout) {
  return layout.chapters.map(ch => ({
    id: ch.id,
    title: ch.title,
    rows: ch.rows,
    nodes: [...ch.nodes]
      .sort((x, y) => x.id.localeCompare(y.id))
      .map(n => [n.id, n.module_id, n.row, n.col]),
    edges: ch.edges.map(e => `${e.from}>${e.to}`).sort(),
  }))
}

export function createChapter(title = ''): PathChapter {
  return { id: crypto.randomUUID(), title, rows: DEFAULT_CHAPTER_ROWS, nodes: [], edges: [] }
}

export function nodeAt(chapter: PathChapter, row: number, col: number): PathNode | undefined {
  return chapter.nodes.find(n => n.row === row && n.col === col)
}

/** Module ids used anywhere on the path (a module may appear on a path only once). */
export function usedModuleIds(layout: PathLayout): Set<string> {
  return new Set(layout.chapters.flatMap(ch => ch.nodes.map(n => n.module_id)))
}

/** Edges whose direction became invalid (same row or upward) after a move. */
export function dropInvalidEdges(chapter: PathChapter): PathEdge[] {
  const byId = new Map(chapter.nodes.map(n => [n.id, n]))
  return chapter.edges.filter(e => {
    const from = byId.get(e.from)
    const to = byId.get(e.to)
    return from !== undefined && to !== undefined && from.row < to.row
  })
}

/** May `moduleId` be placed on the path `pathId`? (no allowed paths = universal) */
export function isModuleAllowedOnPath(module: Pick<ModuleListItem, 'path_ids'>, pathId: string): boolean {
  return module.path_ids.length === 0 || module.path_ids.includes(pathId)
}

// --- Validation (mirror of validate_path_layout in the DB) ---

export type PathIssue = {
  chapterId: string | null
  nodeId?: string
  message: string
}

export function validateLayout(
  layout: PathLayout,
  pathId: string,
  modulesById: Map<string, Pick<ModuleListItem, 'title' | 'live_version_id' | 'path_ids'>>
): PathIssue[] {
  const issues: PathIssue[] = []
  if (layout.chapters.length === 0) {
    issues.push({ chapterId: null, message: 'Ścieżka musi mieć co najmniej jeden rozdział.' })
  }

  const seenModules = new Map<string, string>() // module id → chapter title

  layout.chapters.forEach((ch, index) => {
    const label = ch.title.trim() ? `„${ch.title.trim()}”` : `${index + 1}`
    if (!ch.title.trim()) {
      issues.push({ chapterId: ch.id, message: `Rozdział ${index + 1} nie ma nazwy.` })
    }
    if (ch.nodes.length === 0) {
      issues.push({ chapterId: ch.id, message: `Rozdział ${label} nie ma żadnego modułu.` })
    }

    for (const node of ch.nodes) {
      const module = modulesById.get(node.module_id)
      if (!module) {
        issues.push({ chapterId: ch.id, nodeId: node.id, message: `Rozdział ${label}: moduł został usunięty.` })
        continue
      }
      if (!module.live_version_id) {
        issues.push({ chapterId: ch.id, nodeId: node.id, message: `Moduł „${module.title}” nie jest opublikowany.` })
      }
      if (!isModuleAllowedOnPath(module, pathId)) {
        issues.push({ chapterId: ch.id, nodeId: node.id, message: `Moduł „${module.title}” nie jest przypisany do tej ścieżki.` })
      }
      const firstChapter = seenModules.get(node.module_id)
      if (firstChapter !== undefined) {
        issues.push({ chapterId: ch.id, nodeId: node.id, message: `Moduł „${module.title}” występuje na ścieżce więcej niż raz.` })
      } else {
        seenModules.set(node.module_id, ch.title)
      }
    }

    if (dropInvalidEdges(ch).length !== ch.edges.length) {
      issues.push({ chapterId: ch.id, message: `Rozdział ${label}: połączenie musi prowadzić w dół.` })
    }
  })

  return issues
}

// --- Unlock preview (same rules as the app) ---

/** Nodes that are available from the start of the chapter (no incoming edge). */
export function entryNodeIds(chapter: PathChapter): Set<string> {
  const withIncoming = new Set(chapter.edges.map(e => e.to))
  return new Set(chapter.nodes.filter(n => !withIncoming.has(n.id)).map(n => n.id))
}
