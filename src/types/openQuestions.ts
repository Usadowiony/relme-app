// ============================================================
// Open questions & "wtedy i teraz" — types (T8.2)
// ============================================================
// A question from the library stands in (at most) two modules of a path: the
// first answer is "wtedy", the second one "teraz". Answers are private — the
// panel only ever gets the NUMBER of people who answered.

export const OPEN_QUESTION_TEXT_MIN = 3
export const OPEN_QUESTION_TEXT_MAX = 200
/** Max modules with the same question on one path (the DB blocks a third one). */
export const OPEN_QUESTION_USES_PER_PATH = 2
/** Fewer modules than this between the two uses = warning (decision 03.12.2026). */
export const OPEN_QUESTION_MIN_GAP = 8

/** Use in a live module placed in a PUBLISHED path layout. */
export type OpenQuestionPathUse = {
  path_id: string
  module_id: string
  module_title: string
  /** Position of the module on the path (1-based). */
  ord: number
  chapter_no: number
  chapter_title: string
}

export type OpenQuestionModule = { id: string; title: string }

export type OpenQuestion = {
  id: string
  text: string
  created_at: string
  updated_at: string
  /** How many people answered (never who or what). */
  people: number
  can_delete: boolean
  path_uses: OpenQuestionPathUse[]
  live_modules: OpenQuestionModule[]
  draft_modules: OpenQuestionModule[]
}
