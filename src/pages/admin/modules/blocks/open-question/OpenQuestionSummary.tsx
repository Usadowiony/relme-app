import type { ExerciseOpenQuestionConfig } from '../../../../../types/modules'
import { useOpenQuestions } from './openQuestionsContext'

export function OpenQuestionSummary({ config, color }: { config: ExerciseOpenQuestionConfig; color: string }) {
  const { questions } = useOpenQuestions()
  const question = questions?.find(q => q.id === config.question_id)
  const text = question
    ? question.text
    : !config.question_id
      ? 'nie wybrano'
      : questions === null
        ? 'wczytywanie…'
        : 'usunięte z biblioteki, wybierz inne'

  return (
    <p className="text-[13px] leading-snug text-dark">
      <span className="font-medium" style={{ color }}>Pytanie: </span>
      {text}
    </p>
  )
}
