import { createContext, useContext } from 'react'
import type { OpenQuestion } from '../../../../../types/openQuestions'
import type { Path } from '../../../../../types/paths'

// The block config holds only question_id; the form and the timeline summary
// take the library (and the edited module) from here.

export type OpenQuestionsContextValue = {
  module: { id: string; title: string }
  /** All paths with their PUBLISHED layouts. */
  paths: Path[]
  /** Question ids in the draft of this module (one per block). */
  flowQuestionIds: string[]
  /** null = not loaded yet. */
  questions: OpenQuestion[] | null
  error: string | null
  reload: () => Promise<void>
}

export const OpenQuestionsContext = createContext<OpenQuestionsContextValue | null>(null)

export function useOpenQuestions(): OpenQuestionsContextValue {
  const value = useContext(OpenQuestionsContext)
  if (!value) throw new Error('OpenQuestionsContext is missing.')
  return value
}
