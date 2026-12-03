-- =============================================================================
-- RELME — database backup, part 1/3: extensions, types, tables, constraints
-- =============================================================================
-- Snapshot of the LIVE Supabase dev DB (public schema + quiz-media bucket).
-- Run order for a full rebuild: 01_schema.sql -> 02_functions.sql -> 03_policies.sql
--
-- RULE: any change to the database MUST be reflected in these files in the same
-- task (update the relevant statement in place, do not append migrations).
-- Last synced with live DB: 2026-12-03 (T8.2 pytania otwarte)
--
-- Not part of the rebuild: schema backup_t53_20261111 (one-off copy of the quiz
-- tables taken before the T5.3 migration; no access for anon/authenticated).
-- =============================================================================

-- ---------- Extensions ----------
CREATE EXTENSION IF NOT EXISTS "pg_stat_statements";
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";
CREATE EXTENSION IF NOT EXISTS "pgcrypto";
CREATE EXTENSION IF NOT EXISTS "supabase_vault";

-- ---------- Enum types ----------
CREATE TYPE public.app_role AS ENUM ('user', 'mentor', 'admin');
CREATE TYPE public.question_type_enum AS ENUM ('single', 'multi', 'scale');

-- ---------- Tables ----------
CREATE TABLE public.profiles (
  id uuid NOT NULL,
  first_name text,
  last_name text,
  date_of_birth date,
  gender text,
  avatar_url text,
  created_at timestamp with time zone NOT NULL DEFAULT timezone('utc'::text, now()),
  updated_at timestamp with time zone NOT NULL DEFAULT timezone('utc'::text, now())
);

CREATE TABLE public.user_roles (
  user_id uuid NOT NULL,
  role app_role NOT NULL DEFAULT 'user'::app_role,
  created_at timestamp with time zone NOT NULL DEFAULT timezone('utc'::text, now()),
  updated_at timestamp with time zone NOT NULL DEFAULT timezone('utc'::text, now())
);

CREATE TABLE public.user_quiz_status (
  user_id uuid NOT NULL,
  quiz_completed boolean NOT NULL DEFAULT false,
  completed_at timestamp with time zone,
  created_at timestamp with time zone NOT NULL DEFAULT now()
);

CREATE TABLE public.subscriptions (
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  tier text NOT NULL,
  created_at timestamp with time zone DEFAULT now(),
  updated_at timestamp with time zone DEFAULT now()
);

CREATE TABLE public.media_assets (
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  file_url text NOT NULL,
  name text,
  created_at timestamp with time zone NOT NULL DEFAULT now()
);

CREATE TABLE public.quiz_paths (
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  name text NOT NULL,
  description text,
  created_at timestamp with time zone NOT NULL DEFAULT now()
);

CREATE TABLE public.tags (
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  slug text NOT NULL,
  color text,
  is_scored boolean NOT NULL DEFAULT false,
  created_at timestamp with time zone NOT NULL DEFAULT now()
);

CREATE TABLE public.questions (
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  content text NOT NULL,
  question_type question_type_enum NOT NULL,
  media_id uuid,
  path_id uuid,
  created_at timestamp with time zone NOT NULL DEFAULT now()
);

CREATE TABLE public.answers (
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  question_id uuid NOT NULL,
  content text NOT NULL,
  target_path_id uuid,
  next_question_id uuid,
  created_at timestamp with time zone NOT NULL DEFAULT now()
);

CREATE TABLE public.answer_tags (
  answer_id uuid NOT NULL,
  tag_id uuid NOT NULL,
  points integer NOT NULL DEFAULT 0,
  created_at timestamp with time zone NOT NULL DEFAULT now()
);

-- Quiz uses the same CMS-style versioning model as modules (T5.3):
--   quiz_draft (admin working layout, autosaved) + the question/tag library
--   (working copy of the content) → quiz_versions (named immutable packages:
--   layout + frozen questions/answers/tag points). Users get only the 'live'
--   version; status 'draft' here means "saved, never published".
CREATE TABLE public.quiz_versions (
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  name text NOT NULL DEFAULT 'Nowy Draft'::text,
  status text NOT NULL DEFAULT 'draft'::text,
  layout_data jsonb NOT NULL DEFAULT '[]'::jsonb,
  question_count integer NOT NULL DEFAULT 0,
  created_at timestamp with time zone DEFAULT now(),
  published_at timestamp with time zone,
  created_by uuid,
  content jsonb NOT NULL,
  version_number integer NOT NULL
);
COMMENT ON COLUMN public.quiz_versions.content IS 'Frozen package built by build_quiz_version_content(): {questions: {id: {id, content, question_type, media_url, answers: [{id, content, tags: [{tag_id, tag_slug, points, is_scored}]}]}}, tags: [{id, slug, color, is_scored}]}.';

