import { useCallback, useEffect, useMemo, useState } from 'react'
import type { ReactNode } from 'react'
import { ArrowLeft, History, Link2, Pencil, PenLine, Unlink } from 'lucide-react'
import { BaseModal } from '../../../../components/ui/popups/BaseModal'
import { AsyncButton } from '../../../../components/ui/buttons/Button'
import { ConfirmDialog } from '../../../../components/ui/popups/ConfirmDialog'
import {
  getAllPages,
  getModuleRewardPages,
  getNotebooks,
  linkPageModule,
  unlinkPageModule,
} from '../../../../api/notebooks.api'
import { getModules } from '../../../../api/modules.api'
import type { NotebookListItem, NotebookPage } from '../../../../types/notebooks'
import type { ModuleListItem } from '../../../../types/modules'
import type { Path } from '../../../../types/paths'
import type { OpenQuestion } from '../../../../types/openQuestions'
import { usageWithModule } from '../../../../utils/openQuestions'
import { pagePlacements, pathsWithModule } from '../../../../utils/notebooks'
import { NotebookCover } from '../../notebooks/components/NotebookCover'
import { PageEditorModal } from '../../notebooks/components/PageEditorModal'

type Props = {
  isOpen: boolean
  module: { id: string; title: string }
  /** All paths with their PUBLISHED layouts. */
  paths: Path[]
  /** Open questions in this module's draft ("wtedy i teraz" info). */
  moduleQuestions: OpenQuestion[]
  onClose: () => void
  /** Number of reward pages after a change (header badge). */
  onCountChange: (count: number) => void
}

type View = 'list' | 'new' | 'attach'

/**
 * "Nagroda" of a module: the notebook pages its completion unlocks. A new page
 * is written right here or an existing one is attached. Notebooks standing on
 * a path where this module is placed come first; the rest are greyed out.
 */
