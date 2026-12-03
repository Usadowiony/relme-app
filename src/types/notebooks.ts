// ============================================================
// Rozwój: zeszyty i strony (T8.1)
// ============================================================
// Data contract shared with the mobile app (the palette is copied 1:1 to
// relme-mobile). Decisions: relme-memory/plan-rozwoj.md.
//
// A notebook is a topic, placed on 1–3 paths (each path has its own shelf of
// 3–6 notebooks). A page is a reward for completing a module: a page may have
// several reward modules and a module may unlock several pages. A page is on
// a path when one of its modules stands in that path's PUBLISHED layout and
// its notebook is on that path; its number there follows the module order.

export const NOTEBOOK_COLOR_KEYS = ['coral', 'teal', 'blue', 'berry', 'amber', 'moss', 'plum', 'pink'] as const
export type NotebookColorKey = (typeof NOTEBOOK_COLOR_KEYS)[number]

/** Cover + darker spine edge. Same map in relme-mobile. */
export const NOTEBOOK_COLORS: Record<NotebookColorKey, { color: string; edge: string; label: string }> = {
  coral: { color: '#E27A5C', edge: '#B85C42', label: 'Koralowy' },
  teal: { color: '#22717A', edge: '#17535A', label: 'Morski' },
  blue: { color: '#4D78B0', edge: '#375A87', label: 'Niebieski' },
  berry: { color: '#B24F63', edge: '#8A3A4B', label: 'Malinowy' },
  amber: { color: '#D39A2C', edge: '#A87920', label: 'Miodowy' },
  moss: { color: '#5F8F4E', edge: '#476D3A', label: 'Mchowy' },
  plum: { color: '#7A5A9E', edge: '#5B4277', label: 'Śliwkowy' },
  pink: { color: '#D46A8C', edge: '#A8506D', label: 'Różowy' },
}

// Shelf rules (decision 02.12.2026). Only the maximum is enforced by the DB;
// the rest are warnings in "Półki ścieżek".
export const NOTEBOOKS_PER_PATH_MIN = 3
export const NOTEBOOKS_PER_PATH_MAX = 6
export const PAGES_PER_NOTEBOOK_MIN = 6
export const NOTEBOOK_NAME_MAX = 40
export const PAGE_TITLE_MAX = 120

export type Notebook = {
  id: string
  name: string
  color_key: NotebookColorKey
  position: number // one global shelf order, shared by all paths
  created_at: string
  updated_at: string
}

export type NotebookListItem = Notebook & {
  path_ids: string[]
  page_count: number
  published_count: number
}

export type NotebookSettings = {
  name: string
  color_key: NotebookColorKey
  pathIds: string[]
}

export type NotebookPage = {
  id: string
  notebook_id: string
  title: string
  body: string // RichText (shared module markup)
  is_published: boolean
  updated_at: string
  /** Reward modules: completing any of them unlocks the page. */
  module_ids: string[]
  /** How many users have unlocked the page (numbers only, never who). */
  unlock_count: number
}

export type NotebookPageInput = {
  title: string
  body: string
  is_published: boolean
  moduleIds: string[]
}

/** get_notebook_shelf_status(): counts per path (pages = reachable on that path). */
export type ShelfStatus = {
  path_id: string
  path_name: string
  notebooks: {
    id: string
    name: string
    color_key: NotebookColorKey
    pages: number
    published_pages: number
  }[]
}[]
