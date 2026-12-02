// ============================================================
// Paths & chapters — types (T7)
// ============================================================
// Data contract shared with the mobile app (copy 1:1 to relme-mobile).
//
// Every user has ONE path (assigned once from the quiz result). A path is a
// sequence of chapters; a chapter is a grid of 3 columns × `rows` rows with
// modules placed in cells. An edge `from → to` means "`to` needs `from`":
// a module unlocks when its chapter is unlocked and EVERY module with an
// edge into it is completed. A module without incoming edges is available
// from the start of its chapter. Edges always go down (from.row < to.row).
// A chapter is completed when ALL its modules are (dead ends too); only then
// the next chapter unlocks. Completion is global per module (module_progress),
// so a universal module finished elsewhere counts as done here.
//
// Draft → publish (like modules): the admin edits path_drafts.layout
// (autosave + revision lock); the app reads paths.layout (the published one).

export const PATH_LAYOUT_SCHEMA_VERSION = 1
export const PATH_COLUMNS = 3

export type PathNode = {
  id: string
  module_id: string
  row: number // 0..rows-1, top to bottom
  col: number // 0..2: left, middle, right
}

export type PathEdge = {
  from: string // node id (upper row)
  to: string // node id (lower row) — unlocked once every `from` is completed
}

export type PathChapter = {
  id: string
  title: string
  rows: number
  nodes: PathNode[]
  edges: PathEdge[]
}

export type PathLayout = {
  schema_version: typeof PATH_LAYOUT_SCHEMA_VERSION
  chapters: PathChapter[]
}

export type PathSlug = 'poznac-siebie' | 'poznac-kogos' | 'pielegnowac-relacje'

export type Path = {
  id: string
  slug: PathSlug
  name: string
  description: string | null
  position: number
  layout: PathLayout // published
  published_at: string | null
  published_by: string | null
  created_at: string
}

export type PathDraft = {
  path_id: string
  layout: PathLayout
  revision: number
  updated_by: string | null
  updated_at: string
}

// --- Module format (modules.kind) ---
// Drives the icon on the path and the badge tie-break order.
export type ModuleKind = 'lesson' | 'knowledge' | 'exercise'

export const MODULE_KINDS: ModuleKind[] = ['lesson', 'knowledge', 'exercise']

export const MODULE_KIND_LABELS: Record<ModuleKind, string> = {
  lesson: 'Lekcja',
  knowledge: 'Wiedza',
  exercise: 'Ćwiczenie',
}

export const MODULE_KIND_DESCRIPTIONS: Record<ModuleKind, string> = {
  lesson: 'Wiedza i ćwiczenia w jednym module.',
  knowledge: 'Samo przekazanie wiedzy, bez ćwiczeń.',
  exercise: 'Same ćwiczenia.',
}

/**
 * Badge tie-break (decision 01.12.2026): among equally important modules
 * (all in progress / all new) the lower number wins, then the higher and
 * more left position on the board.
 */
export const MODULE_KIND_PRIORITY: Record<ModuleKind, number> = {
  lesson: 0,
  knowledge: 1,
  exercise: 2,
}