-- Single-row working draft of the quiz layout.
CREATE TABLE public.quiz_draft (
  id boolean NOT NULL DEFAULT true,
  layout_data jsonb NOT NULL DEFAULT '[]'::jsonb,
  revision integer NOT NULL DEFAULT 0,
  updated_by uuid,
  updated_at timestamp with time zone NOT NULL DEFAULT now()
);
COMMENT ON COLUMN public.quiz_draft.revision IS 'Optimistic lock: incremented on every save; a save with a stale revision is rejected (SQLSTATE RL409). 0 = never saved from the admin panel.';

CREATE TABLE public.quiz_submissions (
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  user_id uuid,
  version_id uuid,
  created_at timestamp with time zone DEFAULT now(),
  completed_at timestamp with time zone DEFAULT now(),
  computed_result jsonb DEFAULT '{}'::jsonb,
  payment_status text DEFAULT 'unpaid'::text
);

CREATE TABLE public.submission_answers (
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  submission_id uuid,
  question_id uuid,
  selected_answer_ids uuid[] NOT NULL,
  snapshot jsonb NOT NULL,
  created_at timestamp with time zone DEFAULT now()
);

-- Modules use a CMS-style versioning model (T5.2):
--   modules (metadata + live pointer) → module_drafts (admin working copy)
--   → module_versions (named immutable snapshots). A published module never
--   disappears: its live version can only be replaced by another version.
-- flow_data shape: {schema_version: 2, views: [{id, block_type, config}]} — linear
-- list of views, block logic/sub-views live inside config.
CREATE TABLE public.modules (
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  title text NOT NULL,
  description text,
  cover_media_id uuid,
  created_by uuid,
  created_at timestamp with time zone NOT NULL DEFAULT now(),
  updated_at timestamp with time zone NOT NULL DEFAULT now(),
  live_version_id uuid,
  kind text NOT NULL DEFAULT 'lesson'::text
);
COMMENT ON COLUMN public.modules.kind IS 'Module format: lesson (knowledge + exercises), knowledge (knowledge only), exercise (exercises only). Drives the icon on the path.';
COMMENT ON TABLE public.modules IS 'Moduły Wiedzy — metadane modułu i wskaźnik na wersję live (to, co widzą użytkownicy).';
COMMENT ON COLUMN public.modules.live_version_id IS 'Live version; NULL = never published. Once set it can only be replaced, never cleared.';

CREATE TABLE public.module_drafts (
  module_id uuid NOT NULL,
  flow_data jsonb NOT NULL DEFAULT '{"views": [], "schema_version": 2}'::jsonb,
  revision integer NOT NULL DEFAULT 0,
  updated_by uuid,
  updated_at timestamp with time zone NOT NULL DEFAULT now()
);
COMMENT ON TABLE public.module_drafts IS 'Szkic modułu (kopia robocza admina, autozapis). Tylko dla adminów, zapis przez save_module_draft_rpc.';
COMMENT ON COLUMN public.module_drafts.revision IS 'Optimistic lock: incremented on every save; a save with a stale revision is rejected (SQLSTATE RL409).';

CREATE TABLE public.module_versions (
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  module_id uuid NOT NULL,
  version_number integer NOT NULL,
  name text NOT NULL,
  flow_data jsonb NOT NULL,
  created_by uuid,
  created_at timestamp with time zone NOT NULL DEFAULT now(),
  published_at timestamp with time zone
);
COMMENT ON TABLE public.module_versions IS 'Nazwane, niezmienne wersje modułu. Wersji, która była kiedykolwiek opublikowana, nie da się usunąć.';
COMMENT ON COLUMN public.module_versions.published_at IS 'First publication; NOT NULL = was live at least once (then the version is protected from deletion).';

CREATE TABLE public.module_progress (
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  module_id uuid NOT NULL,
  current_node_id text NOT NULL,
  completed_at timestamp with time zone,
  collected_tags jsonb DEFAULT '{}'::jsonb,
  created_at timestamp with time zone NOT NULL DEFAULT now(),
  updated_at timestamp with time zone NOT NULL DEFAULT now(),
  module_version_id uuid NOT NULL
);
COMMENT ON TABLE public.module_progress IS 'Postęp użytkownika w danym module — wersja, bieżący widok i zebrane tagi.';
COMMENT ON COLUMN public.module_progress.current_node_id IS 'Id of the current view in module_versions.flow_data.views.';
COMMENT ON COLUMN public.module_progress.module_version_id IS 'Version the user goes through; kept when a newer version is published.';

