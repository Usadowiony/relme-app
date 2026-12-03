import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { PointerEvent, RefObject } from 'react'
import { Link, useLoaderData } from 'react-router-dom'
import { Reorder, useDragControls } from 'framer-motion'
import {
  ChevronRight,
  CircleAlert,
  Gift,
  GitBranch,
  GripVertical,
  Pencil,
  Play,
  Plus,
  Settings2,
  Trash2,
} from 'lucide-react'
import type {
  BlockConfigMap,
  BlockType,
  ModuleEditorData,
  ModuleSettings,
  ModuleVersion,
  ModuleView,
} from '../../../types/modules'
import { MODULE_KIND_LABELS } from '../../../types/paths'
import { updateModuleSettings } from '../../../api/modules.api'
import { MODULE_KIND_COLORS } from '../../../components/admin/moduleKind'
import { ModuleKindIcon } from '../../../components/admin/ModuleKindIcon'
import { ModuleSettingsModal } from './components/ModuleSettingsModal'
import { ModuleRewardModal } from './components/ModuleRewardModal'
import { getModuleRewardPages } from '../../../api/notebooks.api'
import { getOpenQuestions } from '../../../api/openQuestions.api'
import type { OpenQuestion } from '../../../types/openQuestions'
import { OpenQuestionsContext } from './blocks/open-question/openQuestionsContext'
import { createDefaultConfig, flowQuestionIds, flowsEqual, validateView } from '../../../utils/moduleFlow'
import { Toast } from '../../../components/ui/popups/Toast'
import { DraftConflictNotice, SaveIndicator } from '../../../components/admin/DraftStatus'
import { useModuleFlow } from './hooks/useModuleFlow'
import { useModuleAutosave } from './hooks/useModuleAutosave'
import { getBlockDefinition } from './blocks/registry'
import { BlockEditModal } from './components/BlockEditModal'
import { BlockLibrary, BlockPickerModal } from './components/BlockLibrary'
import { ModuleVersionModal } from './components/ModuleVersionModal'
import { useModuleVersions } from './hooks/useModuleVersions'

type EditTarget =
  | { mode: 'new'; type: BlockType }
  | { mode: 'edit'; viewId: string }

/** Route element: keyed by module id so state resets between modules. */
export function ModuleEditorPage() {
  const data = useLoaderData() as ModuleEditorData
  return <ModuleEditor key={data.module.id} data={data} />
}

