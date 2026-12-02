import { useEffect, useState } from 'react'
import { Check } from 'lucide-react'
import { BaseModal } from '../../../../components/ui/popups/BaseModal'
import { AsyncButton } from '../../../../components/ui/buttons/Button'
import { MODULE_KIND_COLORS } from '../../../../components/admin/moduleKind'
import { ModuleKindIcon } from '../../../../components/admin/ModuleKindIcon'
import type { ModuleSettings } from '../../../../types/modules'
import { MODULE_KINDS, MODULE_KIND_DESCRIPTIONS, MODULE_KIND_LABELS, type Path } from '../../../../types/paths'

type Props = {
  isOpen: boolean
  mode: 'create' | 'edit'
  initial: ModuleSettings
  paths: Path[]
  /** Throws → message shown in the modal. */
  onSubmit: (settings: ModuleSettings) => Promise<void>
  onClose: () => void
}

const inputClass =
  'w-full px-4 py-3 rounded-xl border border-gray bg-white font-manrope text-sm focus:outline-none focus:ring-2 focus:ring-dark/20 transition-all'

/** "Ustawienia modułu": title, description, format and the paths it may be placed on. */
export function ModuleSettingsModal({ isOpen, mode, initial, paths, onSubmit, onClose }: Props) {
  const [title, setTitle] = useState(initial.title)
  const [description, setDescription] = useState(initial.description ?? '')
  const [kind, setKind] = useState(initial.kind)
  const [scope, setScope] = useState<'universal' | 'selected'>(initial.pathIds.length > 0 ? 'selected' : 'universal')
  const [pathIds, setPathIds] = useState<string[]>(initial.pathIds)
  const [isSaving, setIsSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  // Fresh form every time the modal opens.
  useEffect(() => {
    if (!isOpen) return
    setTitle(initial.title)
    setDescription(initial.description ?? '')
    setKind(initial.kind)
    setScope(initial.pathIds.length > 0 ? 'selected' : 'universal')
    setPathIds(initial.pathIds)
    setError(null)
  }, [isOpen, initial])

  const togglePath = (id: string) =>
    setPathIds(prev => (prev.includes(id) ? prev.filter(p => p !== id) : [...prev, id]))

  const missingPaths = scope === 'selected' && pathIds.length === 0
  const canSubmit = title.trim().length > 0 && !missingPaths && !isSaving

  const handleSubmit = async () => {
    if (!canSubmit) return
    setIsSaving(true)
    setError(null)
    try {
      await onSubmit({
        title: title.trim(),
        description: description.trim() || null,
        kind,
        pathIds: scope === 'universal' ? [] : pathIds,
      })
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Nie udało się zapisać ustawień.')
    } finally {
      setIsSaving(false)
    }
  }

  return (
    <BaseModal
      isOpen={isOpen}
      onClose={onClose}
      maxWidth="xl"
      subtitle={mode === 'create' ? 'Nowy moduł' : 'Ustawienia modułu'}
      title={mode === 'create' ? 'Utwórz moduł' : title.trim() || 'Moduł bez tytułu'}
      footer={
        <>
          <AsyncButton variant="cancel" onClick={onClose} disabled={isSaving}>
            Anuluj
          </AsyncButton>
          <AsyncButton variant="dark" onClick={() => void handleSubmit()} isLoading={isSaving} disabled={!canSubmit}>
            {mode === 'create' ? 'Utwórz moduł' : 'Zapisz ustawienia'}
          </AsyncButton>
        </>
      }
    >
      <div className="flex flex-col gap-6">
        <div>
          <label className="block text-sm font-manrope font-medium text-dark/80 mb-1">Tytuł *</label>
          <input
            type="text"
            value={title}
            onChange={e => setTitle(e.target.value)}
            placeholder="Np. Czterej jeźdźcy i Gottman"
            className={inputClass}
          />
        </div>

        <div>
          <label className="block text-sm font-manrope font-medium text-dark/80 mb-1">Opis</label>
          <textarea
            value={description}
            onChange={e => setDescription(e.target.value)}
            placeholder="Krótko: czego użytkownik się nauczy. Widać go w podglądzie modułu na ścieżce."
            rows={3}
            className={`${inputClass} resize-none`}
          />
        </div>

        <div>
          <div className="text-sm font-manrope font-medium text-dark/80 mb-2">Typ modułu</div>
          <div className="grid grid-cols-3 gap-3">
            {MODULE_KINDS.map(k => {
              const active = k === kind
              const color = MODULE_KIND_COLORS[k]
              return (
                <button
                  key={k}
                  type="button"
                  onClick={() => setKind(k)}
                  className={`flex flex-col items-start gap-2 rounded-[16px] border-2 p-3 text-left transition-colors cursor-pointer ${
                    active ? 'bg-neutral' : 'border-gray hover:border-dark/20'
                  }`}
                  style={active ? { borderColor: color } : undefined}
                >
                  <span
                    className="flex size-9 items-center justify-center rounded-full"
                    style={{ backgroundColor: `${color}1A`, color }}
                  >
                    <ModuleKindIcon kind={k} className="size-[18px]" />
                  </span>
                  <span className="text-[14px] font-semibold text-dark">{MODULE_KIND_LABELS[k]}</span>
                  <span className="text-[12px] leading-snug text-dark/60">{MODULE_KIND_DESCRIPTIONS[k]}</span>
                </button>
              )
            })}
          </div>
        </div>

        <div>
          <div className="text-sm font-manrope font-medium text-dark/80 mb-2">Gdzie można użyć modułu</div>
          <div className="flex flex-col gap-2">
            <ScopeOption
              active={scope === 'universal'}
              onClick={() => setScope('universal')}
              title="Uniwersalny"
              hint="Można go dodać do rozdziału na każdej ścieżce."
            />
            <ScopeOption
              active={scope === 'selected'}
              onClick={() => setScope('selected')}
              title="Tylko wybrane ścieżki"
              hint="W edytorze ścieżek pojawi się tylko na zaznaczonych."
            />
          </div>

          {scope === 'selected' && (
            <div className="mt-3 flex flex-wrap gap-2 pl-1">
              {paths.map(p => {
                const checked = pathIds.includes(p.id)
                return (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => togglePath(p.id)}
                    className={`flex items-center gap-2 rounded-full border px-4 py-2 text-[13px] font-semibold transition-colors cursor-pointer ${
                      checked ? 'border-dark bg-dark text-white' : 'border-gray text-dark/70 hover:border-dark/30'
                    }`}
                  >
                    {checked && <Check className="size-3.5" />}
                    {p.name}
                  </button>
                )
              })}
            </div>
          )}
          {missingPaths && <p className="mt-2 text-[12px] text-[#B26B00]">Zaznacz co najmniej jedną ścieżkę.</p>}
        </div>

        {mode === 'edit' && (
          <p className="text-[12px] leading-snug text-dark/50">
            Tytuł, opis i typ nie są częścią wersji modułu – zmiana jest od razu widoczna w aplikacji.
          </p>
        )}

        {error && (
          <div className="rounded-[12px] border border-red-200 bg-red-50 px-4 py-3 text-[13px] text-[#7A2533]">{error}</div>
        )}
      </div>
    </BaseModal>
  )
}

function ScopeOption({ active, onClick, title, hint }: { active: boolean; onClick: () => void; title: string; hint: string }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`flex items-start gap-3 rounded-[14px] border px-4 py-3 text-left transition-colors cursor-pointer ${
        active ? 'border-dark bg-neutral' : 'border-gray hover:border-dark/20'
      }`}
    >
      <span
        className={`mt-0.5 flex size-4 shrink-0 items-center justify-center rounded-full border-2 ${
          active ? 'border-dark' : 'border-dark/30'
        }`}
      >
        {active && <span className="size-2 rounded-full bg-dark" />}
      </span>
      <span className="flex flex-col">
        <span className="text-[14px] font-semibold text-dark">{title}</span>
        <span className="text-[12px] text-dark/60">{hint}</span>
      </span>
    </button>
  )
}
