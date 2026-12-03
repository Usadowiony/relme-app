import {
  OPEN_QUESTION_MIN_GAP,
  OPEN_QUESTION_USES_PER_PATH,
  type OpenQuestion,
  type OpenQuestionPathUse,
} from '../types/openQuestions'
import type { Path } from '../types/paths'
import { modulePositions, plural } from './notebooks'

// ============================================================
// Open questions: where they stand and what may be wrong (T8.2)
// ============================================================

export type PathUsage = {
  path: Path
  uses: OpenQuestionPathUse[]
  /** null = fine. */
  warning: string | null
  /** More uses than allowed (the DB will refuse to publish). */
  tooMany: boolean
}

function usageWarning(uses: OpenQuestionPathUse[]): string | null {
  if (uses.length > OPEN_QUESTION_USES_PER_PATH) return 'Pytanie jest tu za dużo razy. Dozwolone są dwa moduły.'
  if (uses.length < OPEN_QUESTION_USES_PER_PATH) return 'Brakuje drugiego użycia. Bez niego porównanie się nie pokaże.'
  const [first, second] = uses
  if (first.chapter_no === second.chapter_no) return 'Oba użycia są w tym samym rozdziale. To może być za wcześnie na porównanie.'
  const between = second.ord - first.ord - 1
  if (between < OPEN_QUESTION_MIN_GAP) {
    return `Między użyciami ${plural(between, 'jest', 'są', 'jest')} ${between} ${plural(between, 'moduł', 'moduły', 'modułów')}. Zalecane co najmniej ${OPEN_QUESTION_MIN_GAP}.`
  }
  return null
}

function groupByPath(uses: OpenQuestionPathUse[], paths: Path[]): PathUsage[] {
  return paths.flatMap(path => {
    const own = uses.filter(u => u.path_id === path.id).sort((a, b) => a.ord - b.ord)
    if (own.length === 0) return []
    return [{ path, uses: own, warning: usageWarning(own), tooMany: own.length > OPEN_QUESTION_USES_PER_PATH }]
  })
}

/** Uses on every path as they are now (published modules and layouts). */
export function questionUsage(question: OpenQuestion, paths: Path[]): PathUsage[] {
  return groupByPath(question.path_uses, paths)
}

/** Where a module stands in the published layouts. */
function moduleSpots(module: { id: string; title: string }, paths: Path[]): OpenQuestionPathUse[] {
  return paths.flatMap(path => {
    const ord = modulePositions(path.layout).get(module.id)
    const index = path.layout.chapters.findIndex(ch => ch.nodes.some(n => n.module_id === module.id))
    if (ord === undefined || index < 0) return []
    return [{
      path_id: path.id,
      module_id: module.id,
      module_title: module.title,
      ord,
      chapter_no: index + 1,
      chapter_title: path.layout.chapters[index].title,
    }]
  })
}

/** Uses after putting the question into this module (only paths the module stands on). */
export function usageWithModule(question: OpenQuestion, module: { id: string; title: string }, paths: Path[]): PathUsage[] {
  const spots = moduleSpots(module, paths)
  const others = question.path_uses.filter(u => u.module_id !== module.id)
  return groupByPath([...others, ...spots], paths.filter(p => spots.some(s => s.path_id === p.id)))
}

/** Published modules with the question that stand on no published path. */
export function modulesOffPaths(question: OpenQuestion) {
  return question.live_modules.filter(m => !question.path_uses.some(u => u.module_id === m.id))
}

/** Modules where the question is only in the draft. */
export function draftOnlyModules(question: OpenQuestion) {
  return question.draft_modules.filter(m => !question.live_modules.some(l => l.id === m.id))
}
