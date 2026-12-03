import { supabase } from './supabase'
import { OPEN_QUESTION_TEXT_MAX, OPEN_QUESTION_TEXT_MIN, type OpenQuestion } from '../types/openQuestions'

// ============================================================
// Open questions library (T8.2)
// Admin-only table (RLS). Users' answers cannot be read from the panel at
// all; the overview RPC returns just the number of people.
// ============================================================

function fail(error: { code?: string; message?: string } | null, fallback: string): never {
  // P0001 = RAISE EXCEPTION from our triggers/RPCs: the message is already in Polish.
  throw new Error(error?.code === 'P0001' && error.message ? error.message : fallback)
}

function cleanText(text: string): string {
  const value = text.replace(/\s+/g, ' ').trim()
  if (value.length < OPEN_QUESTION_TEXT_MIN || value.length > OPEN_QUESTION_TEXT_MAX) {
    throw new Error(`Pytanie musi mieć od ${OPEN_QUESTION_TEXT_MIN} do ${OPEN_QUESTION_TEXT_MAX} znaków.`)
  }
  return value
}

/** The whole library with uses and answer counts (newest first). */
export async function getOpenQuestions(): Promise<OpenQuestion[]> {
  const { data, error } = await supabase.rpc('get_open_questions_overview')
  if (error) fail(error, 'Nie udało się pobrać pytań otwartych.')
  return (data ?? []) as OpenQuestion[]
}

/** Returns the new question's id. */
export async function createOpenQuestion(text: string): Promise<string> {
  const { data, error } = await supabase.from('open_questions').insert({ text: cleanText(text) }).select('id').single()
  if (error) fail(error, 'Nie udało się dodać pytania.')
  return data.id as string
}

export async function updateOpenQuestion(id: string, text: string): Promise<void> {
  const { error } = await supabase.from('open_questions').update({ text: cleanText(text) }).eq('id', id)
  if (error) fail(error, 'Nie udało się zapisać pytania.')
}

/** The DB refuses when the question is used in a module or has answers. */
export async function deleteOpenQuestion(id: string): Promise<void> {
  const { error } = await supabase.from('open_questions').delete().eq('id', id)
  if (error) fail(error, 'Nie udało się usunąć pytania.')
}