-- Poll votes (T6): one vote per user per poll view; written only via cast_poll_vote.
CREATE TABLE public.module_poll_votes (
  user_id uuid NOT NULL,
  module_id uuid NOT NULL,
  view_id text NOT NULL,
  option_id text NOT NULL,
  created_at timestamp with time zone NOT NULL DEFAULT now()
);
COMMENT ON TABLE public.module_poll_votes IS 'Głosy w Sondażu użytkowników (exercise-poll): jeden na użytkownika na widok sondażu.';
COMMENT ON COLUMN public.module_poll_votes.view_id IS 'Id of the poll view in module_versions.flow_data.views.';
COMMENT ON COLUMN public.module_poll_votes.option_id IS 'Id of the picked option in the view config.options (stable across versions).';

-- Paths (T7): every user has ONE path (user_paths, assigned once from the quiz
-- result). paths.layout = PUBLISHED layout of chapters/modules, path_drafts =
-- admin working copy (draft → publish, no numbered versions).
-- layout: {schema_version: 1, chapters: [{id, title, rows, nodes: [{id, module_id,
-- row, col 0..2}], edges: [{from, to}]}]}; an edge = "to needs from", always downward.
CREATE TABLE public.paths (
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  slug text NOT NULL,
  name text NOT NULL,
  description text,
  position integer NOT NULL,
  layout jsonb NOT NULL DEFAULT '{"schema_version": 1, "chapters": []}'::jsonb,
  published_at timestamp with time zone,
  published_by uuid,
  created_at timestamp with time zone NOT NULL DEFAULT now(),
  CONSTRAINT paths_pkey PRIMARY KEY (id),
  CONSTRAINT paths_slug_key UNIQUE (slug),
  CONSTRAINT paths_published_by_fkey FOREIGN KEY (published_by) REFERENCES auth.users(id) ON DELETE SET NULL
);
COMMENT ON TABLE public.paths IS 'Ścieżki rozwoju (slug = tag ścieżki z wyniku quizu). layout = opublikowany układ rozdziałów i modułów.';
COMMENT ON COLUMN public.paths.layout IS 'Published layout: {schema_version: 1, chapters: [{id, title, rows, nodes: [{id, module_id, row, col}], edges: [{from, to}]}]}.';

CREATE TABLE public.path_drafts (
  path_id uuid NOT NULL,
  layout jsonb NOT NULL DEFAULT '{"schema_version": 1, "chapters": []}'::jsonb,
  revision integer NOT NULL DEFAULT 0,
  updated_by uuid,
  updated_at timestamp with time zone NOT NULL DEFAULT now(),
  CONSTRAINT path_drafts_pkey PRIMARY KEY (path_id),
  CONSTRAINT path_drafts_path_id_fkey FOREIGN KEY (path_id) REFERENCES public.paths(id) ON DELETE CASCADE,
  CONSTRAINT path_drafts_updated_by_fkey FOREIGN KEY (updated_by) REFERENCES auth.users(id) ON DELETE SET NULL
);
COMMENT ON TABLE public.path_drafts IS 'Szkic układu ścieżki (kopia robocza admina, autozapis). Zapis przez save_path_draft_rpc.';
COMMENT ON COLUMN public.path_drafts.revision IS 'Optimistic lock: incremented on every save; a save with a stale revision is rejected (SQLSTATE RL409).';

CREATE TABLE public.user_paths (
  user_id uuid NOT NULL,
  path_id uuid NOT NULL,
  assigned_at timestamp with time zone NOT NULL DEFAULT now(),
  CONSTRAINT user_paths_pkey PRIMARY KEY (user_id),
  CONSTRAINT user_paths_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE,
  CONSTRAINT user_paths_path_id_fkey FOREIGN KEY (path_id) REFERENCES public.paths(id) ON DELETE RESTRICT
);
COMMENT ON TABLE public.user_paths IS 'Ścieżka użytkownika (jedna). Nadawana raz, automatycznie z wyniku quizu (trigger na quiz_submissions).';

CREATE TABLE public.module_paths (
  module_id uuid NOT NULL,
  path_id uuid NOT NULL,
  CONSTRAINT module_paths_pkey PRIMARY KEY (module_id, path_id),
  CONSTRAINT module_paths_module_id_fkey FOREIGN KEY (module_id) REFERENCES public.modules(id) ON DELETE CASCADE,
  CONSTRAINT module_paths_path_id_fkey FOREIGN KEY (path_id) REFERENCES public.paths(id) ON DELETE CASCADE
);
COMMENT ON TABLE public.module_paths IS 'Ścieżki, do których moduł wolno dodać. Brak wierszy = moduł uniwersalny (każda ścieżka).';
CREATE INDEX module_paths_path_id_idx ON public.module_paths USING btree (path_id);