function ModuleEditor({ data }: { data: ModuleEditorData }) {
  const { draft, paths } = data
  // Metadata (title, description, kind, paths) is edited in "Ustawienia modułu".
  const [module, setModule] = useState(data.module)
  const [pathIds, setPathIds] = useState(data.pathIds)
  const [isSettingsOpen, setIsSettingsOpen] = useState(false)
  const settings = useMemo<ModuleSettings>(
    () => ({ title: module.title, description: module.description, kind: module.kind, pathIds }),
    [module, pathIds]
  )

  const handleSaveSettings = async (next: ModuleSettings) => {
    const saved = await updateModuleSettings(module.id, next)
    setModule(saved)
    setPathIds(next.pathIds)
    setIsSettingsOpen(false)
  }

  // "Nagroda": notebook pages unlocked by completing this module.
  const [isRewardOpen, setIsRewardOpen] = useState(false)
  const [rewardCount, setRewardCount] = useState<number | null>(null)
  const handleRewardCount = useCallback((count: number) => setRewardCount(count), [])
  useEffect(() => {
    getModuleRewardPages(module.id)
      .then(pages => setRewardCount(pages.length))
      .catch((err: unknown) => console.warn('[ModuleEditor] rewards load failed:', err))
  }, [module.id])

  // The draft is always editable; users only ever see the live version.
  const { flow, addView, updateViewConfig, removeView, reorderViews, replaceFlow } = useModuleFlow(draft.flow_data)
  const { status: saveStatus, error: saveError, flush, overwriteRemote, getRevision } = useModuleAutosave(module.id, flow, draft.revision)
  const versions = useModuleVersions({
    moduleId: module.id,
    initialLiveVersionId: module.live_version_id,
    flushDraft: flush,
    getRevision,
  })
  const draftDiffersFromLive = versions.liveVersion !== null && !flowsEqual(versions.liveVersion.flow_data, flow)

  // Open questions library for the "Pytanie otwarte" block.
  const [questions, setQuestions] = useState<OpenQuestion[] | null>(null)
  const [questionsError, setQuestionsError] = useState<string | null>(null)
  const reloadQuestions = useCallback(
    () =>
      getOpenQuestions()
        .then(list => {
          setQuestions(list)
          setQuestionsError(null)
        })
        .catch((err: unknown) =>
          setQuestionsError(err instanceof Error ? err.message : 'Nie udało się pobrać pytań otwartych.')
        ),
    []
  )
  useEffect(() => {
    void reloadQuestions()
  }, [reloadQuestions])
  const openQuestions = useMemo(
    () => ({
      module: { id: module.id, title: module.title },
      paths,
      flowQuestionIds: flowQuestionIds(flow),
      questions,
      error: questionsError,
      reload: reloadQuestions,
    }),
    [module.id, module.title, paths, flow, questions, questionsError, reloadQuestions]
  )

  const [editTarget, setEditTarget] = useState<EditTarget | null>(null)
  const [isPickerOpen, setIsPickerOpen] = useState(false)
  const [isVersionOpen, setIsVersionOpen] = useState(false)
  const [dismissedError, setDismissedError] = useState<string | null>(null)
  const timelineRef = useRef<HTMLUListElement>(null)

  const handlePickBlock = (type: BlockType) => {
    setIsPickerOpen(false)
    setEditTarget({ mode: 'new', type })
  }

  const handleSaveBlock = (config: BlockConfigMap[BlockType]) => {
    if (!editTarget) return
    if (editTarget.mode === 'new') addView(editTarget.type, config)
    else updateViewConfig(editTarget.viewId, config)
    setEditTarget(null)
  }

  const handleRetrySave = () => {
    flush().catch((err: unknown) => console.warn('[ModuleEditor] retry save failed:', err))
  }

  const editModal = (() => {
    if (!editTarget) return null
    if (editTarget.mode === 'new') {
      return (
        <BlockEditModal
          type={editTarget.type}
          initialConfig={createDefaultConfig(editTarget.type)}
          viewNumber={flow.views.length + 1}
          isNew
          readOnly={false}
          onSave={handleSaveBlock}
          onClose={() => setEditTarget(null)}
        />
      )
    }
    const index = flow.views.findIndex(v => v.id === editTarget.viewId)
    const view = flow.views[index]
    if (!view) return null
    return (
      <BlockEditModal
        type={view.block_type}
        initialConfig={view.config}
        viewNumber={index + 1}
        isNew={false}
        readOnly={false}
        onSave={handleSaveBlock}
        onClose={() => setEditTarget(null)}
      />
    )
  })()

  const isConflict = saveStatus === 'conflict'

  return (
    <OpenQuestionsContext.Provider value={openQuestions}>
    <div className="flex flex-col">
      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-4 mb-8">
        <div className="min-w-0">
          <nav className="flex items-center gap-1 text-[10px] font-bold tracking-widest uppercase text-dark/50">
            <span>Panel admina</span>
            <ChevronRight className="size-3" />
            <Link to="/admin/modules" className="hover:text-dark">Moduły</Link>
            <ChevronRight className="size-3" />
            <span className="text-dark/80">Kreator modułu</span>
          </nav>
          <div className="mt-2 flex items-center gap-3">
            <h1 className="text-3xl font-manrope font-semibold tracking-tight truncate">{module.title}</h1>
            <LiveBadge live={versions.liveVersion} hasLivePointer={versions.liveVersionId !== null} />
            <span
              className="flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-bold"
              style={{ backgroundColor: `${MODULE_KIND_COLORS[module.kind]}1A`, color: MODULE_KIND_COLORS[module.kind] }}
            >
              <ModuleKindIcon kind={module.kind} className="size-3.5" />
              {MODULE_KIND_LABELS[module.kind]}
            </span>
          </div>
          {draftDiffersFromLive && (
            <p className="mt-1.5 flex items-center gap-1.5 text-[12px] text-[#B26B00]">
              <span className="size-1.5 rounded-full bg-[#D9822B]" />
              Szkic różni się od wersji live — użytkownicy widzą v{versions.liveVersion?.version_number}. Zapisz i opublikuj nową wersję w „Kontroli wersji”.
            </p>
          )}
        </div>

        <div className="flex items-center gap-3">
          <SaveIndicator status={saveStatus} onRetry={handleRetrySave} />
          <button
            type="button"
            onClick={() => setIsSettingsOpen(true)}
            className="flex items-center gap-2 px-5 py-2.5 rounded-full border border-dark/20 text-[13px] font-semibold text-dark hover:bg-neutral cursor-pointer"
          >
            <Settings2 className="size-4" /> Ustawienia
          </button>
          <button
            type="button"
            onClick={() => setIsRewardOpen(true)}
            title="Strony w zeszytach, które odkrywa ukończenie tego modułu"
            className="flex items-center gap-2 px-5 py-2.5 rounded-full border border-dark/20 text-[13px] font-semibold text-dark hover:bg-neutral cursor-pointer"
          >
            <Gift className="size-4" /> Nagroda
            {rewardCount !== null && (
              <span
                className={`flex min-w-5 h-5 items-center justify-center rounded-full px-1.5 text-[11px] font-bold ${
                  rewardCount > 0 ? 'bg-dark text-white' : 'bg-amber-100 text-amber-800'
                }`}
              >
                {rewardCount}
              </span>
            )}
          </button>
          <button
            type="button"
            disabled
            title="Podgląd będzie dostępny razem z odtwarzaczem modułów"
            className="flex items-center gap-2 px-5 py-2.5 rounded-full border border-dark/20 text-[13px] font-semibold text-dark/40 cursor-not-allowed"
          >
            <Play className="size-4" /> Rozwiąż moduł <span className="text-[10px] uppercase">wkrótce</span>
          </button>
          <button
            type="button"
            onClick={() => setIsVersionOpen(true)}
            className="flex items-center gap-2 px-5 py-2.5 rounded-full bg-[#3F5560] text-white text-[13px] font-semibold hover:bg-[#344750] cursor-pointer"
          >
            <GitBranch className="size-4" /> Kontrola wersji
          </button>
        </div>
      </div>

      {isConflict && <DraftConflictNotice subject="Ten moduł" onOverwrite={overwriteRemote} />}

      <div className="grid grid-cols-1 xl:grid-cols-[minmax(0,1fr)_300px] gap-8 items-start">
        {/* Timeline */}
        <div className="flex flex-col">
          {flow.views.length === 0 ? (
            <div className="rounded-[24px] border border-dashed border-dark/20 py-16 text-center text-dark/50">
              <p className="text-lg font-manrope">Moduł nie ma jeszcze widoków</p>
              <p className="text-sm mt-1">Wybierz blok z biblioteki elementów, aby dodać pierwszy widok.</p>
            </div>
          ) : (
            <Reorder.Group ref={timelineRef} axis="y" values={flow.views} onReorder={reorderViews} className="flex flex-col">
              {flow.views.map((view, index) => (
                <ViewItem
                  key={view.id}
                  view={view}
                  index={index}
                  boundsRef={timelineRef}
                  onEdit={() => setEditTarget({ mode: 'edit', viewId: view.id })}
                  onRemove={() => removeView(view.id)}
                />
              ))}
            </Reorder.Group>
          )}

          <div className="mt-10 flex flex-col items-center">
            <button
              type="button"
              onClick={() => setIsPickerOpen(true)}
              className="bg-white size-[60px] rounded-full shadow-soft border border-gray/30 flex items-center justify-center cursor-pointer hover:bg-neutral transition-colors"
              title="Dodaj nowy widok"
            >
              <Plus className="size-6 text-dark/70" />
            </button>
            <div className="mt-3 text-[11px] font-bold tracking-widest text-dark/50 uppercase">Nowy element</div>
          </div>
        </div>

        {/* Library */}
        <div className="xl:sticky xl:top-0">
          <BlockLibrary onPick={handlePickBlock} />
        </div>
      </div>

      {isPickerOpen && <BlockPickerModal onPick={handlePickBlock} onClose={() => setIsPickerOpen(false)} />}

      {editModal}

      <ModuleVersionModal
        isOpen={isVersionOpen}
        onClose={() => setIsVersionOpen(false)}
        draftFlow={flow}
        versions={versions.versions}
        liveVersion={versions.liveVersion}
        isLoading={versions.isLoading}
        loadError={versions.loadError}
        statusOf={versions.statusOf}
        onSaveVersion={versions.saveVersion}
        onLoadVersion={v => replaceFlow(v.flow_data)}
        onPublish={versions.publish}
        onDelete={versions.remove}
      />

      <ModuleSettingsModal
        isOpen={isSettingsOpen}
        mode="edit"
        initial={settings}
        paths={paths}
        onSubmit={handleSaveSettings}
        onClose={() => setIsSettingsOpen(false)}
      />

      <ModuleRewardModal
        isOpen={isRewardOpen}
        module={{ id: module.id, title: module.title }}
        paths={paths}
        moduleQuestions={(questions ?? []).filter(q => openQuestions.flowQuestionIds.includes(q.id))}
        onClose={() => setIsRewardOpen(false)}
        onCountChange={handleRewardCount}
      />

      <Toast
        open={saveStatus === 'error' && saveError !== null && saveError !== dismissedError}
        type="error"
        title="Nie udało się zapisać zmian"
        message={saveError ?? undefined}
        onClose={() => setDismissedError(saveError)}
      />
    </div>
    </OpenQuestionsContext.Provider>
  )
}

