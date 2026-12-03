import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { Plus } from 'lucide-react'
import {
  createNotebook,
  deleteNotebook,
  getNotebooks,
  getShelfStatus,
  reorderNotebooks,
  setNotebooksColor,
  updateNotebook,
} from '../../../api/notebooks.api'
import { getPaths } from '../../../api/paths.api'
import {
  createOpenQuestion,
  deleteOpenQuestion,
  getOpenQuestions,
  updateOpenQuestion,
} from '../../../api/openQuestions.api'
import type { OpenQuestion } from '../../../types/openQuestions'
import { NOTEBOOK_COLOR_KEYS } from '../../../types/notebooks'
import type { NotebookListItem, NotebookSettings, ShelfStatus } from '../../../types/notebooks'
import type { Path } from '../../../types/paths'
import { ConfirmDialog } from '../../../components/ui/popups/ConfirmDialog'
import Toast from '../../../components/ui/popups/Toast'
import { plural } from '../../../utils/notebooks'
import { NotebookModal, type ColorSwap } from './components/NotebookModal'
import { NotebooksTab } from './NotebooksTab'
import { OpenQuestionModal } from './components/OpenQuestionModal'
import { OpenQuestionsTab } from './OpenQuestionsTab'
import { ShelvesTab } from './ShelvesTab'

type TabType = 'notebooks' | 'shelves' | 'questions'

const TAB_LABELS: Record<TabType, string> = {
  notebooks: 'Zeszyty',
  shelves: 'Półki ścieżek',
  questions: 'Pytania otwarte',
}

const TAB_HINTS: Record<TabType, string> = {
  notebooks: 'Zeszyty na półce w zakładce Rozwój. Strony odkrywają się za ukończone moduły.',
  shelves: 'Jak wygląda półka na każdej ścieżce i czego jej brakuje.',
  questions: 'Pytania, na które użytkownik odpowiada dwa razy, żeby zobaczyć „wtedy i teraz”.',
}