-- Rozwój (T8.1): zeszyty działów i ich strony (treść z panelu) + stan użytkownika
-- (odkryte strony, etap wiśni). Użytkownik czyta treść wyłącznie przez RPC (02).
CREATE TABLE public.notebooks (
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  name text NOT NULL,
  color_key text NOT NULL,
  position integer NOT NULL DEFAULT 0,
  created_at timestamp with time zone NOT NULL DEFAULT now(),
  updated_at timestamp with time zone NOT NULL DEFAULT now(),
  CONSTRAINT notebooks_pkey PRIMARY KEY (id),
  CONSTRAINT notebooks_name_check CHECK (btrim(name) <> '' AND char_length(name) <= 40),
  CONSTRAINT notebooks_color_key_check CHECK (color_key IN
    ('coral', 'teal', 'blue', 'berry', 'amber', 'moss', 'plum', 'pink'))
);
COMMENT ON TABLE public.notebooks IS 'Zeszyty działów (Rozwój). Kolejność na półce: position (globalna, wspólna dla ścieżek).';
COMMENT ON COLUMN public.notebooks.color_key IS 'Klucz koloru z palety; mapa klucz → hex (kolor + krawędź) jest w aplikacji mobilnej i panelu.';

CREATE TABLE public.notebook_paths (
  notebook_id uuid NOT NULL,
  path_id uuid NOT NULL,
  CONSTRAINT notebook_paths_pkey PRIMARY KEY (notebook_id, path_id),
  CONSTRAINT notebook_paths_notebook_id_fkey FOREIGN KEY (notebook_id) REFERENCES public.notebooks(id) ON DELETE CASCADE,
  CONSTRAINT notebook_paths_path_id_fkey FOREIGN KEY (path_id) REFERENCES public.paths(id) ON DELETE CASCADE
);
COMMENT ON TABLE public.notebook_paths IS 'Na których ścieżkach stoi zeszyt (max 6 zeszytów na ścieżkę – trigger notebook_paths_limit).';
CREATE INDEX notebook_paths_path_id_idx ON public.notebook_paths USING btree (path_id);

CREATE TABLE public.notebook_pages (
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  notebook_id uuid NOT NULL,
  title text NOT NULL DEFAULT '',
  body text NOT NULL DEFAULT '',
  is_published boolean NOT NULL DEFAULT false,
  created_at timestamp with time zone NOT NULL DEFAULT now(),
  updated_at timestamp with time zone NOT NULL DEFAULT now(),
  updated_by uuid,
  CONSTRAINT notebook_pages_pkey PRIMARY KEY (id),
  CONSTRAINT notebook_pages_notebook_id_fkey FOREIGN KEY (notebook_id) REFERENCES public.notebooks(id) ON DELETE CASCADE,
  CONSTRAINT notebook_pages_updated_by_fkey FOREIGN KEY (updated_by) REFERENCES auth.users(id) ON DELETE SET NULL,
  CONSTRAINT notebook_pages_title_check CHECK (char_length(title) <= 120),
  CONSTRAINT notebook_pages_published_check CHECK (NOT is_published OR (btrim(title) <> '' AND btrim(body) <> ''))
);
COMMENT ON TABLE public.notebook_pages IS 'Strony zeszytów. body w formacie RichText modułów (akapity, **wyróżnienie**, {kolor}…{/}). Szkic (is_published = false) jest niewidoczny dla użytkowników.';
CREATE INDEX notebook_pages_notebook_id_idx ON public.notebook_pages USING btree (notebook_id);

CREATE TABLE public.notebook_page_modules (
  page_id uuid NOT NULL,
  module_id uuid NOT NULL,
  CONSTRAINT notebook_page_modules_pkey PRIMARY KEY (page_id, module_id),
  CONSTRAINT notebook_page_modules_page_id_fkey FOREIGN KEY (page_id) REFERENCES public.notebook_pages(id) ON DELETE CASCADE,
  CONSTRAINT notebook_page_modules_module_id_fkey FOREIGN KEY (module_id) REFERENCES public.modules(id) ON DELETE CASCADE
);
COMMENT ON TABLE public.notebook_page_modules IS 'Nagrody: ukończenie modułu odkrywa stronę (wiele do wielu).';
CREATE INDEX notebook_page_modules_module_id_idx ON public.notebook_page_modules USING btree (module_id);