export function ModuleRewardModal({ isOpen, module, paths, moduleQuestions, onClose, onCountChange }: Props) {
  const [view, setView] = useState<View>('list')
  const [rewards, setRewards] = useState<NotebookPage[]>([])
  const [notebooks, setNotebooks] = useState<NotebookListItem[]>([])
  const [allPages, setAllPages] = useState<NotebookPage[]>([])
  const [modules, setModules] = useState<ModuleListItem[]>([])
  const [isLoading, setIsLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [busyPageId, setBusyPageId] = useState<string | null>(null)

  const [editor, setEditor] = useState<{ notebook: NotebookListItem; page: NotebookPage | null } | null>(null)
  const [toUnlink, setToUnlink] = useState<NotebookPage | null>(null)

  const load = useCallback(async () => {
    setError(null)
    try {
      const [rw, nbs, pages, mods] = await Promise.all([
        getModuleRewardPages(module.id),
        getNotebooks(),
        getAllPages(),
        getModules(),
      ])
      setRewards(rw)
      setNotebooks(nbs)
      setAllPages(pages)
      setModules(mods)
      onCountChange(rw.length)
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Nie udało się pobrać nagród.')
    } finally {
      setIsLoading(false)
    }
  }, [module.id, onCountChange])

  useEffect(() => {
    if (!isOpen) return
    setView('list')
    setIsLoading(true)
    void load()
  }, [isOpen, load])

  const modulePaths = useMemo(() => pathsWithModule(module.id, paths), [module.id, paths])
  const modulePathIds = modulePaths.map(p => p.id)
  const notebookById = useMemo(() => new Map(notebooks.map(nb => [nb.id, nb])), [notebooks])
  const isMatching = (nb: NotebookListItem) => nb.path_ids.some(id => modulePathIds.includes(id))
  const sortedNotebooks = [...notebooks].sort((a, b) => Number(isMatching(b)) - Number(isMatching(a)))
  const pagesOf = (notebookId: string) => allPages.filter(p => p.notebook_id === notebookId)

  const placementText = (page: NotebookPage) => {
    const nb = notebookById.get(page.notebook_id)
    if (!nb) return ''
    const list = pagePlacements(pagesOf(nb.id), nb.path_ids, paths).get(page.id) ?? []
    return list.length ? list.map(p => `${p.pathName}: strona ${p.no}`).join(' · ') : 'Poza ścieżkami zeszytu'
  }

  const attach = async (page: NotebookPage) => {
    setBusyPageId(page.id)
    setError(null)
    try {
      await linkPageModule(page.id, module.id)
      await load()
      setView('list')
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Nie udało się podpiąć strony.')
    } finally {
      setBusyPageId(null)
    }
  }

  const titles: Record<View, string> = {
    list: `Nagroda za „${module.title}”`,
    new: 'Nowa strona: wybierz zeszyt',
    attach: 'Podepnij istniejącą stronę',
  }

  return (
    <>
      <BaseModal
        isOpen={isOpen}
        onClose={onClose}
        maxWidth="2xl"
        subtitle="Nagroda w zeszycie"
        title={titles[view]}
        footer={
          view === 'list' ? (
            <AsyncButton variant="dark" onClick={onClose}>Gotowe</AsyncButton>
          ) : (
            <AsyncButton variant="cancel" onClick={() => setView('list')}>
              <ArrowLeft className="size-4" /> Wróć
            </AsyncButton>
          )
        }
      >
        <div className="flex flex-col gap-5">
          <p className={`text-[13px] leading-snug ${modulePaths.length ? 'text-dark/60' : 'text-[#B26B00]'}`}>
            {modulePaths.length
              ? <>Moduł stoi na ścieżce: <b>{modulePaths.map(p => p.name).join(', ')}</b> (opublikowany układ). Pasują zeszyty z tych półek.</>
              : 'Moduł nie stoi jeszcze w żadnym opublikowanym układzie ścieżki. Nagrodę możesz przygotować już teraz, a strona zacznie się odkrywać, gdy moduł trafi na ścieżkę jej zeszytu.'}
          </p>

          {error && (
            <div className="rounded-[12px] border border-red-200 bg-red-50 px-4 py-3 text-[13px] text-[#7A2533]">{error}</div>
          )}

          {isLoading ? (
            <div className="flex items-center justify-center py-12">
              <div className="size-7 border-3 border-dark/20 border-t-dark rounded-full animate-spin" />
            </div>
          ) : view === 'list' ? (
            <>
              {rewards.length === 0 ? (
                <div className="rounded-[16px] border border-dashed border-dark/20 py-8 text-center text-[13px] text-dark/50">
                  Ukończenie tego modułu nie odkrywa jeszcze żadnej strony.
                </div>
              ) : (
                <ul className="flex flex-col gap-2">
                  {rewards.map(page => {
                    const nb = notebookById.get(page.notebook_id)
                    return (
                      <li key={page.id} className="flex items-center gap-3 rounded-[14px] border border-gray px-4 py-3">
                        {nb && <NotebookCover colorKey={nb.color_key} size="sm" />}
                        <div className="flex min-w-0 flex-1 flex-col">
                          <span className="truncate text-[14px] font-semibold">
                            {page.title || 'Bez tytułu'}
                            {!page.is_published && <span className="ml-2 text-[11px] font-bold uppercase text-amber-700">szkic</span>}
                          </span>
                          <span className="truncate text-[12px] text-dark/50">
                            {nb?.name} · {placementText(page)}
                          </span>
                        </div>
                        <button
                          type="button"
                          title="Edytuj stronę"
                          onClick={() => nb && setEditor({ notebook: nb, page })}
                          className="size-8 rounded-full flex items-center justify-center text-dark/60 hover:bg-neutral cursor-pointer"
                        >
                          <Pencil className="size-4" />
                        </button>
                        <button
                          type="button"
                          title="Odepnij od modułu"
                          onClick={() => setToUnlink(page)}
                          className="size-8 rounded-full flex items-center justify-center text-[#D15F5F] hover:bg-red-50 cursor-pointer"
                        >
                          <Unlink className="size-4" />
                        </button>
                      </li>
                    )
                  })}
                </ul>
              )}

              {moduleQuestions.map(q => {
                const second = usageWithModule(q, module, paths).filter(u => u.uses[1]?.module_id === module.id)
                return (
                  <div key={q.id} className="flex items-start gap-3 rounded-[14px] bg-neutral px-4 py-3 text-[13px] text-dark/70">
                    <History className="mt-0.5 size-4 shrink-0" />
                    <span>
                      Pytanie <b>„{q.text}”</b>:{' '}
                      {second.length > 0
                        ? `ten moduł stoi jako drugi (${second.map(u => u.path.name).join(', ')}), więc zwykle odblokuje „wtedy i teraz”.`
                        : 'ten moduł zwykle zbiera pierwszą odpowiedź. Porównanie odblokuje drugi moduł z tym pytaniem.'}
                    </span>
                  </div>
                )
              })}

              <div className="grid grid-cols-2 gap-3">
                <ActionCard
                  icon={<PenLine className="size-5" />}
                  title="Napisz nową stronę"
                  hint="Wybierz zeszyt i napisz treść tutaj."
                  onClick={() => setView('new')}
                />
                <ActionCard
                  icon={<Link2 className="size-5" />}
                  title="Podepnij istniejącą"
                  hint="Strona napisana wcześniej w zeszycie."
                  onClick={() => setView('attach')}
                />
              </div>
            </>
          ) : view === 'new' ? (
            notebooks.length === 0 ? (
              <p className="text-[13px] text-dark/50">Nie ma jeszcze żadnego zeszytu. Utwórz go w sekcji „Zeszyty”.</p>
            ) : (
              <ul className="flex flex-col gap-2">
                {sortedNotebooks.map(nb => {
                  const matching = isMatching(nb)
                  return (
                    <li key={nb.id}>
                      <button
                        type="button"
                        onClick={() => setEditor({ notebook: nb, page: null })}
                        className={`flex w-full items-center gap-3 rounded-[14px] border border-gray px-4 py-3 text-left hover:border-dark/30 hover:bg-neutral cursor-pointer ${
                          matching ? '' : 'opacity-45'
                        }`}
                      >
                        <NotebookCover colorKey={nb.color_key} size="sm" />
                        <span className="flex min-w-0 flex-1 flex-col">
                          <span className="truncate text-[14px] font-semibold">{nb.name}</span>
                          <span className="text-[12px] text-dark/50">
                            {matching ? `${nb.page_count} stron` : 'Nie stoi na ścieżce tego modułu'}
                          </span>
                        </span>
                      </button>
                    </li>
                  )
                })}
              </ul>
            )
          ) : (
            <div className="flex flex-col gap-5">
              {sortedNotebooks.map(nb => {
                const matching = isMatching(nb)
                const candidates = pagesOf(nb.id).filter(p => !p.module_ids.includes(module.id))
                if (candidates.length === 0) return null
                return (
                  <section key={nb.id} className={matching ? '' : 'opacity-45 hover:opacity-100 transition-opacity'}>
                    <div className="mb-2 flex items-center gap-2">
                      <NotebookCover colorKey={nb.color_key} size="sm" />
                      <span className="text-[14px] font-semibold">{nb.name}</span>
                      {!matching && <span className="text-[12px] text-dark/50">· nie stoi na ścieżce tego modułu</span>}
                    </div>
                    <ul className="flex flex-col gap-1.5">
                      {candidates.map(page => (
                        <li key={page.id} className="flex items-center gap-3 rounded-[12px] border border-gray px-4 py-2.5">
                          <span className="min-w-0 flex-1 truncate text-[13px]">
                            {page.title || 'Bez tytułu'}
                            {!page.is_published && <span className="ml-2 text-[11px] font-bold uppercase text-amber-700">szkic</span>}
                            {page.module_ids.length > 0 && (
                              <span className="ml-2 text-[11px] text-dark/40">
                                już za {page.module_ids.length} {page.module_ids.length === 1 ? 'moduł' : 'moduły'}
                              </span>
                            )}
                          </span>
                          <AsyncButton variant="dark" isLoading={busyPageId === page.id} onClick={() => void attach(page)}>
                            Podepnij
                          </AsyncButton>
                        </li>
                      ))}
                    </ul>
                  </section>
                )
              })}
              {sortedNotebooks.every(nb => pagesOf(nb.id).every(p => p.module_ids.includes(module.id))) && (
                <p className="text-[13px] text-dark/50">Nie ma stron do podpięcia.</p>
              )}
            </div>
          )}
        </div>
      </BaseModal>

      {editor && (
        <PageEditorModal
          isOpen
          notebook={editor.notebook}
          page={editor.page}
          siblings={pagesOf(editor.notebook.id)}
          paths={paths}
          modules={modules}
          initialModuleIds={editor.page ? undefined : [module.id]}
          onSaved={() => {
            setEditor(null)
            setView('list')
            void load()
          }}
          onClose={() => setEditor(null)}
        />
      )}

      <ConfirmDialog
        open={toUnlink !== null}
        title="Odpiąć stronę od modułu?"
        description={<>Ukończenie „{module.title}” przestanie odkrywać stronę <b>„{toUnlink?.title || 'Bez tytułu'}”</b>.</>}
        consequences={[
          'Osoby, które już ją odkryły, zachowają ją.',
          ...(toUnlink && toUnlink.module_ids.length <= 1
            ? ['To jej jedyny moduł-nagroda: strona przestanie się odkrywać i zniknie z numeracji zeszytu.']
            : ['Strona dalej odkrywa się za pozostałe moduły; jej numer może się zmienić.']),
        ]}
        confirmLabel="Tak, odepnij"
        onConfirm={async () => {
          if (!toUnlink) return
          await unlinkPageModule(toUnlink.id, module.id)
          setToUnlink(null)
          await load()
        }}
        onCancel={() => setToUnlink(null)}
      />
    </>
  )
}

function ActionCard({ icon, title, hint, onClick }: { icon: ReactNode; title: string; hint: string; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="flex flex-col items-start gap-2 rounded-[16px] border-2 border-gray p-4 text-left transition-colors hover:border-dark/30 hover:bg-neutral cursor-pointer"
    >
      <span className="flex size-9 items-center justify-center rounded-full bg-primary/10 text-primary">{icon}</span>
      <span className="text-[14px] font-semibold text-dark">{title}</span>
      <span className="text-[12px] leading-snug text-dark/60">{hint}</span>
    </button>
  )
}
