import { useEffect, useMemo, useState } from 'react'
import { BaseModal } from '../../../../components/ui/popups/BaseModal'
import { AsyncButton } from '../../../../components/ui/buttons/Button'
import { ConfirmDialog } from '../../../../components/ui/popups/ConfirmDialog'
import { RichTextField } from '../../modules/blocks/rich/RichTextField'
import { savePage } from '../../../../api/notebooks.api'
import { PAGE_TITLE_MAX, type NotebookListItem, type NotebookPage } from '../../../../types/notebooks'
import type { ModuleListItem } from '../../../../types/modules'
import type { Path } from '../../../../types/paths'
import { pagePlacements, plural } from '../../../../utils/notebooks'
import { NotebookCover } from './NotebookCover'
import { ModuleRewardPicker } from './ModuleRewardPicker'

type Props = {
  isOpen: boolean
  notebook: Pick<NotebookListItem, 'id' | 'name' | 'color_key' | 'path_ids'>
  /** null = new page. */
  page: NotebookPage | null
  /** All pages of the notebook (for the page number preview). */
  siblings: NotebookPage[]
  paths: Path[]
  modules: ModuleListItem[]
  /** Reward modules preselected for a new page (e.g. "Nagroda" in the module creator). */
  initialModuleIds?: string[]
  onSaved: (pageId: string) => void
  onClose: () => void
}

const NEW_PAGE_ID = '~new' // sorts after real ids on ties, like a page created now