-- ---------- Tabele: stan użytkownika (zapis tylko baza) ----------
CREATE TABLE public.user_page_unlocks (
  user_id uuid NOT NULL,
  page_id uuid NOT NULL,
  module_id uuid,
  unlocked_at timestamp with time zone NOT NULL DEFAULT now(),
  seen_at timestamp with time zone,
  CONSTRAINT user_page_unlocks_pkey PRIMARY KEY (user_id, page_id),
  CONSTRAINT user_page_unlocks_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE,
  CONSTRAINT user_page_unlocks_page_id_fkey FOREIGN KEY (page_id) REFERENCES public.notebook_pages(id) ON DELETE CASCADE,
  CONSTRAINT user_page_unlocks_module_id_fkey FOREIGN KEY (module_id) REFERENCES public.modules(id) ON DELETE SET NULL
);
COMMENT ON TABLE public.user_page_unlocks IS 'Odkryte strony (na zawsze). module_id = moduł, który odkrył stronę („z modułu: …”). seen_at NULL = „nowa”.';
CREATE INDEX user_page_unlocks_page_id_idx ON public.user_page_unlocks USING btree (page_id);

CREATE TABLE public.user_growth (
  user_id uuid NOT NULL,
  max_stage integer NOT NULL DEFAULT 1,
  celebrated_stage integer NOT NULL DEFAULT 1,
  updated_at timestamp with time zone NOT NULL DEFAULT now(),
  CONSTRAINT user_growth_pkey PRIMARY KEY (user_id),
  CONSTRAINT user_growth_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE,
  CONSTRAINT user_growth_max_stage_check CHECK (max_stage BETWEEN 1 AND 9),
  CONSTRAINT user_growth_celebrated_stage_check CHECK (celebrated_stage BETWEEN 1 AND 9)
);
COMMENT ON TABLE public.user_growth IS 'Wiśnia: najwyższy osiągnięty etap (nigdy nie maleje) i ostatni etap, za który pokazano gratulacje.';

-- Pytania otwarte (T8.2): biblioteka pytań z panelu + odpowiedzi użytkownika.
-- To samo pytanie stoi w dwóch modułach ścieżki: pierwsza odpowiedź = „wtedy”,
-- druga = „teraz”. PRYWATNOŚĆ: odpowiedzi czyta tylko właściciel, admin widzi
-- wyłącznie liczby (get_open_questions_overview).
CREATE TABLE public.open_questions (
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  text text NOT NULL,
  created_at timestamp with time zone NOT NULL DEFAULT now(),
  updated_at timestamp with time zone NOT NULL DEFAULT now(),
  CONSTRAINT open_questions_pkey PRIMARY KEY (id),
  CONSTRAINT open_questions_text_check CHECK (char_length(btrim(text)) BETWEEN 3 AND 200)
);
COMMENT ON TABLE public.open_questions IS 'Biblioteka pytań otwartych. Blok exercise-open-question trzyma tylko question_id; treść jest zawsze stąd.';

CREATE TABLE public.user_open_answers (
  user_id uuid NOT NULL,
  question_id uuid NOT NULL,
  module_id uuid NOT NULL,
  answer text NOT NULL,
  created_at timestamp with time zone NOT NULL DEFAULT now(),
  updated_at timestamp with time zone NOT NULL DEFAULT now(),
  CONSTRAINT user_open_answers_pkey PRIMARY KEY (user_id, question_id, module_id),
  CONSTRAINT user_open_answers_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE,
  CONSTRAINT user_open_answers_question_id_fkey FOREIGN KEY (question_id) REFERENCES public.open_questions(id) ON DELETE RESTRICT,
  CONSTRAINT user_open_answers_answer_check CHECK (char_length(btrim(answer)) BETWEEN 3 AND 1000)
);
COMMENT ON TABLE public.user_open_answers IS 'Odpowiedzi na pytania otwarte (prywatne). Najwyżej 2 na pytanie: wcześniejsza created_at = „wtedy”, późniejsza = „teraz”. Zapis tylko przez save_open_answer.';
CREATE INDEX user_open_answers_question_id_idx ON public.user_open_answers USING btree (question_id);
CREATE INDEX user_open_answers_module_id_idx ON public.user_open_answers USING btree (module_id);

CREATE TABLE public.user_then_now (
  user_id uuid NOT NULL,
  question_id uuid NOT NULL,
  change_text text,
  created_at timestamp with time zone NOT NULL DEFAULT now(),
  updated_at timestamp with time zone NOT NULL DEFAULT now(),
  CONSTRAINT user_then_now_pkey PRIMARY KEY (user_id, question_id),
  CONSTRAINT user_then_now_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE,
  CONSTRAINT user_then_now_question_id_fkey FOREIGN KEY (question_id) REFERENCES public.open_questions(id) ON DELETE RESTRICT,
  CONSTRAINT user_then_now_change_text_check CHECK (change_text IS NULL OR char_length(btrim(change_text)) BETWEEN 3 AND 1000)
);
COMMENT ON TABLE public.user_then_now IS 'Odblokowane porównania „wtedy i teraz” (powstają przy drugiej odpowiedzi). change_text NULL = do uzupełnienia.';
CREATE INDEX user_then_now_question_id_idx ON public.user_then_now USING btree (question_id);

