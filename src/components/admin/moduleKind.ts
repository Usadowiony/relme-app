import { BookMarked, GraduationCap, NotebookPen } from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import type { ModuleKind } from '../../types/paths'

// Module format icons — the same as on the path in the app
// (lesson = graduation-cap, knowledge = book-bookmark, exercise = notebook-pen).
// lucide-react 1.7 still calls book-bookmark "BookMarked".
export const MODULE_KIND_ICONS: Record<ModuleKind, LucideIcon> = {
  lesson: GraduationCap,
  knowledge: BookMarked,
  exercise: NotebookPen,
}

export const MODULE_KIND_COLORS: Record<ModuleKind, string> = {
  lesson: '#2B8AA6',
  knowledge: '#4F46E5',
  exercise: '#2D885F',
}
