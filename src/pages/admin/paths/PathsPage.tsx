import { useMemo, useState } from 'react'
import { useLoaderData, useNavigate } from 'react-router-dom'
import { ChevronRight, CircleAlert, Plus, RotateCcw, Send } from 'lucide-react'
import type { PathEditorData } from '../../../api/paths.api'
import { discardPathDraft, publishPath } from '../../../api/paths.api'
import type { PathChapter } from '../../../types/paths'
import { layoutsEqual, validateLayout } from '../../../utils/pathLayout'
import { ConfirmDialog } from '../../../components/ui/popups/ConfirmDialog'
import { Toast } from '../../../components/ui/popups/Toast'
import { DraftConflictNotice, SaveIndicator } from '../../../components/admin/DraftStatus'
import { SegmentedControl } from '../../../components/ui/buttons/SegmentedControl'
import { usePathLayout } from './hooks/usePathLayout'
import { usePathAutosave } from './hooks/usePathAutosave'
import { ChapterList } from './components/ChapterList'
import { ChapterCanvas } from './components/ChapterCanvas'
import { ModulePalette } from './components/ModulePalette'
import { NodeInspector } from './components/NodeInspector'

type Notice = { type: 'info' | 'success' | 'error'; title: string; message?: string }

/** Route element: keyed by path id so state resets when switching paths. */
export function PathsPage() {
  const data = useLoaderData() as PathEditorData
  return <PathEditor key={data.path.id} data={data} />
}

