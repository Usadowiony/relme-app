import { useState } from 'react'
import { AlertTriangle, Check, Info, Lock, Plus, Search } from 'lucide-react'
import type { ExerciseOpenQuestionConfig } from '../../../../../types/modules'
import { OPEN_QUESTION_TEXT_MAX, OPEN_QUESTION_TEXT_MIN, type OpenQuestion } from '../../../../../types/openQuestions'
import { createOpenQuestion } from '../../../../../api/openQuestions.api'
import { usageWithModule } from '../../../../../utils/openQuestions'
import { AsyncButton } from '../../../../../components/ui/buttons/Button'
import type { BlockFormProps } from '../fields'
import { useOpenQuestions } from './openQuestionsContext'

// The question comes from the library ("Zeszyty" → "Pytania otwarte"). Its
// text is edited only there, because it is shared by two modules.

export function OpenQuestionForm({ config, onChange, errors, readOnly }: BlockFormProps<ExerciseOpenQuestionConfig>) {
  const { module, paths, flowQuestionIds, questions, error, reload } = useOpenQuestions()
  // The question this block already had, so it does not count as "used elsewhere".
  const [ownId] = useState(config.question_id)
  const [query, setQuery] = useState('')
  const [newText, setNewText] = useState('')
  const [isCreating, setIsCreating] = useState(false)
  const [createError, setCreateError] = useState<string | null>(null)

  const selected = questions?.find(q => q.id === config.question_id) ?? null
  const usage = selected ? usageWithModule(selected, module, paths) : []

  /** Why the question cannot be picked here; null = can. */
  const blockedReason = (q: OpenQuestion): string | null => {
    const inModule = flowQuestionIds.filter(id => id === q.id).length - (q.id === ownId ? 1 : 0)
    if (inModule > 0) return 'Jest już w tym module.'
    const full = usageWithModule(q, module, paths).filter(u => u.tooMany)
    if (full.length > 0) return `Ma już dwa moduły na ścieżce: ${full.map(u => u.path.name).join(', ')}.`
    return null
  }

  const needle = query.trim().toLowerCase()
  const visible = (questions ?? []).filter(q => !needle || q.text.toLowerCase().includes(needle))

  const handleCreate = async () => {
    setIsCreating(true)
    setCreateError(null)
    try {
      const id = await createOpenQuestion(newText)
      await reload()
      setNewText('')
      onChange({ question_id: id })
    } catch (err: unknown) {
      setCreateError(err instanceof Error ? err.message : 'Nie udało się dodać pytania.')
    } finally {
      setIsCreating(false)
    }
  }

  return (
    <fieldset disabled={readOnly} className="flex min-w-0 flex-col gap-6">
      {/* What the user sees */}
      <div className="rounded-[18px] border border-dark/25 bg-[#FDFCF8] p-5">
        <div className="text-[11px] font-bold tracking-widest text-[#E2553F]">PYTANIE DLA CIEBIE</div>
        <p className={`mt-2 font-manrope text-[20px] font-bold leading-tight ${selected ? 'text-dark' : 'text-dark/35'}`}>
          {selected?.text ?? 'Wybierz pytanie z listy poniżej'}
        </p>
        <div className="mt-4 h-20 rounded-[14px] border-2 border-[#22717A]/50 bg-white px-4 py-3 text-[13px] text-dark/35">
          Tu użytkownik wpisze odpowiedź (3–1000 znaków)
        </div>
        <p className="mt-3 flex items-start gap-2 text-[12px] leading-snug text-dark/60">
          <Lock className="mt-px size-3.5 shrink-0" /> Odpowiedź widzi tylko użytkownik. W panelu zobaczysz jedynie liczbę osób.
        </p>
      </div>

      {selected && (
        <ul className="flex flex-col gap-2 text-[13px]">
          {usage.length === 0 && (
            <li className="flex items-start gap-2 text-dark/55">
              <Info className="mt-0.5 size-4 shrink-0" />
              Moduł nie stoi na żadnej opublikowanej ścieżce. Ocenimy odstęp, gdy tam trafi.
            </li>
          )}
          {usage.map(u => (
            <li key={u.path.id} className={`flex items-start gap-2 ${u.warning ? 'text-[#B26B00]' : 'text-green-700'}`}>
              {u.warning ? <AlertTriangle className="mt-0.5 size-4 shrink-0" /> : <Check className="mt-0.5 size-4 shrink-0" />}
              <span>
                <b>{u.path.name}:</b> {u.warning ?? 'dwa użycia w dobrym odstępie.'}
              </span>
            </li>
          ))}
        </ul>
      )}

      {errors.question_id && <p className="text-[12px] text-[#C03448]">{errors.question_id}</p>}

      {/* Library */}
      <div>
        <div className="mb-2 text-sm font-manrope font-medium text-dark/80">Biblioteka pytań</div>
        <div className="relative mb-3">
          <Search className="absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-dark/40" />
          <input
            type="text"
            value={query}
            onChange={e => setQuery(e.target.value)}
            placeholder="Szukaj pytania"
            className="w-full rounded-xl border border-gray bg-white py-2.5 pl-10 pr-4 text-sm focus:outline-none focus:ring-2 focus:ring-dark/20"
          />
        </div>

        {error ? (
          <div className="flex items-center justify-between gap-3 rounded-[12px] border border-red-200 bg-red-50 px-4 py-3 text-[13px] text-[#7A2533]">
            {error}
            <button type="button" onClick={() => void reload()} className="font-semibold underline cursor-pointer">Spróbuj ponownie</button>
          </div>
        ) : questions === null ? (
          <p className="text-[13px] text-dark/50">Wczytywanie…</p>
        ) : visible.length === 0 ? (
          <p className="text-[13px] text-dark/50">{needle ? 'Nie ma takiego pytania.' : 'Biblioteka jest pusta. Dodaj pierwsze pytanie poniżej.'}</p>
        ) : (
          <ul className="flex max-h-[260px] flex-col gap-1.5 overflow-y-auto custom-scrollbar pr-1">
            {visible.map(q => {
              const active = q.id === config.question_id
              const blocked = active ? null : blockedReason(q)
              return (
                <li key={q.id}>
                  <button
                    type="button"
                    disabled={blocked !== null}
                    onClick={() => onChange({ question_id: q.id })}
                    className={`flex w-full items-start gap-3 rounded-[12px] border-2 px-4 py-2.5 text-left transition-colors cursor-pointer disabled:cursor-not-allowed disabled:opacity-45 ${
                      active ? 'border-dark bg-neutral' : 'border-gray hover:border-dark/25'
                    }`}
                  >
                    <span className="flex min-w-0 flex-1 flex-col">
                      <span className="text-[14px] font-semibold text-dark">{q.text}</span>
                      <span className="text-[12px] text-dark/50">
                        {blocked ?? (q.live_modules.length > 0 ? `W modułach: ${q.live_modules.map(m => m.title).join(', ')}` : 'Jeszcze nieużyte')}
                      </span>
                    </span>
                    {active && <Check className="mt-0.5 size-4 shrink-0" />}
                  </button>
                </li>
              )
            })}
          </ul>
        )}
      </div>

      <div>
        <div className="mb-2 text-sm font-manrope font-medium text-dark/80">Nowe pytanie</div>
        <div className="flex gap-2">
          <input
            type="text"
            value={newText}
            maxLength={OPEN_QUESTION_TEXT_MAX}
            onChange={e => setNewText(e.target.value)}
            placeholder="Np. Co robisz, gdy się złościsz?"
            className="min-w-0 flex-1 rounded-xl border border-gray bg-white px-4 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-dark/20"
          />
          <AsyncButton
            variant="dark"
            onClick={() => void handleCreate()}
            isLoading={isCreating}
            disabled={newText.trim().length < OPEN_QUESTION_TEXT_MIN}
          >
            <Plus className="size-4" /> Dodaj
          </AsyncButton>
        </div>
        <p className="mt-1.5 text-[12px] text-dark/50">Pytanie od razu trafi do biblioteki i zostanie wybrane.</p>
        {createError && <p className="mt-1 text-[12px] text-[#C03448]">{createError}</p>}
      </div>
    </fieldset>
  )
}