/** /admin/notebooks — Rozwój content: notebooks (shelf order) and per-path shelf status. */
export function NotebooksPage() {
  const [params, setParams] = useSearchParams()
  const tabParam = params.get('tab')
  const activeTab: TabType = tabParam === 'shelves' || tabParam === 'questions' ? tabParam : 'notebooks'

  const [notebooks, setNotebooks] = useState<NotebookListItem[]>([])
  const [paths, setPaths] = useState<Path[]>([])
  const [status, setStatus] = useState<ShelfStatus>([])
  const [questions, setQuestions] = useState<OpenQuestion[]>([])
  const [isLoading, setIsLoading] = useState(true)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [toast, setToast] = useState('')

  const [modal, setModal] = useState<{ mode: 'create' } | { mode: 'edit'; notebook: NotebookListItem } | null>(null)
  const [toDelete, setToDelete] = useState<NotebookListItem | null>(null)
  const [questionModal, setQuestionModal] = useState<{ question: OpenQuestion | null } | null>(null)
  const [questionToDelete, setQuestionToDelete] = useState<OpenQuestion | null>(null)
  const orderRef = useRef<NotebookListItem[]>([])

  const load = useCallback(async () => {
    setLoadError(null)
    try {
      const [nbs, pathList, shelf, questionList] = await Promise.all([
        getNotebooks(),
        getPaths(),
        getShelfStatus(),
        getOpenQuestions(),
      ])
      setNotebooks(nbs)
      orderRef.current = nbs
      setPaths(pathList)
      setStatus(shelf)
      setQuestions(questionList)
    } catch (err: unknown) {
      setLoadError(err instanceof Error ? err.message : 'Nie udało się pobrać zeszytów.')
    } finally {
      setIsLoading(false)
    }
  }, [])

  useEffect(() => {
    void load()
  }, [load])

  const pathCounts = useMemo(() => {
    const counts = new Map<string, number>()
    for (const nb of notebooks) for (const id of nb.path_ids) counts.set(id, (counts.get(id) ?? 0) + 1)
    return counts
  }, [notebooks])

  const modalInitial = useMemo<NotebookSettings>(() => {
    if (modal?.mode === 'edit') {
      return { name: modal.notebook.name, color_key: modal.notebook.color_key, pathIds: modal.notebook.path_ids }
    }
    // A new notebook starts with the first colour nobody has yet.
    const taken = new Set(notebooks.map(nb => nb.color_key))
    return { name: '', color_key: NOTEBOOK_COLOR_KEYS.find(k => !taken.has(k)) ?? NOTEBOOK_COLOR_KEYS[0], pathIds: [] }
  }, [modal, notebooks])

  const otherNotebooks = useMemo(
    () => notebooks.filter(nb => modal?.mode !== 'edit' || nb.id !== modal.notebook.id),
    [notebooks, modal]
  )

  const handleReorder = (next: NotebookListItem[]) => {
    orderRef.current = next
    setNotebooks(next)
  }

  const persistOrder = async () => {
    const ids = orderRef.current.map(nb => nb.id)
    try {
      await reorderNotebooks(ids)
      setStatus(await getShelfStatus())
    } catch (err: unknown) {
      setToast(err instanceof Error ? err.message : 'Nie udało się zapisać kolejności.')
      void load()
    }
  }

  const handleSubmit = async (settings: NotebookSettings, swap: ColorSwap | null) => {
    if (modal?.mode === 'edit') await updateNotebook(modal.notebook.id, modal.notebook.path_ids, settings)
    else await createNotebook(settings)
    if (swap) await setNotebooksColor(swap.notebookIds, swap.colorKey)
    setModal(null)
    await load()
  }

  const handleDelete = async () => {
    if (!toDelete) return
    await deleteNotebook(toDelete.id)
    setToDelete(null)
    await load()
  }

  const handleSubmitQuestion = async (text: string) => {
    if (questionModal?.question) await updateOpenQuestion(questionModal.question.id, text)
    else await createOpenQuestion(text)
    setQuestionModal(null)
    await load()
  }

  const handleDeleteQuestion = async () => {
    if (!questionToDelete) return
    await deleteOpenQuestion(questionToDelete.id)
    setQuestionToDelete(null)
    await load()
  }

  return (
    <>
      <Toast open={Boolean(toast)} type="error" title="Mamy problem!" message={toast} position="top" durationMs={5000} onClose={() => setToast('')} />

      <div className="w-full max-w-[1100px]">
        <div className="mb-6 flex flex-col md:flex-row md:items-end justify-between gap-6">
          <div>
            <div className="text-[11px] xl:text-[12px] font-semibold tracking-wider text-primary/90 mb-1.5 font-manrope">
              Panel Admina &gt; Rozwój &gt; {TAB_LABELS[activeTab]}
            </div>
            <h1 className="text-[36px] xl:text-[42px] font-bold text-dark font-manrope">{TAB_LABELS[activeTab]}</h1>
            <p className="mt-1 text-dark/60">{TAB_HINTS[activeTab]}</p>
          </div>

          {activeTab !== 'shelves' && (
            <button
              onClick={() => (activeTab === 'questions' ? setQuestionModal({ question: null }) : setModal({ mode: 'create' }))}
              className="bg-primary hover:bg-primary/90 text-white px-6 py-3 rounded-full font-medium text-[14px] xl:text-[15px] transition-colors flex items-center gap-2 shadow-soft cursor-pointer"
            >
              <Plus className="size-4" /> {activeTab === 'questions' ? 'Nowe pytanie' : 'Nowy zeszyt'}
            </button>
          )}
        </div>

        <div className="flex items-center gap-8 xl:gap-12 mb-10">
          {(Object.keys(TAB_LABELS) as TabType[]).map(tab => (
            <button
              key={tab}
              onClick={() => setParams(tab === 'notebooks' ? {} : { tab })}
              className={`pb-2 xl:pb-3 text-[14px] xl:text-[16px] font-medium transition-colors relative cursor-pointer ${
                activeTab === tab ? 'text-primary' : 'text-dark/50 hover:text-dark/80'
              }`}
            >
              {TAB_LABELS[tab]}
              {activeTab === tab && <div className="absolute bottom-[-1px] left-0 right-0 h-[2px] bg-primary" />}
            </button>
          ))}
        </div>

        {loadError && (
          <div className="mb-6 rounded-[16px] border border-red-200 bg-red-50 px-5 py-4 text-[14px] text-[#7A2533]">{loadError}</div>
        )}

        <div className="pb-20">
          {isLoading ? (
            <div className="flex items-center justify-center py-20">
              <div className="size-8 border-3 border-dark/20 border-t-dark rounded-full animate-spin" />
            </div>
          ) : activeTab === 'notebooks' ? (
            <NotebooksTab
              notebooks={notebooks}
              paths={paths}
              onReorder={handleReorder}
              onReorderEnd={() => void persistOrder()}
              onEdit={nb => setModal({ mode: 'edit', notebook: nb })}
              onDelete={setToDelete}
            />
          ) : activeTab === 'questions' ? (
            <OpenQuestionsTab
              questions={questions}
              paths={paths}
              onEdit={question => setQuestionModal({ question })}
              onDelete={setQuestionToDelete}
            />
          ) : (
            <ShelvesTab status={status} />
          )}
        </div>
      </div>

      <NotebookModal
        isOpen={modal !== null}
        mode={modal?.mode ?? 'create'}
        initial={modalInitial}
        paths={paths}
        pathCounts={pathCounts}
        others={otherNotebooks}
        onSubmit={handleSubmit}
        onClose={() => setModal(null)}
      />

      <OpenQuestionModal
        isOpen={questionModal !== null}
        question={questionModal?.question ?? null}
        onSubmit={handleSubmitQuestion}
        onClose={() => setQuestionModal(null)}
      />

      <ConfirmDialog
        open={questionToDelete !== null}
        tone="danger"
        title="Usunąć pytanie?"
        description={<>Pytanie <b>„{questionToDelete?.text}”</b> zniknie z biblioteki.</>}
        consequences={['Nie jest w żadnym module i nikt na nie nie odpowiedział, więc użytkownicy nic nie stracą.', 'Tej operacji nie można cofnąć.']}
        confirmLabel="Tak, usuń pytanie"
        onConfirm={handleDeleteQuestion}
        onCancel={() => setQuestionToDelete(null)}
      />

      <ConfirmDialog
        open={toDelete !== null}
        tone="danger"
        title="Usunąć zeszyt?"
        description={<>Zeszyt <b>„{toDelete?.name}”</b> zostanie trwale usunięty razem ze wszystkimi stronami.</>}
        consequences={[
          `Usuniętych zostanie ${toDelete?.page_count ?? 0} ${plural(toDelete?.page_count ?? 0, 'strona', 'strony', 'stron')} (także szkice).`,
          'Zeszyt zniknie z półek wszystkich użytkowników, również strony, które już odkryli.',
          'Tej operacji nie można cofnąć.',
        ]}
        confirmLabel="Tak, usuń zeszyt"
        onConfirm={handleDelete}
        onCancel={() => setToDelete(null)}
      />
    </>
  )
}
