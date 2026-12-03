import type { Path, PathLayout } from '../types/paths'
import {
  NOTEBOOKS_PER_PATH_MIN,
  PAGES_PER_NOTEBOOK_MIN,
  type NotebookPage,
  type ShelfStatus,
} from '../types/notebooks'

// ============================================================
// Rozwój: page numbers and shelf warnings (T8.1)
// Same order as the DB (path_module_positions): chapters in order, then
// row, then column. Computed here so the editor can preview a page's number
// before it is saved.
// ============================================================

/** module id → position (1-based) in the layout. */
export function modulePositions(layout: PathLayout): Map<string, number> {
  const out = new Map<string, number>()
  let ord = 0
  for (const chapter of layout.chapters) {
    const nodes = [...chapter.nodes].sort((a, b) => a.row - b.row || a.col - b.col)
    for (const node of nodes) out.set(node.module_id, ++ord)
  }
  return out
}

/** Paths whose PUBLISHED layout contains the module. */
export function pathsWithModule(moduleId: string, paths: Path[]): Path[] {
  return paths.filter(p => modulePositions(p.layout).has(moduleId))
}

export type PagePlacement = { pathId: string; pathName: string; no: number; total: number }

type PageLike = Pick<NotebookPage, 'id' | 'module_ids'>

/**
 * Number of every page on each path of its notebook (drafts included, so the
 * admin sees the target place). A page without a module on a path is not there.
 * Ties (same first module) are broken by page id, like the app does.
 */
export function pagePlacements(pages: PageLike[], notebookPathIds: string[], paths: Path[]): Map<string, PagePlacement[]> {
  const out = new Map<string, PagePlacement[]>(pages.map(p => [p.id, []]))
  for (const path of paths) {
    if (!notebookPathIds.includes(path.id)) continue
    const positions = modulePositions(path.layout)
    const ranked = pages
      .map(page => {
        const ords = page.module_ids.map(id => positions.get(id)).filter((o): o is number => o !== undefined)
        return { id: page.id, ord: ords.length ? Math.min(...ords) : null }
      })
      .filter((p): p is { id: string; ord: number } => p.ord !== null)
      .sort((a, b) => a.ord - b.ord || a.id.localeCompare(b.id))
    ranked.forEach((p, i) =>
      out.get(p.id)?.push({ pathId: path.id, pathName: path.name, no: i + 1, total: ranked.length })
    )
  }
  return out
}

// --- "Półki ścieżek" ---

export type ShelfIssue = { level: 'warning' | 'info'; text: string }

export function shelfIssues(shelf: ShelfStatus[number]): ShelfIssue[] {
  const issues: ShelfIssue[] = []
  const count = shelf.notebooks.length
  if (count === 0) issues.push({ level: 'warning', text: 'Półka jest pusta: użytkownicy tej ścieżki nie zobaczą żadnego zeszytu.' })
  else if (count < NOTEBOOKS_PER_PATH_MIN)
    issues.push({ level: 'warning', text: `Za mało zeszytów: ${count} z co najmniej ${NOTEBOOKS_PER_PATH_MIN}.` })
  return issues
}

export function notebookIssues(nb: ShelfStatus[number]['notebooks'][number]): ShelfIssue[] {
  const issues: ShelfIssue[] = []
  if (nb.published_pages === 0)
    issues.push({ level: 'warning', text: 'Brak opublikowanych stron na tej ścieżce: zeszyt jest ukryty.' })
  else if (nb.published_pages < PAGES_PER_NOTEBOOK_MIN)
    issues.push({ level: 'warning', text: `Za mało stron: ${nb.published_pages} z co najmniej ${PAGES_PER_NOTEBOOK_MIN}.` })
  const drafts = nb.pages - nb.published_pages
  if (drafts > 0) issues.push({ level: 'info', text: `${drafts} ${plural(drafts, 'szkic', 'szkice', 'szkiców')} czeka na publikację.` })
  return issues
}

export function plural(n: number, one: string, few: string, many: string): string {
  if (n === 1) return one
  const d = n % 10
  const t = n % 100
  return d >= 2 && d <= 4 && (t < 12 || t > 14) ? few : many
}
