import { useEffect, useState } from 'react'
import { ArrowLeftRight, Check } from 'lucide-react'
import { BaseModal } from '../../../../components/ui/popups/BaseModal'
import { AsyncButton } from '../../../../components/ui/buttons/Button'
import { ConfirmDialog } from '../../../../components/ui/popups/ConfirmDialog'
import {
  NOTEBOOK_COLORS,
  NOTEBOOK_COLOR_KEYS,
  NOTEBOOK_NAME_MAX,
  NOTEBOOKS_PER_PATH_MAX,
  type NotebookColorKey,
  type NotebookSettings,
} from '../../../../types/notebooks'
import type { Path } from '../../../../types/paths'
import { NotebookCover } from './NotebookCover'

type Props = {
  isOpen: boolean
  mode: 'create' | 'edit'
  initial: NotebookSettings
  paths: Path[]
  /** path id → number of notebooks on it now (this one included when it is there). */
  pathCounts: Map<string, number>
  /** The other notebooks (not the one being edited): who already has which colour. */
  others: { id: string; name: string; color_key: NotebookColorKey }[]
  /** Throws → message shown in the modal. `swap` = give these notebooks the given colour too. */
  onSubmit: (settings: NotebookSettings, swap: ColorSwap | null) => Promise<void>
  onClose: () => void
}

export type ColorSwap = { notebookIds: string[]; colorKey: NotebookColorKey }

const inputClass =
  'w-full px-4 py-3 rounded-xl border border-gray bg-white font-manrope text-sm focus:outline-none focus:ring-2 focus:ring-dark/20 transition-all'

