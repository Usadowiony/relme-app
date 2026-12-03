import { AlertTriangle, CheckCircle2, Info, Lock, Pencil, Trash2 } from 'lucide-react'
import { Link } from 'react-router-dom'
import { OPEN_QUESTION_MIN_GAP, type OpenQuestion } from '../../../types/openQuestions'
import type { Path } from '../../../types/paths'
import { plural } from '../../../utils/notebooks'
import { draftOnlyModules, modulesOffPaths, questionUsage } from '../../../utils/openQuestions'

type Props = {
  questions: OpenQuestion[]
  paths: Path[]
  onEdit: (q: OpenQuestion) => void
  onDelete: (q: OpenQuestion) => void
}

/** "Pytania otwarte": the library and where every question stands on each path. */
export function OpenQuestionsTab({ questions, paths, onEdit, onDelete }: Props) {
  if (questions.length === 0) {
    return (
      <div className="rounded-[24px] border border-dashed border-dark/20 py-16 text-center text-dark/50">
        <p className="text-lg font-manrope">Nie ma jeszcze żadnego pytania</p>
        <p className="text-sm mt-1">Kliknij „Nowe pytanie”, a potem dodaj blok „Pytanie otwarte” w dwóch modułach ścieżki.</p>
      </div>
    )
  }

  return (
    <div className="flex flex-col gap-4">
      <p className="text-[12px] text-dark/50">
        Każde pytanie powinno stać w dwóch modułach ścieżki: pierwsza odpowiedź to „wtedy”, druga „teraz”. Najlepiej w różnych
        rozdziałach i z odstępem co najmniej {OPEN_QUESTION_MIN_GAP} modułów. Liczą się opublikowane moduły i ścieżki.
      </p>

      {questions.map(q => {
        const usage = questionUsage(q, paths)
        const offPaths = modulesOffPaths(q)
        const drafts = draftOnlyModules(q)
        return (
          <section key={q.id} className="rounded-2xl border border-gray bg-white p-5 shadow-sm">
            <div className="flex items-start gap-4">
              <div className="min-w-0 flex-1">
                <h3 className="text-lg font-manrope font-semibold">{q.text}</h3>
                <p className="mt-1 flex items-center gap-1.5 text-[12px] text-dark/50">
                  <Lock className="size-3.5" />
                  {q.people === 0
                    ? 'Nikt jeszcze nie odpowiedział'
                    : `${plural(q.people, 'Odpowiedziała', 'Odpowiedziały', 'Odpowiedziało')} ${q.people} ${plural(q.people, 'osoba', 'osoby', 'osób')} (treść jest prywatna)`}
                </p>
              </div>
              <button
                type="button"
                title="Zmień treść"
                onClick={() => onEdit(q)}
                className="size-10 shrink-0 rounded-full flex items-center justify-center text-dark/60 hover:bg-neutral cursor-pointer"
              >
                <Pencil className="size-4" />
              </button>
              <button
                type="button"
                disabled={!q.can_delete}
                title={q.can_delete ? 'Usuń pytanie' : 'Nie można usunąć: pytanie jest w module (także w starszej wersji) albo ma odpowiedzi.'}
                onClick={() => onDelete(q)}
                className="size-10 shrink-0 rounded-full flex items-center justify-center text-[#D15F5F] hover:bg-red-50 cursor-pointer disabled:opacity-30 disabled:cursor-not-allowed disabled:hover:bg-transparent"
              >
                <Trash2 className="size-4" />
              </button>
            </div>

            <div className="mt-4 flex flex-col gap-3 border-t border-gray/60 pt-4">
              {usage.length === 0 && (
                <p className="flex items-center gap-1.5 text-[13px] text-dark/50">
                  <Info className="size-4 shrink-0" /> Nie stoi jeszcze na żadnej ścieżce.
                </p>
              )}
              {usage.map(u => (
                <div key={u.path.id} className="flex flex-col gap-1.5">
                  <div className="text-[13px] font-semibold">{u.path.name}</div>
                  <ol className="flex flex-col gap-1 text-[13px] text-dark/70">
                    {u.uses.map((use, i) => (
                      <li key={use.module_id} className="flex flex-wrap items-center gap-x-2">
                        <span className="w-14 text-[11px] font-bold uppercase text-dark/40">{i === 0 ? 'Wtedy' : i === 1 ? 'Teraz' : 'Za dużo'}</span>
                        <span className="text-dark/50">Rozdział {use.chapter_no}, moduł {use.ord}:</span>
                        <Link to={`/admin/modules/${use.module_id}`} className="font-medium hover:underline">{use.module_title}</Link>
                      </li>
                    ))}
                  </ol>
                  <p className={`flex items-start gap-1.5 text-[12px] ${u.warning ? 'text-[#B26B00]' : 'text-green-700'}`}>
                    {u.warning ? <AlertTriangle className="mt-px size-3.5 shrink-0" /> : <CheckCircle2 className="mt-px size-3.5 shrink-0" />}
                    {u.warning ?? 'Wszystko gra.'}
                  </p>
                </div>
              ))}
              <ModuleNote label="Opublikowane, ale poza ścieżkami" modules={offPaths} />
              <ModuleNote label="Tylko w szkicu modułu" modules={drafts} />
            </div>
          </section>
        )
      })}
    </div>
  )
}

function ModuleNote({ label, modules }: { label: string; modules: { id: string; title: string }[] }) {
  if (modules.length === 0) return null
  return (
    <p className="text-[12px] text-dark/50">
      {label}:{' '}
      {modules.map((m, i) => (
        <span key={m.id}>
          {i > 0 && ', '}
          <Link to={`/admin/modules/${m.id}`} className="hover:underline">{m.title}</Link>
        </span>
      ))}
    </p>
  )
}
