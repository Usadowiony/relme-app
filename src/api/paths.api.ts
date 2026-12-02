import { supabase } from './supabase'
import type { Path, PathDraft, PathLayout } from '../types/paths'
import type { ModuleListItem } from '../types/modules'
import { normalizeLayout } from '../utils/pathLayout'
import { rpcError } from './draftConflict'
import { getModules } from './modules.api'

// ============================================================
// Paths API — draft → publish (T7)
// The draft is written only through admin-checked RPCs; the published layout
// (paths.layout) changes only via publish_path_rpc, which re-validates it.
// ============================================================

function toPath(row: Record<string, unknown>): Path {
  return { ...(row as Path), layout: normalizeLayout(row.layout) }
}

function toDraft(row: Record<string, unknown>): PathDraft {
  return { ...(row as PathDraft), layout: normalizeLayout(row.layout) }
}

/** All 3 paths, in order. */
export async function getPaths(): Promise<Path[]> {
  const { data, error } = await supabase.from('paths').select('*').order('position', { ascending: true })
  if (error) throw new Error('Nie udało się pobrać ścieżek.')
  return (data ?? []).map(toPath)
}

export type PathEditorData = {
  paths: Path[]
  path: Path
  draft: PathDraft
  /** Module catalog for the library (all modules, with kind, live state and allowed paths). */
  modules: ModuleListItem[]
}

/** Everything the path editor needs. `slug` picks the path (defaults to the first one). */
export async function getPathEditorData(slug?: string): Promise<PathEditorData> {
  const paths = await getPaths()
  const path = paths.find(p => p.slug === slug) ?? paths[0]
  if (!path) throw new Error('W bazie nie ma żadnej ścieżki.')

  const [draft, modules] = await Promise.all([getPathDraft(path.id), getModules()])
  return { paths, path, draft, modules }
}

export async function getPathDraft(pathId: string): Promise<PathDraft> {
  const { data, error } = await supabase.from('path_drafts').select('*').eq('path_id', pathId).single()
  if (error) throw new Error('Nie udało się pobrać szkicu ścieżki.')
  return toDraft(data)
}

/** Autosave with a revision check. Returns the new revision; DraftConflictError on conflict. */
export async function savePathDraft(pathId: string, layout: PathLayout, expectedRevision: number): Promise<number> {
  const { data, error } = await supabase.rpc('save_path_draft_rpc', {
    p_path_id: pathId,
    p_layout: layout,
    p_expected_revision: expectedRevision,
  })
  if (error) throw rpcError(error, 'Nie udało się zapisać ścieżki.')
  return data as number
}

/** Publishes exactly the draft at `expectedRevision` (the DB validates it again). */
export async function publishPath(pathId: string, expectedRevision: number): Promise<Path> {
  const { error } = await supabase.rpc('publish_path_rpc', {
    p_path_id: pathId,
    p_expected_revision: expectedRevision,
  })
  if (error) throw rpcError(error, 'Nie udało się opublikować ścieżki.')

  const { data, error: readError } = await supabase.from('paths').select('*').eq('id', pathId).single()
  if (readError) throw new Error('Ścieżka opublikowana, ale nie udało się jej odczytać. Odśwież stronę.')
  return toPath(data)
}

/** Draft := published layout. Returns the new revision. */
export async function discardPathDraft(pathId: string, expectedRevision: number): Promise<number> {
  const { data, error } = await supabase.rpc('discard_path_draft_rpc', {
    p_path_id: pathId,
    p_expected_revision: expectedRevision,
  })
  if (error) throw rpcError(error, 'Nie udało się odrzucić zmian.')
  return data as number
}
