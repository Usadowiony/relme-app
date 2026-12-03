import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { ChevronRight, Pencil, Plus, Settings2, Trash2, Users } from 'lucide-react'
import { deletePage, getNotebookPages, getNotebooks, setNotebooksColor, updateNotebook } from '../../../api/notebooks.api'
import { getPaths } from '../../../api/paths.api'
import { getModules } from '../../../api/modules.api'
import type { NotebookListItem, NotebookPage, NotebookSettings } from '../../../types/notebooks'
import type { ModuleListItem } from '../../../types/modules'
import type { Path } from '../../../types/paths'
import { ConfirmDialog } from '../../../components/ui/popups/ConfirmDialog'
import { pagePlacements, plural, type PagePlacement } from '../../../utils/notebooks'
import { richToPlain } from '../../../utils/richText'
import { NotebookCover } from './components/NotebookCover'
import { NotebookModal } from './components/NotebookModal'
import { PageEditorModal } from './components/PageEditorModal'

/** /admin/notebooks/:notebookId — pages of one notebook, numbered per path. */
export function NotebookDetailPage() {
  const { notebookId = '' } = useParams()
  const navigate = useNavigate()

  const [all, setAll] = useState<NotebookListItem[]>([])
  const [pages, setPages] = useState<NotebookPage[]>([])
  const [paths, setPaths] = useState<Path[]>([])
  const [modules, setModules] = useState<ModuleListItem[]>([])
  const [isLoading, setIsLoading] = useState(true)
  const [loadError, setLoadError] = useState<string | null>(null)

  const [orderPathId, setOrderPathId] = useState<string | null>(null)
  const [editor, setEditor] = useState<{ page: NotebookPage | null } | null>(null)
  const [isSettingsOpen, setIsSettingsOpen] = useState(false)
  const [toDelete, setToDelete] = useState<NotebookPage | null>(null)

  const notebook = all.find(nb => nb.id === notebookId) ?? null

  const load = useCallback(async () => {
    setLoadError(null)
    try {
      const [nbs, pageList, pathList, moduleList] = await Promise.all([
        getNotebooks(),
        getNotebookPages(notebookId),
        getPaths(),
        getModules(),
      ])
      if (!nbs.some(nb => nb.id === notebookId)) {
        navigate('/admin/notebooks', { replace: true })
        return
      }
      setAll(nbs)
      setPages(pageList)
      setPaths(pathList)
      setModules(moduleList)
    } catch (err: unknown) {
      setLoadError(err instanceof Error ? err.message : 'Nie udało się pobrać zeszytu.')
    } finally {
      setIsLoading(false)
    }
  }, [notebookId, navigate])

  useEffect(() => {
    void load()
  }, [load])

  const notebookPaths = useMemo(() => paths.filter(p => notebook?.path_ids.includes(p.id)), [paths, notebook])
  const activePathId = orderPathId && notebook?.path_ids.includes(orderPathId) ? orderPathId : notebookPaths[0]?.id ?? null

  const placements = useMemo(
    () => pagePlacements(pages, notebook?.path_ids ?? [], paths),
    [pages, notebook, paths]
  )
  const moduleTitles = useMemo(() => new Map(modules.map(m => [m.id, m.title])), [modules])

  const { onPath, offPath } = useMemo(() => {
    const noOn = (page: NotebookPage) => placements.get(page.id)?.find(p => p.pathId === activePathId)?.no
    const on = pages.filter(p => noOn(p) !== undefined).sort((a, b) => noOn(a)! - noOn(b)!)
    return { onPath: on, offPath: pages.filter(p => noOn(p) === undefined) }
  }, [pages, placements, activePathId])

  const pathCounts = useMemo(() => {
    const counts = new Map<string, number>()
    for (const nb of all) for (const id of nb.path_ids) counts.set(id, (counts.get(id) ?? 0) + 1)
    return counts
  }, [all])

  const settings = useMemo<NotebookSettings>(
    () => ({ name: notebook?.name ?? '', color_key: notebook?.color_key ?? 'coral', pathIds: notebook?.path_ids ?? [] }),
    [notebook]
  )

  if (isLoading) {
    return (
      <div className="flex items-center justify-center py-20">
        <div className="size-8 border-3 border-dark/20 border-t-dark rounded-full animate-spin" />
      </div>
    )
  }
  if (!notebook) {
    return loadError ? (
      <div className="rounded-[16px] border border-red-200 bg-red-50 px-5 py-4 text-[14px] text-[#7A2533]">{loadError}</div>
    ) : null
  }

  return (
    <div className="w-full max-w-[1100px] pb-20">
      {/* Header */}
      <nav className="flex items-center gap-1 text-[10px] font-bold tracking-widest uppercase text-dark/50">
        <span>Panel admina</span>
        <ChevronRight className="size-3" />
        <Link to="/admin/notebooks" className="hover:text-dark">Zeszyty</Link>
        <ChevronRight className="size-3" />
        <span className="text-dark/80">{notebook.name}</span>
      </nav>

      <div className="mt-3 mb-8 flex flex-wrap items-end justify-between gap-6">
        <div className="flex items-center gap-5">
          <NotebookCover colorKey={notebook.color_key} size="lg" />
          <div>
            <h1 className="text-3xl font-manrope font-semibold tracking-tight">{notebook.name}</h1>
            <div className="mt-2 flex flex-wrap items-center gap-2">
              {notebookPaths.length === 0 ? (
                <span className="rounded-full bg-amber-50 border border-amber-200 px-2.5 py-1 text-[11px] font-semibold text-amber-800">
                  Bez ścieżki: nie pojawi się w aplikacji
                </span>
              ) : (
                notebookPaths.map(p => (
                  <span key={p.id} className="rounded-full bg-neutral border border-gray px-2.5 py-1 text-[11px] font-semibold text-dark/60">
                    {p.name}
                  </span>
                ))
              )}
              <span className="text-[12px] text-dark/50">
                {notebook.published_count} {plural(notebook.published_count, 'strona opublikowana', 'strony opublikowane', 'stron opublikowanych')}
              </span>
            </div>
          </div>
        </div>
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => setIsSettingsOpen(true)}
            className="flex items-center gap-2 px-5 py-2.5 rounded-full border border-dark/20 text-[13px] font-semibold text-dark hover:bg-neutral cursor-pointer"
          >
            <Settings2 className="size-4" /> Ustawienia zeszytu
          </button>
          <button
            type="button"
            onClick={() => setEditor({ page: null })}
            className="bg-primary hover:bg-primary/90 text-white px-6 py-3 rounded-full font-medium text-[14px] transition-colors flex items-center gap-2 shadow-soft cursor-pointer"
          >
            <Plus className="size-4" /> Nowa strona
          </button>
        </div>
      </div>

      {loadError && (
        <div className="mb-6 rounded-[16px] border border-red-200 bg-red-50 px-5 py-4 text-[14px] text-[#7A2533]">{loadError}</div>
      )}

      {notebookPaths.length > 1 && (
        <div className="mb-5 flex flex-wrap items-center gap-2">
          <span className="text-[11px] font-bold uppercase tracking-widest text-dark/50">Kolejność wg ścieżki</span>
          {notebookPaths.map(p => (
            <button
              key={p.id}
              type="button"
              onClick={() => setOrderPathId(p.id)}
              className={`rounded-full px-3 py-1.5 text-[12px] font-semibold transition-colors cursor-pointer ${
                p.id === activePathId ? 'bg-dark text-white' : 'bg-white border border-gray text-dark/70 hover:border-dark/30'
              }`}
            >
              {p.name}
            </button>
          ))}
        </div>
      )}

      {pages.length === 0 ? (
        <div className="rounded-[24px] border border-dashed border-dark/20 py-16 text-center text-dark/50">
          <p className="text-lg font-manrope">Zeszyt nie ma jeszcze stron</p>
          <p className="text-sm mt-1">Dodaj stronę tutaj albo jako „Nagrodę” w kreatorze modułu.</p>
        </div>
      ) : (
        <div className="flex flex-col gap-3">
          {onPath.map(page => (
            <PageRow
              key={page.id}
              page={page}
              number={placements.get(page.id)?.find(p => p.pathId === activePathId)?.no ?? null}
              otherPlacements={(placements.get(page.id) ?? []).filter(p => p.pathId !== activePathId)}
              moduleTitles={moduleTitles}
              onEdit={() => setEditor({ page })}
              onDelete={() => setToDelete(page)}
            />
          ))}
          {offPath.length > 0 && (
            <>
              <div className="mt-4 text-[11px] font-bold uppercase tracking-widest text-dark/40">
                {activePathId ? 'Poza tą ścieżką (żaden moduł-nagroda tam nie stoi)' : 'Strony'}
              </div>
              {offPath.map(page => (
                <PageRow
                  key={page.id}
                  page={page}
                  number={null}
                  otherPlacements={placements.get(page.id) ?? []}
                  moduleTitles={moduleTitles}
                  onEdit={() => setEditor({ page })}
                  onDelete={() => setToDelete(page)}
                />
              ))}
            </>
          )}
        </div>
      )}

      <PageEditorModal
        isOpen={editor !== null}
        notebook={notebook}
        page={editor?.page ?? null}
        siblings={pages}
        paths={paths}
        modules={modules}
        onSaved={() => {
          setEditor(null)
          void load()
        }}
        onClose={() => setEditor(null)}
      />

      <NotebookModal
        isOpen={isSettingsOpen}
        mode="edit"
        initial={settings}
        paths={paths}
        pathCounts={pathCounts}
        others={all.filter(nb => nb.id !== notebook.id)}
        onSubmit={async (next, swap) => {
          await updateNotebook(notebook.id, notebook.path_ids, next)
          if (swap) await setNotebooksColor(swap.notebookIds, swap.colorKey)
          setIsSettingsOpen(false)
          await load()
        }}
        onClose={() => setIsSettingsOpen(false)}
      />

      <ConfirmDialog
        open={toDelete !== null}
        tone="danger"
        title="Usunąć stronę?"
        description={<>Strona <b>„{toDelete?.title || 'Bez tytułu'}”</b> zostanie trwale usunięta z zeszytu.</>}
        consequences={[
          ...(toDelete && toDelete.unlock_count > 0
            ? [`Zniknie u osób, które już ją odkryły (${toDelete.unlock_count}).`]
            : []),
          'Numery kolejnych stron w zeszycie przesuną się.',
          'Tej operacji nie można cofnąć. Jeśli chcesz ją tylko ukryć, cofnij ją do szkicu.',
        ]}
        confirmLabel="Tak, usuń stronę"
        onConfirm={async () => {
          if (!toDelete) return
          await deletePage(toDelete.id)
          setToDelete(null)
          await load()
        }}
        onCancel={() => setToDelete(null)}
      />
    </div>
  )
}