/** Page of a notebook: title, text, reward modules, published / draft. */
export function PageEditorModal({ isOpen, notebook, page, siblings, paths, modules, initialModuleIds, onSaved, onClose }: Props) {
  const [title, setTitle] = useState('')
  const [body, setBody] = useState('')
  const [isPublished, setIsPublished] = useState(false)
  const [moduleIds, setModuleIds] = useState<string[]>([])
  const [isSaving, setIsSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [confirmUnpublish, setConfirmUnpublish] = useState(false)

  useEffect(() => {
    if (!isOpen) return
    setTitle(page?.title ?? '')
    setBody(page?.body ?? '')
    setIsPublished(page?.is_published ?? false)
    setModuleIds(page?.module_ids ?? initialModuleIds ?? [])
    setError(null)
    setConfirmUnpublish(false)
  }, [isOpen, page, initialModuleIds])

  const pageId = page?.id ?? NEW_PAGE_ID
  const placements = useMemo(() => {
    const others = siblings.filter(s => s.id !== pageId)
    return pagePlacements([...others, { id: pageId, module_ids: moduleIds }], notebook.path_ids, paths).get(pageId) ?? []
  }, [siblings, pageId, moduleIds, notebook.path_ids, paths])
  const notebookPaths = paths.filter(p => notebook.path_ids.includes(p.id))

  const missingContent = isPublished && (!title.trim() || !body.trim())
  const canSave = !isSaving && !missingContent

  const save = async () => {
    setIsSaving(true)
    setError(null)
    try {
      const id = await savePage(notebook.id, page?.id ?? null, { title, body, is_published: isPublished, moduleIds })
      onSaved(id)
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Nie udało się zapisać strony.')
    } finally {
      setIsSaving(false)
    }
  }

  const handleSave = () => {
    if (!canSave) return
    if (page?.is_published && !isPublished && page.unlock_count > 0) setConfirmUnpublish(true)
    else void save()
  }

  return (
    <>
      <BaseModal
        isOpen={isOpen}
        onClose={onClose}
        maxWidth="4xl"
        fixedHeight
        subtitle={`Zeszyt „${notebook.name}”`}
        title={page ? 'Edytuj stronę' : 'Nowa strona'}
        footer={
          <>
            <AsyncButton variant="cancel" onClick={onClose} disabled={isSaving}>
              Anuluj
            </AsyncButton>
            <AsyncButton variant="dark" onClick={handleSave} isLoading={isSaving} disabled={!canSave}>
              {page ? 'Zapisz stronę' : 'Utwórz stronę'}
            </AsyncButton>
          </>
        }
      >
        <div className="grid grid-cols-1 gap-8 lg:grid-cols-[minmax(0,1fr)_320px]">
          {/* Content */}
          <div className="flex flex-col gap-5">
            <div>
              <label className="block text-sm font-manrope font-medium text-dark/80 mb-1">Tytuł</label>
              <input
                type="text"
                value={title}
                maxLength={PAGE_TITLE_MAX}
                onChange={e => setTitle(e.target.value)}
                placeholder="Np. Emocje to informacja"
                className="w-full px-4 py-3 rounded-xl border border-gray bg-white font-manrope text-sm focus:outline-none focus:ring-2 focus:ring-dark/20"
              />
            </div>
            <div>
              <div className="mb-1 flex items-baseline justify-between">
                <span className="text-sm font-manrope font-medium text-dark/80">Treść</span>
                <span className="text-[11px] text-dark/40">Enter = nowy akapit · zaznacz tekst, aby pogrubić lub pokolorować</span>
              </div>
              <div className="min-h-[260px] rounded-xl border border-gray bg-[#FFFDF8] px-5 py-4">
                <RichTextField
                  value={body}
                  onChange={setBody}
                  placeholder="Treść strony, którą użytkownik przeczyta w zeszycie…"
                  className="text-[15px] leading-[1.7]"
                  color="#1A1B1E"
                  multiline
                  bold
                  colors
                />
              </div>
            </div>
          </div>

          {/* Settings */}
          <div className="flex flex-col gap-6">
            <div className="flex items-center gap-3 rounded-[14px] bg-neutral px-4 py-3">
              <NotebookCover colorKey={notebook.color_key} size="sm" />
              <div className="flex min-w-0 flex-col">
                <span className="truncate text-[13px] font-semibold">{notebook.name}</span>
                {notebookPaths.length === 0 ? (
                  <span className="text-[12px] text-[#B26B00]">Zeszyt nie stoi na żadnej ścieżce.</span>
                ) : (
                  placements.length === 0 ? (
                    <span className="text-[12px] text-[#B26B00]">Strona nie trafi jeszcze na żadną ścieżkę.</span>
                  ) : (
                    placements.map(p => (
                      <span key={p.pathId} className="text-[12px] text-dark/70">
                        {p.pathName}: <b>strona {p.no}</b> z {p.total}
                      </span>
                    ))
                  )
                )}
              </div>
            </div>

            <div>
              <div className="text-sm font-manrope font-medium text-dark/80 mb-2">Status</div>
              <div className="grid grid-cols-2 gap-2">
                {[false, true].map(value => (
                  <button
                    key={String(value)}
                    type="button"
                    onClick={() => setIsPublished(value)}
                    className={`rounded-[12px] border-2 px-3 py-2.5 text-[13px] font-semibold transition-colors cursor-pointer ${
                      isPublished === value ? 'border-dark bg-neutral text-dark' : 'border-gray text-dark/60 hover:border-dark/20'
                    }`}
                  >
                    {value ? 'Opublikowana' : 'Szkic'}
                  </button>
                ))}
              </div>
              <p className="mt-2 text-[12px] leading-snug text-dark/50">
                {isPublished
                  ? 'Użytkownicy zobaczą ją w zeszycie: zakrytą, dopóki nie ukończą modułu-nagrody.'
                  : 'Szkic jest niewidoczny w aplikacji. Odkryje się dopiero po publikacji.'}
              </p>
              {missingContent && <p className="mt-1 text-[12px] text-[#B26B00]">Do publikacji potrzebny jest tytuł i treść.</p>}
              {page && page.unlock_count > 0 && (
                <p className="mt-1 text-[12px] text-dark/50">
                  Odkryło ją już {page.unlock_count} {plural(page.unlock_count, 'osoba', 'osoby', 'osób')}.
                </p>
              )}
            </div>

            <div>
              <div className="text-sm font-manrope font-medium text-dark/80 mb-1">Odkrywa się za moduł</div>
              <p className="mb-3 text-[12px] text-dark/50">Wystarczy ukończyć jeden z wybranych. Numer strony liczy się od pierwszego z nich na ścieżce.</p>
              <ModuleRewardPicker
                modules={modules}
                selected={moduleIds}
                onChange={setModuleIds}
                notebookPathIds={notebook.path_ids}
                paths={paths}
              />
            </div>

            {error && (
              <div className="rounded-[12px] border border-red-200 bg-red-50 px-4 py-3 text-[13px] text-[#7A2533]">{error}</div>
            )}
          </div>
        </div>
      </BaseModal>

      <ConfirmDialog
        open={confirmUnpublish}
        title="Cofnąć stronę do szkicu?"
        description={<>Strona <b>„{page?.title}”</b> przestanie być widoczna w aplikacji.</>}
        consequences={[
          `Zniknie u osób, które już ją odkryły (${page?.unlock_count ?? 0}).`,
          'Po ponownej publikacji wróci do nich jako odkryta.',
        ]}
        confirmLabel="Tak, cofnij do szkicu"
        onConfirm={async () => {
          await save()
          setConfirmUnpublish(false)
        }}
        onCancel={() => setConfirmUnpublish(false)}
      />
    </>
  )
}
