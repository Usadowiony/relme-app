import { supabase } from './supabase'
import type {
  Notebook,
  NotebookColorKey,
  NotebookListItem,
  NotebookPage,
  NotebookPageInput,
  NotebookSettings,
  ShelfStatus,
} from '../types/notebooks'

// ============================================================
// Rozwój: notebooks & pages API (T8.1)
// Content tables are admin-only (RLS); users read them only through RPCs
// that hide locked pages. Unlocks are written only by the DB, the panel just
// counts them (numbers, never who).
// ============================================================

function fail(error: { code?: string; message?: string } | null, fallback: string): never {
  // P0001 = RAISE EXCEPTION from our triggers/RPCs: the message is already in Polish.
  throw new Error(error?.code === 'P0001' && error.message ? error.message : fallback)
}

function byKey<T, K extends string>(rows: T[], key: (row: T) => K): Map<K, T[]> {
  const out = new Map<K, T[]>()
  for (const row of rows) {
    const k = key(row)
    const list = out.get(k) ?? []
    list.push(row)
    out.set(k, list)
  }
  return out
}

// =============================================
// NOTEBOOKS
// =============================================

/** All notebooks in shelf order, with their paths and page counts. */
export async function getNotebooks(): Promise<NotebookListItem[]> {
  const [nbRes, pathsRes, pagesRes] = await Promise.all([
    supabase.from('notebooks').select('*').order('position').order('created_at'),
    supabase.from('notebook_paths').select('notebook_id, path_id'),
    supabase.from('notebook_pages').select('notebook_id, is_published'),
  ])
  if (nbRes.error || pathsRes.error || pagesRes.error) throw new Error('Nie udało się pobrać zeszytów.')

  const paths = byKey(pathsRes.data ?? [], r => r.notebook_id as string)
  const pages = byKey(pagesRes.data ?? [], r => r.notebook_id as string)
  return (nbRes.data as Notebook[]).map(nb => ({
    ...nb,
    path_ids: (paths.get(nb.id) ?? []).map(r => r.path_id as string),
    page_count: pages.get(nb.id)?.length ?? 0,
    published_count: (pages.get(nb.id) ?? []).filter(p => p.is_published).length,
  }))
}

function assertSettings(s: NotebookSettings) {
  if (!s.name.trim()) throw new Error('Nazwa zeszytu nie może być pusta.')
}

async function setNotebookPaths(notebookId: string, current: string[], next: string[]) {
  const removed = current.filter(id => !next.includes(id))
  const added = next.filter(id => !current.includes(id))
  if (removed.length) {
    const { error } = await supabase.from('notebook_paths').delete().eq('notebook_id', notebookId).in('path_id', removed)
    if (error) fail(error, 'Nie udało się zapisać ścieżek zeszytu.')
  }
  if (added.length) {
    const { error } = await supabase
      .from('notebook_paths')
      .insert(added.map(path_id => ({ notebook_id: notebookId, path_id })))
    if (error) fail(error, 'Nie udało się zapisać ścieżek zeszytu.')
  }
}

/** New notebook at the end of the shelf. */
export async function createNotebook(settings: NotebookSettings): Promise<Notebook> {
  assertSettings(settings)
  const { data: last } = await supabase
    .from('notebooks')
    .select('position')
    .order('position', { ascending: false })
    .limit(1)
    .maybeSingle()

  const { data, error } = await supabase
    .from('notebooks')
    .insert({ name: settings.name.trim(), color_key: settings.color_key, position: (last?.position ?? 0) + 1 })
    .select('*')
    .single()
  if (error) fail(error, 'Nie udało się utworzyć zeszytu.')

  const notebook = data as Notebook
  try {
    await setNotebookPaths(notebook.id, [], settings.pathIds)
  } catch (err) {
    // Do not leave a half-made notebook behind (e.g. a full shelf).
    await supabase.from('notebooks').delete().eq('id', notebook.id)
    throw err
  }
  return notebook
}

export async function updateNotebook(id: string, currentPathIds: string[], settings: NotebookSettings): Promise<void> {
  assertSettings(settings)
  const { error } = await supabase
    .from('notebooks')
    .update({ name: settings.name.trim(), color_key: settings.color_key })
    .eq('id', id)
  if (error) fail(error, 'Nie udało się zapisać zeszytu.')
  await setNotebookPaths(id, currentPathIds, settings.pathIds)
}

/** Only the colour (colour swap between notebooks). */
export async function setNotebooksColor(ids: string[], colorKey: NotebookColorKey): Promise<void> {
  if (ids.length === 0) return
  const { error } = await supabase.from('notebooks').update({ color_key: colorKey }).in('id', ids)
  if (error) fail(error, 'Nie udało się zamienić kolorów zeszytów.')
}

/** Cascades: pages, reward links and users' unlocks. */
export async function deleteNotebook(id: string): Promise<void> {
  const { error } = await supabase.from('notebooks').delete().eq('id', id)
  if (error) fail(error, 'Nie udało się usunąć zeszytu.')
}

/** New shelf order (ids from the top). */
export async function reorderNotebooks(ids: string[]): Promise<void> {
  const { error } = await supabase.rpc('reorder_notebooks', { p_ids: ids })
  if (error) fail(error, 'Nie udało się zapisać kolejności zeszytów.')
}

export async function getShelfStatus(): Promise<ShelfStatus> {
  const { data, error } = await supabase.rpc('get_notebook_shelf_status')
  if (error) fail(error, 'Nie udało się pobrać stanu półek.')
  return (data ?? []) as ShelfStatus
}