-- ---------- Row Level Security (enabled on every table) ----------
ALTER TABLE public.profiles           ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_roles         ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_quiz_status   ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.subscriptions      ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.media_assets       ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.quiz_paths         ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tags               ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.questions          ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.answers            ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.answer_tags        ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.quiz_versions      ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.quiz_draft         ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.quiz_submissions   ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.submission_answers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.modules            ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.module_drafts      ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.module_versions    ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.module_progress    ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.module_poll_votes  ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.paths              ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.path_drafts        ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_paths         ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.module_paths       ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notebooks          ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notebook_paths     ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notebook_pages     ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notebook_page_modules ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_page_unlocks  ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_growth        ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.open_questions     ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_open_answers  ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_then_now      ENABLE ROW LEVEL SECURITY;

-- ---------- Primary keys ----------
ALTER TABLE public.answer_tags ADD CONSTRAINT answer_tags_pkey PRIMARY KEY (answer_id, tag_id);
ALTER TABLE public.answers ADD CONSTRAINT answers_pkey PRIMARY KEY (id);
ALTER TABLE public.media_assets ADD CONSTRAINT media_assets_pkey PRIMARY KEY (id);
ALTER TABLE public.module_drafts ADD CONSTRAINT module_drafts_pkey PRIMARY KEY (module_id);
ALTER TABLE public.module_poll_votes ADD CONSTRAINT module_poll_votes_pkey PRIMARY KEY (user_id, module_id, view_id);
ALTER TABLE public.module_progress ADD CONSTRAINT module_progress_pkey PRIMARY KEY (id);
ALTER TABLE public.module_versions ADD CONSTRAINT module_versions_pkey PRIMARY KEY (id);
ALTER TABLE public.modules ADD CONSTRAINT modules_pkey PRIMARY KEY (id);
ALTER TABLE public.modules ADD CONSTRAINT modules_kind_check CHECK (kind IN ('lesson', 'knowledge', 'exercise'));
ALTER TABLE public.profiles ADD CONSTRAINT profiles_pkey PRIMARY KEY (id);
ALTER TABLE public.questions ADD CONSTRAINT questions_pkey PRIMARY KEY (id);
ALTER TABLE public.quiz_paths ADD CONSTRAINT quiz_paths_pkey PRIMARY KEY (id);
ALTER TABLE public.quiz_draft ADD CONSTRAINT quiz_draft_pkey PRIMARY KEY (id);
ALTER TABLE public.quiz_submissions ADD CONSTRAINT quiz_submissions_pkey PRIMARY KEY (id);
ALTER TABLE public.quiz_versions ADD CONSTRAINT quiz_versions_pkey PRIMARY KEY (id);
ALTER TABLE public.submission_answers ADD CONSTRAINT submission_answers_pkey PRIMARY KEY (id);
ALTER TABLE public.subscriptions ADD CONSTRAINT subscriptions_pkey PRIMARY KEY (id);
ALTER TABLE public.tags ADD CONSTRAINT tags_pkey PRIMARY KEY (id);
ALTER TABLE public.user_quiz_status ADD CONSTRAINT user_quiz_status_pkey PRIMARY KEY (user_id);
ALTER TABLE public.user_roles ADD CONSTRAINT user_roles_pkey PRIMARY KEY (user_id);

-- ---------- Unique constraints ----------
ALTER TABLE public.module_progress ADD CONSTRAINT module_progress_user_id_module_id_key UNIQUE (user_id, module_id);
ALTER TABLE public.module_versions ADD CONSTRAINT module_versions_id_module_id_key UNIQUE (id, module_id);
ALTER TABLE public.module_versions ADD CONSTRAINT module_versions_module_id_version_number_key UNIQUE (module_id, version_number);
ALTER TABLE public.quiz_versions ADD CONSTRAINT quiz_versions_version_number_key UNIQUE (version_number);
ALTER TABLE public.subscriptions ADD CONSTRAINT subscriptions_user_id_key UNIQUE (user_id);
ALTER TABLE public.tags ADD CONSTRAINT tags_slug_key UNIQUE (slug);