function LiveBadge({ live, hasLivePointer }: { live: ModuleVersion | null; hasLivePointer: boolean }) {
  return hasLivePointer ? (
    <span className="px-3 py-1 rounded-full text-xs font-bold uppercase tracking-wide bg-green-100 text-green-800">
      Live{live ? ` · v${live.version_number}` : ''}
    </span>
  ) : (
    <span className="px-3 py-1 rounded-full text-xs font-bold uppercase tracking-wide bg-amber-100 text-amber-800">Nieopublikowany</span>
  )
}

// --- View card in the timeline ---

type ViewItemProps = {
  view: ModuleView
  index: number
  boundsRef: RefObject<HTMLElement | null>
  onEdit: () => void
  onRemove: () => void
}

function ViewItem({ view, index, boundsRef, onEdit, onRemove }: ViewItemProps) {
  const controls = useDragControls()
  const [confirmDelete, setConfirmDelete] = useState(false)
  const def = getBlockDefinition(view.block_type)
  const Icon = def.icon
  const Summary = def.Summary
  const missing = Object.keys(validateView(view)).length

  // The whole card is the drag handle; buttons inside keep working as clicks.
  const handlePointerDown = (e: PointerEvent<HTMLDivElement>) => {
    if (confirmDelete || e.button !== 0) return
    if ((e.target as HTMLElement).closest('button, a, input, textarea')) return
    e.preventDefault() // no text selection while dragging
    controls.start(e)
  }

  return (
    <Reorder.Item
      value={view}
      dragListener={false}
      dragControls={controls}
      dragConstraints={boundsRef}
      dragElastic={0}
      whileDrag={{ scale: 1.02, zIndex: 10 }}
      className="relative flex flex-col"
    >
      <div className="flex items-center gap-3 mb-4 mt-2">
        <span className="text-[10px] font-bold tracking-widest uppercase text-dark/70">Widok #{index + 1}</span>
        <div className="h-px flex-1 bg-dark/20" />
      </div>

      <div
        onPointerDown={handlePointerDown}
        title="Przeciągnij, aby zmienić kolejność"
        className={`mx-auto w-full max-w-[460px] mb-8 rounded-[20px] bg-white p-3 shadow-soft border-2 select-none ${
          confirmDelete ? '' : 'cursor-grab active:cursor-grabbing'
        }`}
        style={{ borderColor: `${def.color}66` }}
      >
        <div className="flex items-center justify-between rounded-[14px] border border-gray/40 px-3 py-2.5">
          <div className="flex items-center gap-3 min-w-0">
            <GripVertical className="size-4 -mr-1 shrink-0 text-dark/30" />
            <div className="size-9 shrink-0 rounded-[10px] flex items-center justify-center" style={{ backgroundColor: `${def.color}1A`, color: def.color }}>
              <Icon className="size-[18px]" />
            </div>
            <span className="truncate text-[13px] font-semibold tracking-wider" style={{ color: def.color }}>{def.label}</span>
            {missing > 0 && (
              <span
                title={`Blok niekompletny — ${missing} ${missing === 1 ? 'pole' : missing < 5 ? 'pola' : 'pól'} do uzupełnienia. Nie da się opublikować wersji z tym blokiem.`}
                className="flex shrink-0 items-center text-[#D9822B]"
              >
                <CircleAlert className="size-4" />
              </span>
            )}
          </div>

          <div className="flex items-center gap-1">
            <button
              type="button"
              title="Edytuj blok"
              onClick={onEdit}
              className="size-8 rounded-full flex items-center justify-center text-dark/60 hover:bg-neutral cursor-pointer"
            >
              <Pencil className="size-4" />
            </button>
            <button
              type="button"
              title="Usuń widok"
              onClick={() => setConfirmDelete(true)}
              className="size-8 rounded-full flex items-center justify-center text-[#D15F5F] hover:bg-red-50 cursor-pointer"
            >
              <Trash2 className="size-4" />
            </button>
          </div>
        </div>

        <div className="px-2 pt-3 pb-1">
          {confirmDelete ? (
            <div className="flex items-center justify-between gap-3 text-[13px]">
              <span className="text-dark/80">Usunąć ten widok ze szkicu?</span>
              <div className="flex gap-2">
                <button type="button" onClick={() => setConfirmDelete(false)} className="px-3 py-1.5 rounded-full hover:bg-neutral cursor-pointer">
                  Anuluj
                </button>
                <button type="button" onClick={onRemove} className="px-3 py-1.5 rounded-full bg-red-50 text-red-600 hover:bg-red-100 cursor-pointer">
                  Usuń
                </button>
              </div>
            </div>
          ) : (
            <Summary config={view.config} color={def.color} />
          )}
        </div>
      </div>
    </Reorder.Item>
  )
}