// =============================================
// PAGES
// =============================================

type PageRow = Omit<NotebookPage, 'module_ids' | 'unlock_count'>

async function withLinksAndCounts(rows: PageRow[]): Promise<NotebookPage[]> {
  const ids = rows.map(r => r.id)
  if (ids.length === 0) return []
  const [linksRes, unlocksRes] = await Promise.all([
    supabase.from('notebook_page_modules').select('page_id, module_id').in('page_id', ids),
    supabase.from('user_page_unlocks').select('page_id').in('page_id', ids),
  ])
  if (linksRes.error || unlocksRes.error) throw new Error('Nie udało się pobrać stron zeszytu.')

  const links = byKey(linksRes.data ?? [], r => r.page_id as string)
  const unlocks = byKey(unlocksRes.data ?? [], r => r.page_id as string)
  return rows.map(r => ({
    ...r,
    module_ids: (links.get(r.id) ?? []).map(l => l.module_id as string),
    unlock_count: unlocks.get(r.id)?.length ?? 0,
  }))
}

const PAGE_COLUMNS = 'id, notebook_id, title, body, is_published, updated_at'

export async function getNotebookPages(notebookId: string): Promise<NotebookPage[]> {
  const { data, error } = await supabase
    .from('notebook_pages')
    .select(PAGE_COLUMNS)
    .eq('notebook_id', notebookId)
    .order('created_at')
  if (error) fail(error, 'Nie udało się pobrać stron zeszytu.')
  return withLinksAndCounts((data ?? []) as PageRow[])
}

/** Every page (all notebooks) — for attaching an existing page as a module reward. */
export async function getAllPages(): Promise<NotebookPage[]> {
  const { data, error } = await supabase.from('notebook_pages').select(PAGE_COLUMNS).order('created_at')
  if (error) fail(error, 'Nie udało się pobrać stron zeszytów.')
  return withLinksAndCounts((data ?? []) as PageRow[])
}

/** Pages rewarded by a module. */
export async function getModuleRewardPages(moduleId: string): Promise<NotebookPage[]> {
  const { data: links, error } = await supabase.from('notebook_page_modules').select('page_id').eq('module_id', moduleId)
  if (error) fail(error, 'Nie udało się pobrać nagród modułu.')
  const ids = (links ?? []).map(l => l.page_id as string)
  if (ids.length === 0) return []
  const { data, error: pagesError } = await supabase.from('notebook_pages').select(PAGE_COLUMNS).in('id', ids).order('created_at')
  if (pagesError) fail(pagesError, 'Nie udało się pobrać nagród modułu.')
  return withLinksAndCounts((data ?? []) as PageRow[])
}

async function setPageModules(pageId: string, moduleIds: string[]) {
  const { data: current, error } = await supabase.from('notebook_page_modules').select('module_id').eq('page_id', pageId)
  if (error) fail(error, 'Nie udało się zapisać modułów strony.')
  const have = (current ?? []).map(r => r.module_id as string)
  const removed = have.filter(id => !moduleIds.includes(id))
  const added = moduleIds.filter(id => !have.includes(id))
  if (removed.length) {
    const res = await supabase.from('notebook_page_modules').delete().eq('page_id', pageId).in('module_id', removed)
    if (res.error) fail(res.error, 'Nie udało się zapisać modułów strony.')
  }
  if (added.length) {
    const res = await supabase.from('notebook_page_modules').insert(added.map(module_id => ({ page_id: pageId, module_id })))
    if (res.error) fail(res.error, 'Nie udało się zapisać modułów strony.')
  }
}

/** Creates (pageId = null) or updates a page together with its reward modules. Returns the page id. */
export async function savePage(notebookId: string, pageId: string | null, input: NotebookPageInput): Promise<string> {
  if (input.is_published && (!input.title.trim() || !input.body.trim())) {
    throw new Error('Opublikowana strona musi mieć tytuł i treść.')
  }
  const { data: { user } } = await supabase.auth.getUser()
  const row = {
    notebook_id: notebookId,
    title: input.title.trim(),
    body: input.body,
    is_published: input.is_published,
    updated_by: user?.id ?? null,
  }

  let id = pageId
  if (id) {
    const { error } = await supabase.from('notebook_pages').update(row).eq('id', id)
    if (error) fail(error, 'Nie udało się zapisać strony.')
  } else {
    const { data, error } = await supabase.from('notebook_pages').insert(row).select('id').single()
    if (error) fail(error, 'Nie udało się utworzyć strony.')
    id = data.id as string
  }
  await setPageModules(id, input.moduleIds)
  return id
}

/** Cascades: reward links and users' unlocks of this page. */
export async function deletePage(id: string): Promise<void> {
  const { error } = await supabase.from('notebook_pages').delete().eq('id', id)
  if (error) fail(error, 'Nie udało się usunąć strony.')
}

export async function linkPageModule(pageId: string, moduleId: string): Promise<void> {
  const { error } = await supabase
    .from('notebook_page_modules')
    .upsert({ page_id: pageId, module_id: moduleId }, { onConflict: 'page_id,module_id', ignoreDuplicates: true })
  if (error) fail(error, 'Nie udało się podpiąć strony.')
}

export async function unlinkPageModule(pageId: string, moduleId: string): Promise<void> {
  const { error } = await supabase.from('notebook_page_modules').delete().eq('page_id', pageId).eq('module_id', moduleId)
  if (error) fail(error, 'Nie udało się odpiąć strony.')
}