-- ---------- Check constraints ----------
ALTER TABLE public.answers ADD CONSTRAINT answers_branching_check CHECK ((((target_path_id IS NULL) AND (next_question_id IS NULL)) OR ((target_path_id IS NOT NULL) AND (next_question_id IS NULL)) OR ((target_path_id IS NULL) AND (next_question_id IS NOT NULL))));
ALTER TABLE public.module_versions ADD CONSTRAINT module_versions_name_check CHECK (((char_length(btrim(name)) >= 1) AND (char_length(btrim(name)) <= 60)));
ALTER TABLE public.profiles ADD CONSTRAINT profiles_date_of_birth_adult CHECK (((date_of_birth IS NULL) OR (date_of_birth <= ((CURRENT_DATE - '18 years'::interval))::date))) NOT VALID;
ALTER TABLE public.profiles ADD CONSTRAINT profiles_first_name_valid CHECK (((first_name IS NULL) OR (((char_length(btrim(first_name)) >= 2) AND (char_length(btrim(first_name)) <= 60)) AND (btrim(first_name) ~ '^[[:alpha:]][[:alpha:] ''-]{1,59}$'::text))));
ALTER TABLE public.profiles ADD CONSTRAINT profiles_gender_allowed_values CHECK (((gender IS NULL) OR (gender = ANY (ARRAY['male'::text, 'female'::text, 'other'::text]))));
ALTER TABLE public.profiles ADD CONSTRAINT profiles_last_name_valid CHECK (((last_name IS NULL) OR (((char_length(btrim(last_name)) >= 2) AND (char_length(btrim(last_name)) <= 60)) AND (btrim(last_name) ~ '^[[:alpha:]][[:alpha:] ''-]{1,59}$'::text))));
ALTER TABLE public.quiz_draft ADD CONSTRAINT quiz_draft_id_check CHECK (id); -- single row
ALTER TABLE public.quiz_versions ADD CONSTRAINT quiz_versions_name_check CHECK (((char_length(btrim(name)) >= 1) AND (char_length(btrim(name)) <= 50)));
ALTER TABLE public.quiz_versions ADD CONSTRAINT quiz_versions_status_check CHECK ((status = ANY (ARRAY['draft'::text, 'live'::text, 'archived'::text])));
ALTER TABLE public.tags ADD CONSTRAINT tags_color_check CHECK (((color IS NULL) OR (color ~* '^#[0-9a-f]{6}$'::text)));
ALTER TABLE public.tags ADD CONSTRAINT tags_slug_check CHECK (((length(TRIM(BOTH FROM slug)) > 0) AND (length(slug) <= 20)));

