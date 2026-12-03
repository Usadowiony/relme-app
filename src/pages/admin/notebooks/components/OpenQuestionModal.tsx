import { useEffect, useState } from 'react'
import { BaseModal } from '../../../../components/ui/popups/BaseModal'
import { AsyncButton } from '../../../../components/ui/buttons/Button'
import { ConfirmDialog } from '../../../../components/ui/popups/ConfirmDialog'
import { OPEN_QUESTION_TEXT_MAX, OPEN_QUESTION_TEXT_MIN, type OpenQuestion } from '../../../../types/openQuestions'
import { plural } from '../../../../utils/notebooks'

type Props = {
  isOpen: boolean
  /** null = new question. */
  question: OpenQuestion | null
  /** Throws → message shown in the modal. */
  onSubmit: (text: string) => Promise<void>
  onClose: () => void
}

/** Text of a library question. Changing a question somebody answered needs a confirmation. */
export function OpenQuestionModal({ isOpen, question, onSubmit, onClose }: Props) {
  const [text, setText] = useState('')
  const [isSaving, setIsSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [confirm, setConfirm] = useState(false)

  useEffect(() => {
    if (!isOpen) return
    setText(question?.text ?? '')
    setError(null)
    setConfirm(false)
  }, [isOpen, question])

  const trimmed = text.trim()
  const canSubmit = trimmed.length >= OPEN_QUESTION_TEXT_MIN && trimmed !== question?.text && !isSaving
  const people = question?.people ?? 0

  const submit = async () => {
    setIsSaving(true)
    setError(null)
    try {
      await onSubmit(trimmed)
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Nie udało się zapisać pytania.')
    } finally {
      setIsSaving(false)
    }
  }

  const handleSave = () => {
    if (!canSubmit) return
    if (people > 0) setConfirm(true)
    else void submit()
  }

  return (
    <>
      <BaseModal
        isOpen={isOpen}
        onClose={onClose}
        maxWidth="lg"
        subtitle={question ? 'Edycja pytania' : 'Nowe pytanie'}
        title={question ? 'Zmień treść pytania' : 'Dodaj pytanie do biblioteki'}
        footer={
          <>
            <AsyncButton variant="cancel" onClick={onClose} disabled={isSaving}>Anuluj</AsyncButton>
            <AsyncButton variant="dark" onClick={handleSave} isLoading={isSaving} disabled={!canSubmit}>
              {question ? 'Zapisz' : 'Dodaj pytanie'}
            </AsyncButton>
          </>
        }
      >
        <div className="flex flex-col gap-3">
          <textarea
            rows={3}
            value={text}
            maxLength={OPEN_QUESTION_TEXT_MAX}
            onChange={e => setText(e.target.value.replace(/\n/g, ' '))}
            placeholder="Np. Co robisz, gdy się złościsz?"
            className="w-full resize-none rounded-xl border border-gray bg-white px-4 py-3 text-sm focus:outline-none focus:ring-2 focus:ring-dark/20"
          />
          <div className="flex justify-between gap-4 text-[12px] text-dark/50">
            <span>Pytaj o coś, co może się zmienić z czasem. Użytkownik odpowie dwa razy.</span>
            <span className="shrink-0 tabular-nums">{text.length}/{OPEN_QUESTION_TEXT_MAX}</span>
          </div>
          {error && (
            <div className="rounded-[12px] border border-red-200 bg-red-50 px-4 py-3 text-[13px] text-[#7A2533]">{error}</div>
          )}
        </div>
      </BaseModal>

      <ConfirmDialog
        open={confirm}
        title="Zmienić pytanie, które ma odpowiedzi?"
        description={
          <>
            Na to pytanie {plural(people, 'odpowiedziała', 'odpowiedziały', 'odpowiedziało')} już <b>{people}</b>{' '}
            {plural(people, 'osoba', 'osoby', 'osób')}.
          </>
        }
        consequences={[
          'Nowa treść pokaże się od razu wszędzie, także przy starych odpowiedziach.',
          'Jeśli zmienisz sens pytania, porównanie „wtedy i teraz” przestanie pasować. Poprawiaj tylko literówki.',
        ]}
        confirmLabel="Tak, zmień treść"
        onConfirm={async () => {
          await submit()
          setConfirm(false)
        }}
        onCancel={() => setConfirm(false)}
      />
    </>
  )
}