function PathEditor({ data }: { data: PathEditorData }) {
  const navigate = useNavigate()
  const { paths, modules } = data
  const [path, setPath] = useState(data.path) // replaced after publishing

  const editor = usePathLayout(data.draft.layout)
  const { layout } = editor
  const autosave = usePathAutosave(path.id, layout, data.draft.revision)

  const [selectedChapterId, setSelectedChapterId] = useState<string | null>(layout.chapters[0]?.id ?? null)
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null)
  const [chapterToDelete, setChapterToDelete] = useState<PathChapter | null>(null)
  const [isPublishOpen, setIsPublishOpen] = useState(false)
  const [isDiscardOpen, setIsDiscardOpen] = useState(false)
  const [notice, setNotice] = useState<Notice | null>(null)
  const [dismissedError, setDismissedError] = useState<string | null>(null)

  const chapterIndex = Math.max(0, layout.chapters.findIndex(ch => ch.id === selectedChapterId))
  const chapter = layout.chapters[chapterIndex] ?? null
  const selectedNode = chapter?.nodes.find(n => n.id === selectedNodeId) ?? null

  const modulesById = useMemo(() => new Map(modules.map(m => [m.id, m])), [modules])
  const issues = useMemo(() => validateLayout(layout, path.id, modulesById), [layout, path.id, modulesById])
  const issueChapterIds = new Set(issues.flatMap(i => (i.chapterId ? [i.chapterId] : [])))
  const issueNodeIds = new Set(issues.flatMap(i => (i.nodeId ? [i.nodeId] : [])))
  const chapterIssues = chapter ? issues.filter(i => i.chapterId === chapter.id) : []
  const otherIssues = issues.filter(i => !chapter || i.chapterId !== chapter.id)

  const usedIn = useMemo(() => {
    const map = new Map<string, number>()
    layout.chapters.forEach((ch, i) => ch.nodes.forEach(n => map.set(n.module_id, i + 1)))
    return map
  }, [layout])

  const differsFromPublished = !layoutsEqual(layout, path.layout)
  const isConflict = autosave.status === 'conflict'
  const notify = (message: string) => setNotice({ type: 'info', title: message })

  // --- Path switch (save first so nothing is lost) ---
  const switchPath = async (slug: string) => {
    if (slug === path.slug) return
    try {
      await autosave.flush()
    } catch {
      setNotice({ type: 'error', title: 'Nie udało się zapisać zmian', message: 'Zapisz zmiany (lub rozwiąż konflikt), zanim przejdziesz do innej ścieżki.' })
      return
    }
    navigate(`/admin/paths/${slug}`)
  }

  // --- Chapters ---
  const handleAddChapter = () => {
    const id = editor.addChapter()
    setSelectedChapterId(id)
    setSelectedNodeId(null)
  }

  const removeChapterNow = (ch: PathChapter) => {
    const index = layout.chapters.findIndex(c => c.id === ch.id)
    const neighbour = layout.chapters[index + 1] ?? layout.chapters[index - 1] ?? null
    editor.removeChapter(ch.id)
    setSelectedChapterId(neighbour?.id ?? null)
    setSelectedNodeId(null)
  }

  const handleRemoveChapter = (ch: PathChapter) => {
    if (ch.nodes.length === 0) removeChapterNow(ch)
    else setChapterToDelete(ch)
  }

  // --- Modules ---
  const handleDropModule = (moduleId: string, row: number, col: number) => {
    if (!chapter) return
    if (usedIn.has(moduleId)) {
      notify(`Ten moduł jest już w rozdziale ${usedIn.get(moduleId)} – moduł może wystąpić na ścieżce tylko raz.`)
      return
    }
    const nodeId = editor.placeModule(chapter.id, moduleId, row, col)
    if (nodeId) setSelectedNodeId(nodeId)
  }

  const handleAddModule = (moduleId: string) => {
    if (!chapter || usedIn.has(moduleId)) return
    setSelectedNodeId(editor.appendModule(chapter.id, moduleId))
  }

  // --- Publish / discard ---
  const handleOpenPublish = () => {
    if (issues.length > 0) {
      setNotice({
        type: 'error',
        title: 'Nie można jeszcze opublikować',
        message: `Popraw ${issues.length === 1 ? 'problem' : 'problemy'} wypisane nad siatką (${issues.length}).`,
      })
      return
    }
    setIsPublishOpen(true)
  }

  const handlePublish = async () => {
    await autosave.flush()
    const published = await publishPath(path.id, autosave.getRevision())
    setPath(published)
    setIsPublishOpen(false)
    setNotice({ type: 'success', title: 'Ścieżka opublikowana', message: `Użytkownicy ścieżki „${path.name}” widzą już nowy układ.` })
  }

  const handleDiscard = async () => {
    await autosave.flush()
    const revision = await discardPathDraft(path.id, autosave.getRevision())
    editor.replaceLayout(path.layout)
    autosave.markSaved(path.layout, revision)
    setSelectedChapterId(path.layout.chapters[0]?.id ?? null)
    setSelectedNodeId(null)
    setIsDiscardOpen(false)
    setNotice({ type: 'success', title: 'Przywrócono opublikowany układ' })
  }

  const publishedLabel = path.published_at
    ? `Opublikowana ${new Date(path.published_at).toLocaleString('pl-PL', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })}`
    : null

  return (
    <div className="flex flex-col">
      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-4 mb-6">
        <div className="min-w-0">
          <nav className="flex items-center gap-1 text-[10px] font-bold tracking-widest uppercase text-dark/50">
            <span>Panel admina</span>
            <ChevronRight className="size-3" />
            <span className="text-dark/80">Ścieżki</span>
          </nav>
          <div className="mt-2 flex items-center gap-3">
            <h1 className="text-3xl font-manrope font-semibold tracking-tight truncate">{path.name}</h1>
            {publishedLabel ? (
              <span className="px-3 py-1 rounded-full text-xs font-bold uppercase tracking-wide bg-green-100 text-green-800">Opublikowana</span>
            ) : (
              <span className="px-3 py-1 rounded-full text-xs font-bold uppercase tracking-wide bg-amber-100 text-amber-800">Nieopublikowana</span>
            )}
          </div>
          <p className="mt-1.5 text-[12px] text-dark/50">
            {publishedLabel ?? 'Użytkownicy tej ścieżki nie widzą jeszcze żadnych rozdziałów.'}
          </p>
          {differsFromPublished && (
            <p className="mt-1 flex items-center gap-1.5 text-[12px] text-[#B26B00]">
              <span className="size-1.5 rounded-full bg-[#D9822B]" />
              Szkic różni się od opublikowanego układu – użytkownicy widzą poprzednią wersję, dopóki nie opublikujesz zmian.
            </p>
          )}
        </div>

        <div className="flex items-center gap-3">
          <SaveIndicator status={autosave.status} onRetry={() => void autosave.flush().catch(() => undefined)} />
          <button
            type="button"
            disabled={!differsFromPublished || isConflict}
            onClick={() => setIsDiscardOpen(true)}
            className="flex items-center gap-2 px-5 py-2.5 rounded-full border border-dark/20 text-[13px] font-semibold text-dark hover:bg-neutral cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed disabled:hover:bg-transparent"
          >
            <RotateCcw className="size-4" /> Odrzuć zmiany
          </button>
          <button
            type="button"
            disabled={!differsFromPublished || isConflict}
            onClick={handleOpenPublish}
            className="flex items-center gap-2 px-5 py-2.5 rounded-full bg-[#3F5560] text-white text-[13px] font-semibold hover:bg-[#344750] cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
          >
            <Send className="size-4" /> Opublikuj ścieżkę
          </button>
        </div>
      </div>

      <div className="mb-6">
        <SegmentedControl
          ariaLabel="Ścieżka"
          options={paths.map(p => ({ value: p.slug, label: p.name }))}
          value={path.slug}
          onChange={slug => void switchPath(slug)}
          itemWidth={200}
        />
      </div>

      {isConflict && <DraftConflictNotice subject="Ta ścieżka" onOverwrite={autosave.overwriteRemote} />}

      <div className="grid grid-cols-1 xl:grid-cols-[240px_minmax(0,1fr)_300px] gap-6 items-start">
        <div className="xl:sticky xl:top-0">
          <ChapterList
            chapters={layout.chapters}
            selectedId={chapter?.id ?? null}
            issueChapterIds={issueChapterIds}
            onSelect={id => {
              setSelectedChapterId(id)
              setSelectedNodeId(null)
            }}
            onAdd={handleAddChapter}
            onMove={editor.moveChapter}
            onRemove={handleRemoveChapter}
          />
        </div>

        <div className="flex flex-col gap-4 min-w-0">
          {otherIssues.length > 0 && <IssueBox title="Do poprawy w innych rozdziałach" issues={otherIssues.map(i => i.message)} />}

          {chapter ? (
            <div className="rounded-[24px] bg-white border border-gray shadow-sm p-6 flex flex-col items-center gap-5">
              <div className="w-full flex flex-col gap-1">
                <span className="text-[11px] font-extrabold uppercase tracking-[0.12em] text-[#2B8AA6]">Rozdział {chapterIndex + 1}</span>
                <input
                  key={chapter.id}
                  value={chapter.title}
                  autoFocus={!chapter.title}
                  onChange={e => editor.renameChapter(chapter.id, e.target.value)}
                  placeholder="Nazwa rozdziału, np. Style przywiązania"
                  maxLength={60}
                  className="w-full bg-transparent text-[22px] font-manrope font-semibold text-dark outline-none placeholder:text-dark/30 border-b border-transparent focus:border-dark/15 pb-1"
                />
              </div>

              {chapterIssues.length > 0 && <IssueBox title="Do poprawy w tym rozdziale" issues={chapterIssues.map(i => i.message)} />}

              <ChapterCanvas
                chapter={chapter}
                modulesById={modulesById}
                selectedNodeId={selectedNodeId}
                issueNodeIds={issueNodeIds}
                onSelectNode={setSelectedNodeId}
                onDropModule={handleDropModule}
                onMoveNode={(nodeId, row, col) => editor.moveNode(chapter.id, nodeId, row, col)}
                onToggleEdge={(a, b) => editor.toggleEdge(chapter.id, a, b)}
                onRemoveEdge={(from, to) => editor.removeEdge(chapter.id, from, to)}
                onInsertRow={row => editor.insertRow(chapter.id, row)}
                onRemoveRow={row => editor.removeRow(chapter.id, row)}
                onNotify={notify}
              />

              <p className="max-w-[460px] text-center text-[12px] leading-snug text-dark/45">
                Połączenie prowadzi zawsze w dół: moduł niżej odblokuje się po ukończeniu wszystkich modułów połączonych z nim od góry.
                Moduł bez połączenia od góry („start”) jest dostępny od razu po odblokowaniu rozdziału.
              </p>
            </div>
          ) : (
            <div className="rounded-[24px] border border-dashed border-dark/20 py-16 flex flex-col items-center gap-3 text-dark/50">
              <p className="text-lg font-manrope">Ta ścieżka nie ma jeszcze rozdziałów</p>
              <button
                type="button"
                onClick={handleAddChapter}
                className="flex items-center gap-2 rounded-full bg-dark px-5 py-2.5 text-[13px] font-semibold text-white hover:bg-dark/90 cursor-pointer"
              >
                <Plus className="size-4" /> Dodaj pierwszy rozdział
              </button>
            </div>
          )}
        </div>

        <div className="flex flex-col gap-4 xl:sticky xl:top-0">
          {chapter && selectedNode && (
            <NodeInspector
              chapter={chapter}
              node={selectedNode}
              modulesById={modulesById}
              onRemove={() => {
                editor.removeNode(chapter.id, selectedNode.id)
                setSelectedNodeId(null)
              }}
            />
          )}
          <ModulePalette
            modules={modules}
            pathId={path.id}
            usedIn={usedIn}
            onAdd={handleAddModule}
            canAdd={chapter !== null}
          />
        </div>
      </div>

      <ConfirmDialog
        open={chapterToDelete !== null}
        tone="danger"
        title="Usunąć rozdział?"
        description={<>Rozdział <b>„{chapterToDelete?.title.trim() || 'Bez nazwy'}”</b> zniknie ze szkicu razem z ułożonymi w nim modułami ({chapterToDelete?.nodes.length}).</>}
        consequences={[
          'Same moduły nie są usuwane – wrócą do biblioteki.',
          'Użytkownicy zobaczą zmianę dopiero po opublikowaniu ścieżki.',
        ]}
        confirmLabel="Tak, usuń rozdział"
        onConfirm={() => {
          if (chapterToDelete) removeChapterNow(chapterToDelete)
          setChapterToDelete(null)
        }}
        onCancel={() => setChapterToDelete(null)}
      />

      <ConfirmDialog
        open={isPublishOpen}
        title="Opublikować ścieżkę?"
        description={<>Wszyscy użytkownicy ścieżki <b>„{path.name}”</b> od razu zobaczą ten układ rozdziałów i modułów.</>}
        consequences={[
          'Postęp użytkowników się nie zmienia – jest zapisany przy modułach. Moduł rozpoczęty lub ukończony nigdy się nie zablokuje.',
          'Nowy moduł dodany do rozdziału, który ktoś już ukończył, sprawi, że ten rozdział znów będzie nieukończony – a następne rozdziały poczekają, aż go zrobi.',
          'Możesz później opublikować kolejne zmiany; poprzedni układ nie jest przechowywany jako osobna wersja.',
        ]}
        confirmLabel="Tak, opublikuj"
        onConfirm={handlePublish}
        onCancel={() => setIsPublishOpen(false)}
      />

      <ConfirmDialog
        open={isDiscardOpen}
        tone="danger"
        title="Odrzucić zmiany?"
        description={path.published_at ? 'Szkic wróci do ostatnio opublikowanego układu.' : 'Ścieżka nie była jeszcze publikowana – szkic zostanie wyczyszczony.'}
        consequences={['Wszystkie nieopublikowane zmiany w tej ścieżce zostaną utracone.', 'Tej operacji nie można cofnąć.']}
        confirmLabel="Tak, odrzuć zmiany"
        onConfirm={handleDiscard}
        onCancel={() => setIsDiscardOpen(false)}
      />

      <Toast
        open={notice !== null}
        type={notice?.type ?? 'info'}
        title={notice?.title ?? ''}
        message={notice?.message}
        onClose={() => setNotice(null)}
      />

      <Toast
        open={autosave.status === 'error' && autosave.error !== null && autosave.error !== dismissedError}
        type="error"
        title="Nie udało się zapisać zmian"
        message={autosave.error ?? undefined}
        onClose={() => setDismissedError(autosave.error)}
      />
    </div>
  )
}

function IssueBox({ title, issues }: { title: string; issues: string[] }) {
  return (
    <div className="w-full flex gap-3 rounded-[14px] border border-amber-200 bg-amber-50 px-4 py-3 text-amber-900">
      <CircleAlert className="mt-0.5 size-4 shrink-0" />
      <div>
        <div className="text-[12px] font-bold">{title}</div>
        <ul className="mt-1 flex flex-col gap-0.5 text-[12px] leading-snug">
          {issues.map((m, i) => <li key={i}>{m}</li>)}
        </ul>
      </div>
    </div>
  )
}