-- ---------- Foreign keys ----------
ALTER TABLE public.answer_tags ADD CONSTRAINT answer_tags_answer_id_fkey FOREIGN KEY (answer_id) REFERENCES public.answers(id) ON DELETE CASCADE;
ALTER TABLE public.answer_tags ADD CONSTRAINT answer_tags_tag_id_fkey FOREIGN KEY (tag_id) REFERENCES public.tags(id) ON DELETE CASCADE;
ALTER TABLE public.answers ADD CONSTRAINT answers_next_question_id_fkey FOREIGN KEY (next_question_id) REFERENCES public.questions(id) ON DELETE CASCADE;
ALTER TABLE public.answers ADD CONSTRAINT answers_question_id_fkey FOREIGN KEY (question_id) REFERENCES public.questions(id) ON DELETE CASCADE;
ALTER TABLE public.answers ADD CONSTRAINT answers_target_path_id_fkey FOREIGN KEY (target_path_id) REFERENCES public.quiz_paths(id) ON DELETE CASCADE;
ALTER TABLE public.module_drafts ADD CONSTRAINT module_drafts_module_id_fkey FOREIGN KEY (module_id) REFERENCES public.modules(id) ON DELETE CASCADE;
ALTER TABLE public.module_drafts ADD CONSTRAINT module_drafts_updated_by_fkey FOREIGN KEY (updated_by) REFERENCES auth.users(id) ON DELETE SET NULL;
ALTER TABLE public.module_poll_votes ADD CONSTRAINT module_poll_votes_module_id_fkey FOREIGN KEY (module_id) REFERENCES public.modules(id) ON DELETE CASCADE;
ALTER TABLE public.module_poll_votes ADD CONSTRAINT module_poll_votes_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;
ALTER TABLE public.module_progress ADD CONSTRAINT module_progress_module_id_fkey FOREIGN KEY (module_id) REFERENCES public.modules(id) ON DELETE CASCADE;
ALTER TABLE public.module_progress ADD CONSTRAINT module_progress_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;
ALTER TABLE public.module_progress ADD CONSTRAINT module_progress_version_fkey FOREIGN KEY (module_version_id, module_id) REFERENCES public.module_versions(id, module_id) ON DELETE RESTRICT;
ALTER TABLE public.module_versions ADD CONSTRAINT module_versions_created_by_fkey FOREIGN KEY (created_by) REFERENCES auth.users(id) ON DELETE SET NULL;
ALTER TABLE public.module_versions ADD CONSTRAINT module_versions_module_id_fkey FOREIGN KEY (module_id) REFERENCES public.modules(id) ON DELETE CASCADE;
ALTER TABLE public.modules ADD CONSTRAINT modules_cover_media_id_fkey FOREIGN KEY (cover_media_id) REFERENCES public.media_assets(id) ON DELETE SET NULL;
ALTER TABLE public.modules ADD CONSTRAINT modules_created_by_fkey FOREIGN KEY (created_by) REFERENCES auth.users(id) ON DELETE SET NULL;
-- Composite FK: the live version must belong to this module.
ALTER TABLE public.modules ADD CONSTRAINT modules_live_version_fkey FOREIGN KEY (live_version_id, id) REFERENCES public.module_versions(id, module_id) ON DELETE RESTRICT;
ALTER TABLE public.user_open_answers ADD CONSTRAINT user_open_answers_module_id_fkey FOREIGN KEY (module_id) REFERENCES public.modules(id) ON DELETE RESTRICT;
ALTER TABLE public.profiles ADD CONSTRAINT profiles_id_fkey FOREIGN KEY (id) REFERENCES auth.users(id) ON DELETE CASCADE;
ALTER TABLE public.questions ADD CONSTRAINT questions_media_id_fkey FOREIGN KEY (media_id) REFERENCES public.media_assets(id) ON DELETE SET NULL;
ALTER TABLE public.questions ADD CONSTRAINT questions_path_id_fkey FOREIGN KEY (path_id) REFERENCES public.quiz_paths(id) ON DELETE CASCADE;
ALTER TABLE public.quiz_submissions ADD CONSTRAINT quiz_submissions_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;
ALTER TABLE public.quiz_draft ADD CONSTRAINT quiz_draft_updated_by_fkey FOREIGN KEY (updated_by) REFERENCES auth.users(id) ON DELETE SET NULL;
-- Results must never disappear with a version.
ALTER TABLE public.quiz_submissions ADD CONSTRAINT quiz_submissions_version_id_fkey FOREIGN KEY (version_id) REFERENCES public.quiz_versions(id) ON DELETE RESTRICT;
ALTER TABLE public.quiz_versions ADD CONSTRAINT quiz_versions_created_by_fkey FOREIGN KEY (created_by) REFERENCES auth.users(id);
ALTER TABLE public.submission_answers ADD CONSTRAINT submission_answers_question_id_fkey FOREIGN KEY (question_id) REFERENCES public.questions(id) ON DELETE SET NULL;
ALTER TABLE public.submission_answers ADD CONSTRAINT submission_answers_submission_id_fkey FOREIGN KEY (submission_id) REFERENCES public.quiz_submissions(id) ON DELETE CASCADE;
ALTER TABLE public.subscriptions ADD CONSTRAINT subscriptions_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;
ALTER TABLE public.user_quiz_status ADD CONSTRAINT user_quiz_status_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;
ALTER TABLE public.user_roles ADD CONSTRAINT user_roles_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;

-- ---------- Indexes (other than PK / unique constraints) ----------
CREATE INDEX module_poll_votes_view_idx ON public.module_poll_votes USING btree (module_id, view_id, option_id);
CREATE INDEX module_versions_module_id_idx ON public.module_versions USING btree (module_id);
-- At most one live quiz version.
CREATE UNIQUE INDEX quiz_versions_single_live ON public.quiz_versions USING btree ((true)) WHERE (status = 'live'::text);

-- ---------- Required rows ----------
-- The quiz draft row must exist (save_quiz_draft_rpc only updates it).
INSERT INTO public.quiz_draft (id) VALUES (true) ON CONFLICT (id) DO NOTHING;
-- The 3 paths (slug = path tag of the quiz result) and their drafts (T7).
INSERT INTO public.paths (slug, name, position) VALUES
  ('poznac-siebie',       'Poznać siebie',       1),
  ('poznac-kogos',        'Poznać kogoś',        2),
  ('pielegnowac-relacje', 'Pielęgnować relację', 3)
ON CONFLICT (slug) DO NOTHING;
INSERT INTO public.path_drafts (path_id) SELECT id FROM public.paths ON CONFLICT (path_id) DO NOTHING;

-- ---------- Storage ----------
-- Public bucket for quiz media. (No custom policies exist on storage.objects in the live DB.)
INSERT INTO storage.buckets (id, name, public) VALUES ('quiz-media', 'quiz-media', true)
ON CONFLICT (id) DO NOTHING;
