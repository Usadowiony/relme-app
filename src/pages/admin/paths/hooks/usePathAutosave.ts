import { useCallback } from 'react'
import type { PathLayout } from '../../../../types/paths'
import { getPathDraft, savePathDraft } from '../../../../api/paths.api'
import { useDraftAutosave } from '../../../../hooks/useDraftAutosave'

/** Autosave of a path draft (optimistic lock) — see useDraftAutosave. */
export function usePathAutosave(pathId: string, layout: PathLayout, initialRevision: number) {
  const save = useCallback(
    (value: PathLayout, expectedRevision: number) => savePathDraft(pathId, value, expectedRevision),
    [pathId]
  )
  const fetchRevision = useCallback(async () => (await getPathDraft(pathId)).revision, [pathId])

  return useDraftAutosave({ value: layout, initialRevision, save, fetchRevision })
}