/** "Ustawienia zeszytu": name, colour from the palette and the paths it stands on. */
export function NotebookModal({ isOpen, mode, initial, paths, pathCounts, others, onSubmit, onClose }: Props) {
  const [name, setName] = useState(initial.name)
  const [colorKey, setColorKey] = useState(initial.color_key)
  const [pathIds, setPathIds] = useState<string[]>(initial.pathIds)
  const [isSaving, setIsSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [confirmRemoval, setConfirmRemoval] = useState(false)
  /** Colour clicked that another notebook already has: waits for a decision. */
  const [conflict, setConflict] = useState<NotebookColorKey | null>(null)
  const [swap, setSwap] = useState<ColorSwap | null>(null)

  useEffect(() => {
    if (!isOpen) return
    setName(initial.name)
    setColorKey(initial.color_key)
    setPathIds(initial.pathIds)
    setError(null)
    setConfirmRemoval(false)
    setConflict(null)
    setSwap(null)
  }, [isOpen, initial])

  const ownersOf = (key: NotebookColorKey) => others.filter(o => o.color_key === key)
  const namesOf = (key: NotebookColorKey) => ownersOf(key).map(o => `„${o.name}”`).join(', ')
  // Swap only makes sense when this notebook already has its own colour to give away.
  const canSwap = mode === 'edit' && conflict !== null && conflict !== initial.color_key

  const pickColor = (key: NotebookColorKey) => {
    if (key === colorKey) return
    if (key !== initial.color_key && ownersOf(key).length > 0) {
      setConflict(key)
      return
    }
    setColorKey(key)
    setSwap(null)
  }

  const resolveConflict = (choice: 'same' | 'swap') => {
    if (!conflict) return
    setColorKey(conflict)
    setSwap(choice === 'swap' ? { notebookIds: ownersOf(conflict).map(o => o.id), colorKey: initial.color_key } : null)
    setConflict(null)
  }

  const togglePath = (id: string) =>
    setPathIds(prev => (prev.includes(id) ? prev.filter(p => p !== id) : [...prev, id]))

  const removedPaths = paths.filter(p => initial.pathIds.includes(p.id) && !pathIds.includes(p.id))
  const canSubmit = name.trim().length > 0 && !isSaving

  const submit = async () => {
    setIsSaving(true)
    setError(null)
    try {
      await onSubmit({ name: name.trim(), color_key: colorKey, pathIds }, swap)
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Nie udało się zapisać zeszytu.')
    } finally {
      setIsSaving(false)
    }
  }

  const handleSave = () => {
    if (!canSubmit) return
    if (mode === 'edit' && removedPaths.length > 0) setConfirmRemoval(true)
    else void submit()
  }

  return (
    <>
      <BaseModal
        isOpen={isOpen}
        onClose={onClose}
        maxWidth="xl"
        subtitle={mode === 'create' ? 'Nowy zeszyt' : 'Ustawienia zeszytu'}
        title={mode === 'create' ? 'Utwórz zeszyt' : name.trim() || 'Zeszyt bez nazwy'}
        footer={
          <>
            <AsyncButton variant="cancel" onClick={onClose} disabled={isSaving}>
              Anuluj
            </AsyncButton>
            <AsyncButton variant="dark" onClick={handleSave} isLoading={isSaving} disabled={!canSubmit}>
              {mode === 'create' ? 'Utwórz zeszyt' : 'Zapisz ustawienia'}
            </AsyncButton>
          </>
        }
      >
        <div className="flex flex-col gap-6">
          <div className="flex items-end gap-4">
            <NotebookCover colorKey={colorKey} size="lg" />
            <div className="flex-1">
              <label className="block text-sm font-manrope font-medium text-dark/80 mb-1">Nazwa *</label>
              <input
                type="text"
                value={name}
                maxLength={NOTEBOOK_NAME_MAX}
                onChange={e => setName(e.target.value)}
                placeholder="Np. Emocje"
                className={inputClass}
              />
              <p className="mt-1 text-right text-[11px] text-dark/40">
                {name.length}/{NOTEBOOK_NAME_MAX}
              </p>
            </div>
          </div>

          <div>
            <div className="text-sm font-manrope font-medium text-dark/80 mb-2">Kolor</div>
            <div className="grid grid-cols-4 gap-2">
              {NOTEBOOK_COLOR_KEYS.map(key => {
                const active = key === colorKey
                const owners = ownersOf(key)
                return (
                  <button
                    key={key}
                    type="button"
                    onClick={() => pickColor(key)}
                    title={owners.length ? `Ten kolor ma już: ${owners.map(o => o.name).join(', ')}` : undefined}
                    className={`flex items-center gap-2.5 rounded-[12px] border-2 px-3 py-2 text-left transition-colors cursor-pointer ${
                      active ? 'border-dark bg-neutral text-dark' : 'border-gray text-dark/70 hover:border-dark/20'
                    }`}
                  >
                    <span className={`shrink-0 ${owners.length && !active ? 'opacity-40' : ''}`}>
                      <NotebookCover colorKey={key} size="sm" />
                    </span>
                    <span className="flex min-w-0 flex-col">
                      <span className="text-[13px] font-semibold">{NOTEBOOK_COLORS[key].label}</span>
                      {owners.length > 0 && (
                        <span className="truncate text-[10px] font-medium text-dark/45">
                          {active ? 'też: ' : 'zajęty: '}
                          {owners.map(o => o.name).join(', ')}
                        </span>
                      )}
                    </span>
                  </button>
                )
              })}
            </div>
            {swap ? (
              <p className="mt-2 flex items-center gap-1.5 text-[12px] text-dark/60">
                <ArrowLeftRight className="size-3.5 shrink-0" />
                Po zapisie {namesOf(colorKey)} dostanie kolor {NOTEBOOK_COLORS[swap.colorKey].label.toLowerCase()}.
              </p>
            ) : (
              ownersOf(colorKey).length > 0 && (
                <p className="mt-2 text-[12px] text-[#B26B00]">
                  Ten sam kolor ma też {namesOf(colorKey)}. Na półce zeszyty będą trudne do odróżnienia.
                </p>
              )
            )}
          </div>

          <div>
            <div className="text-sm font-manrope font-medium text-dark/80 mb-1">Na których ścieżkach stoi</div>
            <p className="mb-3 text-[12px] text-dark/50">
              Każda ścieżka ma własną półkę (od 3 do {NOTEBOOKS_PER_PATH_MAX} zeszytów). Kolejność zeszytów jest wspólna dla wszystkich półek.
            </p>
            <div className="flex flex-wrap gap-2">
              {paths.map(p => {
                const checked = pathIds.includes(p.id)
                const count = (pathCounts.get(p.id) ?? 0) - (initial.pathIds.includes(p.id) ? 1 : 0)
                const full = !checked && count >= NOTEBOOKS_PER_PATH_MAX
                return (
                  <button
                    key={p.id}
                    type="button"
                    disabled={full}
                    title={full ? `Półka tej ścieżki jest pełna (${NOTEBOOKS_PER_PATH_MAX} zeszytów).` : undefined}
                    onClick={() => togglePath(p.id)}
                    className={`flex items-center gap-2 rounded-full border px-4 py-2 text-[13px] font-semibold transition-colors cursor-pointer disabled:cursor-not-allowed disabled:opacity-40 ${
                      checked ? 'border-dark bg-dark text-white' : 'border-gray text-dark/70 hover:border-dark/30'
                    }`}
                  >
                    {checked && <Check className="size-3.5" />}
                    {p.name}
                    <span className={`text-[11px] font-medium ${checked ? 'text-white/60' : 'text-dark/40'}`}>
                      {count + (checked ? 1 : 0)}/{NOTEBOOKS_PER_PATH_MAX}
                    </span>
                  </button>
                )
              })}
            </div>
            {pathIds.length === 0 && (
              <p className="mt-2 text-[12px] text-[#B26B00]">
                Zeszyt bez ścieżki nie pojawi się u żadnego użytkownika. Możesz go tak zostawić na czas pisania stron.
              </p>
            )}
          </div>

          {error && (
            <div className="rounded-[12px] border border-red-200 bg-red-50 px-4 py-3 text-[13px] text-[#7A2533]">{error}</div>
          )}
        </div>
      </BaseModal>

      <ConfirmDialog
        open={confirmRemoval}
        title="Zdjąć zeszyt ze ścieżki?"
        description={
          <>
            Zeszyt <b>„{name.trim()}”</b> zniknie z półki:{' '}
            <b>{removedPaths.map(p => p.name).join(', ')}</b>.
          </>
        }
        consequences={[
          'Użytkownicy tej ścieżki przestaną widzieć zakryte strony tego zeszytu i nie odkryją nowych.',
          'Strony, które już odkryli, zostają u nich na zawsze.',
          'Możesz w każdej chwili postawić zeszyt z powrotem na tej ścieżce.',
        ]}
        confirmLabel="Tak, zdejmij"
        onConfirm={async () => {
          await submit()
          setConfirmRemoval(false)
        }}
        onCancel={() => setConfirmRemoval(false)}
      />

      <BaseModal
        isOpen={conflict !== null}
        onClose={() => setConflict(null)}
        maxWidth="md"
        subtitle="Kolor jest zajęty"
        title={conflict ? `${NOTEBOOK_COLORS[conflict].label} ma już inny zeszyt` : ''}
        footer={
          <>
            <AsyncButton variant="cancel" onClick={() => setConflict(null)}>
              Anuluj
            </AsyncButton>
            {canSwap && (
              <AsyncButton variant="cancel" onClick={() => resolveConflict('swap')}>
                Zamień się kolorami
              </AsyncButton>
            )}
            <AsyncButton variant="dark" onClick={() => resolveConflict('same')}>
              Użyj mimo to
            </AsyncButton>
          </>
        }
      >
        {conflict && (
          <div className="flex flex-col gap-4 text-[14px] leading-relaxed text-dark/80">
            <div className="flex flex-wrap items-center gap-4">
              {ownersOf(conflict).map(o => (
                <div key={o.id} className="flex items-center gap-2">
                  <NotebookCover colorKey={o.color_key} size="sm" />
                  <b className="text-[13px]">{o.name}</b>
                </div>
              ))}
            </div>
            <p>Dwa zeszyty w tym samym kolorze trudno odróżnić na półce. Co robimy?</p>
            <ul className="flex flex-col gap-1.5 rounded-[14px] border border-amber-200 bg-amber-50 px-4 py-3 text-[13px] text-amber-900">
              <li>
                <b>Użyj mimo to</b>: oba zeszyty będą w tym samym kolorze.
              </li>
              {canSwap && (
                <li>
                  <b>Zamień się kolorami</b>: {namesOf(conflict)} dostanie kolor{' '}
                  {NOTEBOOK_COLORS[initial.color_key].label.toLowerCase()}, który ten zeszyt ma teraz. Zmiana zapisze się
                  razem z ustawieniami.
                </li>
              )}
              <li>
                <b>Anuluj</b>: zostaje kolor {NOTEBOOK_COLORS[colorKey].label.toLowerCase()}.
              </li>
            </ul>
          </div>
        )}
      </BaseModal>
    </>
  )
}