function PageRow({ page, number, otherPlacements, moduleTitles, onEdit, onDelete }: {
  page: NotebookPage
  number: number | null
  otherPlacements: PagePlacement[]
  moduleTitles: Map<string, string>
  onEdit: () => void
  onDelete: () => void
}) {
  const preview = richToPlain(page.body).replace(/\s+/g, ' ').trim()
  return (
    <div className="flex items-start gap-4 rounded-2xl border border-gray bg-white p-4 pr-5 shadow-sm">
      <span
        className={`flex size-10 shrink-0 items-center justify-center rounded-full font-manrope text-[15px] font-bold ${
          number === null ? 'bg-neutral text-dark/30' : 'bg-dark text-white'
        }`}
        title={number === null ? 'Strona nie stoi na tej ścieżce' : `Strona ${number} na tej ścieżce`}
      >
        {number ?? '–'}
      </span>

      <div className="flex min-w-0 flex-1 flex-col gap-1.5">
        <div className="flex items-center gap-3">
          <h3 className={`truncate text-[16px] font-semibold ${page.title ? 'text-dark' : 'text-dark/40'}`}>
            {page.title || 'Bez tytułu'}
          </h3>
          {page.is_published ? (
            <span className="rounded-full bg-green-100 px-2.5 py-0.5 text-[11px] font-bold uppercase tracking-wide text-green-800">Opublikowana</span>
          ) : (
            <span className="rounded-full bg-amber-100 px-2.5 py-0.5 text-[11px] font-bold uppercase tracking-wide text-amber-800">Szkic</span>
          )}
        </div>
        {preview && <p className="truncate text-[13px] text-dark/55">{preview}</p>}
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-[12px] text-dark/50">
          {page.module_ids.length === 0 ? (
            <span className="text-[#B26B00]">Brak modułu-nagrody: strona się nie odkryje</span>
          ) : (
            page.module_ids.map(id => (
              <span key={id} className="rounded-full bg-neutral border border-gray px-2.5 py-0.5 font-semibold text-dark/60">
                {moduleTitles.get(id) ?? 'Usunięty moduł'}
              </span>
            ))
          )}
          {otherPlacements.map(p => (
            <span key={p.pathId}>
              {p.pathName}: strona {p.no}
            </span>
          ))}
          {page.unlock_count > 0 && (
            <span className="flex items-center gap-1" title="Ile osób odkryło tę stronę">
              <Users className="size-3.5" /> {page.unlock_count}
            </span>
          )}
        </div>
      </div>

      <div className="flex items-center gap-1">
        <button type="button" title="Edytuj stronę" onClick={onEdit} className="size-9 rounded-full flex items-center justify-center text-dark/60 hover:bg-neutral cursor-pointer">
          <Pencil className="size-4" />
        </button>
        <button type="button" title="Usuń stronę" onClick={onDelete} className="size-9 rounded-full flex items-center justify-center text-[#D15F5F] hover:bg-red-50 cursor-pointer">
          <Trash2 className="size-4" />
        </button>
      </div>
    </div>
  )
}
