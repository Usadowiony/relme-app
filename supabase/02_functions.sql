-- =============================================================================
-- RELME — database backup, part 2/3: functions, RPCs and triggers
-- =============================================================================
-- Run after 01_schema.sql. Policies (03_policies.sql) depend on has_role().
-- Includes triggers on auth.users (new-user bootstrap) and the DDL event trigger
-- that auto-enables RLS on new public tables.
-- RULE: update in place whenever a function/trigger changes in the live DB.
-- Last synced with live DB: 2026-12-03 (T8.2 pytania otwarte)
-- =============================================================================

-- ---------- Role helper (used by all admin policies) ----------
CREATE OR REPLACE FUNCTION public.has_role(requested_role app_role)
 RETURNS boolean
 LANGUAGE sql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT EXISTS (
    SELECT 1 FROM public.user_roles
    WHERE user_id = auth.uid() AND role = requested_role
  );
$function$;

-- ---------- New-user bootstrap triggers (on auth.users) ----------
CREATE OR REPLACE FUNCTION public.handle_new_user_profile()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  user_meta jsonb := coalesce(new.raw_user_meta_data, '{}'::jsonb);
  meta_full_name text := nullif(trim(coalesce(user_meta->>'full_name', user_meta->>'name')), '');
  meta_given_name text := nullif(trim(coalesce(user_meta->>'given_name', split_part(meta_full_name, ' ', 1))), '');
  derived_family_name text :=
    case
      when meta_full_name is not null and strpos(meta_full_name, ' ') > 0 then trim(substr(meta_full_name, strpos(meta_full_name, ' ') + 1))
      else null
    end;
  meta_family_name text := nullif(trim(coalesce(user_meta->>'family_name', derived_family_name)), '');
  meta_gender text := nullif(trim(user_meta->>'gender'), '');
  meta_avatar_url text := nullif(trim(coalesce(user_meta->>'avatar_url', user_meta->>'picture')), '');
  meta_birthdate_text text := nullif(trim(coalesce(user_meta->>'birthdate', user_meta->>'date_of_birth')), '');
  meta_birthdate date;
begin
  if meta_birthdate_text ~ '^\d{4}-\d{2}-\d{2}$' then
    meta_birthdate := meta_birthdate_text::date;
  end if;

  insert into public.profiles (id, first_name, last_name, date_of_birth, gender, avatar_url)
  values (new.id, meta_given_name, meta_family_name, meta_birthdate, meta_gender, meta_avatar_url)
  on conflict (id) do update
  set
    first_name = coalesce(public.profiles.first_name, excluded.first_name),
    last_name = coalesce(public.profiles.last_name, excluded.last_name),
    date_of_birth = coalesce(public.profiles.date_of_birth, excluded.date_of_birth),
    gender = coalesce(public.profiles.gender, excluded.gender),
    avatar_url = coalesce(public.profiles.avatar_url, excluded.avatar_url);

  return new;
end;
$function$;

CREATE OR REPLACE FUNCTION public.handle_new_user_role()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  INSERT INTO public.user_roles (user_id, role)
  VALUES (new.id, 'user')
  ON CONFLICT (user_id) DO NOTHING;

  RETURN new;
END;
$function$;

CREATE OR REPLACE FUNCTION public.handle_new_user_quiz_status()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  INSERT INTO public.user_quiz_status (user_id)
  VALUES (NEW.id)
  ON CONFLICT (user_id) DO NOTHING;
  RETURN NEW;
END;
$function$;

CREATE OR REPLACE FUNCTION public.set_profile_updated_at()
 RETURNS trigger
 LANGUAGE plpgsql
AS $function$
begin
  new.updated_at = timezone('utc', now());
  return new;
end;
$function$;

-- ---------- User / subscription RPCs ----------
CREATE OR REPLACE FUNCTION public.assign_subscription_tier(selected_tier text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  IF selected_tier NOT IN ('free', 'premium') THEN
    RAISE EXCEPTION 'Invalid tier: %', selected_tier;
  END IF;

  IF EXISTS (SELECT 1 FROM public.subscriptions WHERE user_id = auth.uid()) THEN
    RAISE EXCEPTION 'Subscription already exists for this user';
  END IF;

  INSERT INTO public.subscriptions (user_id, tier)
  VALUES (auth.uid(), selected_tier);
END;
$function$;

CREATE OR REPLACE FUNCTION public.complete_quiz()
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  UPDATE public.user_quiz_status
  SET quiz_completed = true,
      completed_at   = now()
  WHERE user_id = auth.uid()
    AND quiz_completed = false;
END;
$function$;

-- ---------- Quiz versioning (T5.3) ----------
-- A quiz version is ONE frozen package (layout + questions + answers + tag
-- points). Library edits reach users only after a new version is published.

-- Builds the package for a layout from the current library:
-- { questions: { "<id>": { id, content, question_type, media_url,
--                          answers: [ { id, content, tags: [ { tag_id, tag_slug, points, is_scored } ] } ] } },
--   tags: [ { id, slug, color, is_scored } ] }
-- Answers are ordered like in the app (created_at).
CREATE OR REPLACE FUNCTION public.build_quiz_version_content(p_layout jsonb)
 RETURNS jsonb LANGUAGE sql STABLE SET search_path TO 'public'
AS $function$
  WITH qids AS (
    SELECT DISTINCT (q #>> '{}')::uuid AS id
    FROM jsonb_path_query(p_layout, 'lax $.**.question_id') AS q
  ),
  ans AS (
    SELECT a.question_id,
           jsonb_agg(jsonb_build_object(
             'id', a.id,
             'content', a.content,
             'tags', COALESCE((
               SELECT jsonb_agg(jsonb_build_object('tag_id', t.id, 'tag_slug', t.slug, 'points', at.points, 'is_scored', t.is_scored) ORDER BY t.slug)
               FROM public.answer_tags at JOIN public.tags t ON t.id = at.tag_id
               WHERE at.answer_id = a.id
             ), '[]'::jsonb)
           ) ORDER BY a.created_at, a.id) AS answers
    FROM public.answers a JOIN qids ON qids.id = a.question_id
    GROUP BY a.question_id
  ),
  used_tags AS (
    SELECT DISTINCT t.id, t.slug, t.color, t.is_scored
    FROM public.answers a
    JOIN qids ON qids.id = a.question_id
    JOIN public.answer_tags at ON at.answer_id = a.id
    JOIN public.tags t ON t.id = at.tag_id
  )
  SELECT jsonb_build_object(
    'questions', COALESCE((
      SELECT jsonb_object_agg(q.id::text, jsonb_build_object(
        'id', q.id,
        'content', q.content,
        'question_type', q.question_type::text,
        'media_url', ma.file_url,
        'answers', COALESCE(ans.answers, '[]'::jsonb)
      ))
      FROM public.questions q
      JOIN qids ON qids.id = q.id
      LEFT JOIN public.media_assets ma ON ma.id = q.media_id
      LEFT JOIN ans ON ans.question_id = q.id
    ), '{}'::jsonb),
    'tags', COALESCE((
      SELECT jsonb_agg(jsonb_build_object('id', id, 'slug', slug, 'color', color, 'is_scored', is_scored) ORDER BY slug)
      FROM used_tags
    ), '[]'::jsonb)
  );
$function$;

-- Versions are immutable; status moves only draft→live, live→archived, archived→live;
-- a version that was ever live or has results cannot be deleted.
CREATE OR REPLACE FUNCTION public.quiz_versions_guard()
 RETURNS trigger LANGUAGE plpgsql SET search_path TO 'public'
AS $function$
BEGIN
  IF TG_OP = 'UPDATE' THEN
    IF NEW.name IS DISTINCT FROM OLD.name
       OR NEW.layout_data IS DISTINCT FROM OLD.layout_data
       OR NEW.content IS DISTINCT FROM OLD.content
       OR NEW.version_number IS DISTINCT FROM OLD.version_number
       OR NEW.question_count IS DISTINCT FROM OLD.question_count
       OR NEW.created_at IS DISTINCT FROM OLD.created_at
       OR NEW.created_by IS DISTINCT FROM OLD.created_by THEN
      RAISE EXCEPTION 'Zapisana wersja quizu nie może być zmieniana.';
    END IF;
    IF NEW.status IS DISTINCT FROM OLD.status AND NOT (
         (OLD.status = 'draft' AND NEW.status = 'live')
      OR (OLD.status = 'live' AND NEW.status = 'archived')
      OR (OLD.status = 'archived' AND NEW.status = 'live')
    ) THEN
      RAISE EXCEPTION 'Niedozwolona zmiana statusu wersji: % -> %.', OLD.status, NEW.status;
    END IF;
    IF OLD.published_at IS NOT NULL AND NEW.published_at IS NULL THEN
      RAISE EXCEPTION 'Nie można cofnąć informacji o publikacji wersji.';
    END IF;
    RETURN NEW;
  END IF;

  IF OLD.status <> 'draft' OR OLD.published_at IS NOT NULL THEN
    RAISE EXCEPTION 'Nie można usunąć wersji, która była opublikowana.';
  END IF;
  IF EXISTS (SELECT 1 FROM public.quiz_submissions WHERE version_id = OLD.id) THEN
    RAISE EXCEPTION 'Nie można usunąć wersji, do której są zapisane wyniki użytkowników.';
  END IF;
  RETURN OLD;
END;
$function$;

-- Autosave of the working layout. SQLSTATE RL409 = changed elsewhere meanwhile.
CREATE OR REPLACE FUNCTION public.save_quiz_draft_rpc(p_layout jsonb, p_expected_revision integer)
 RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE
  v_revision integer;
BEGIN
  IF NOT public.has_role('admin') THEN
    RAISE EXCEPTION 'Brak uprawnień administratora.';
  END IF;
  IF jsonb_typeof(p_layout) IS DISTINCT FROM 'array' THEN
    RAISE EXCEPTION 'Nieprawidłowa struktura układu quizu.';
  END IF;

  UPDATE public.quiz_draft
     SET layout_data = p_layout, revision = revision + 1, updated_by = auth.uid(), updated_at = now()
   WHERE id AND revision = p_expected_revision
  RETURNING revision INTO v_revision;

  IF v_revision IS NULL THEN
    RAISE EXCEPTION 'Szkic quizu został zmieniony w innym oknie lub przez inną osobę.' USING ERRCODE = 'RL409';
  END IF;
  RETURN v_revision;
END;
$function$;

-- Saves the WHOLE package (draft layout + current library content) as a new,
-- named version. The content is built on the server, never sent by the client.
CREATE OR REPLACE FUNCTION public.create_quiz_version_rpc(p_name text, p_expected_revision integer)
 RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE
  v_draft public.quiz_draft%ROWTYPE;
  v_number integer;
  v_id uuid;
BEGIN
  IF NOT public.has_role('admin') THEN
    RAISE EXCEPTION 'Brak uprawnień administratora.';
  END IF;
  IF p_name IS NULL OR char_length(btrim(p_name)) NOT BETWEEN 1 AND 50 THEN
    RAISE EXCEPTION 'Nazwa wersji musi mieć od 1 do 50 znaków.';
  END IF;

  -- Locks the draft row: one version save at a time, stable numbering.
  SELECT * INTO v_draft FROM public.quiz_draft WHERE id FOR UPDATE;
  IF v_draft.revision IS DISTINCT FROM p_expected_revision THEN
    RAISE EXCEPTION 'Szkic quizu został zmieniony w innym oknie lub przez inną osobę.' USING ERRCODE = 'RL409';
  END IF;

  SELECT COALESCE(MAX(version_number), 0) + 1 INTO v_number FROM public.quiz_versions;

  INSERT INTO public.quiz_versions (name, status, layout_data, content, question_count, version_number, created_by)
  VALUES (
    btrim(p_name),
    'draft',
    v_draft.layout_data,
    public.build_quiz_version_content(v_draft.layout_data),
    (SELECT count(*) FROM jsonb_path_query(v_draft.layout_data, 'lax $.**.question_id')),
    v_number,
    auth.uid()
  )
  RETURNING id INTO v_id;

  RETURN v_id;
END;
$function$;

-- Same name/argument as before (compatibility), now admin-checked and guarded.
-- Makes a saved version live; the previous live version becomes archived.
-- Full content validation runs in the admin panel; the DB checks that the
-- package is not empty and contains the tags the result algorithm needs.
CREATE OR REPLACE FUNCTION public.publish_quiz_version_rpc(target_version_id uuid)
 RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE
  v_version public.quiz_versions%ROWTYPE;
  v_slugs text[];
BEGIN
  IF NOT public.has_role('admin') THEN
    RAISE EXCEPTION 'Brak uprawnień administratora.';
  END IF;

  SELECT * INTO v_version FROM public.quiz_versions WHERE id = target_version_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Wersja nie istnieje.';
  END IF;
  IF v_version.status = 'live' THEN
    RAISE EXCEPTION 'Ta wersja jest już opublikowana.';
  END IF;
  IF v_version.content->'questions' = '{}'::jsonb THEN
    RAISE EXCEPTION 'Nie można opublikować wersji bez pytań.';
  END IF;

  SELECT array_agg(t->>'slug') INTO v_slugs FROM jsonb_array_elements(v_version.content->'tags') t;
  IF NOT (v_slugs && ARRAY['poznac-siebie', 'poznac-kogos', 'pielegnowac-relacje']
      AND v_slugs && ARRAY['bezp-styl', 'lek-styl', 'unik-styl']
      AND v_slugs && ARRAY['part-bezp-styl', 'part-unik-styl', 'part-lek-styl']) THEN
    RAISE EXCEPTION 'Wersja nie zawiera oznaczeń potrzebnych do wyliczenia wyniku (ścieżka, styl użytkownika, styl partnera).';
  END IF;

  UPDATE public.quiz_versions SET status = 'archived' WHERE status = 'live';
  UPDATE public.quiz_versions
     SET status = 'live', published_at = COALESCE(published_at, now())
   WHERE id = target_version_id;
END;
$function$;

-- Removes a version that was never published and has no results (guard trigger).
CREATE OR REPLACE FUNCTION public.delete_quiz_version_rpc(p_version_id uuid)
 RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
BEGIN
  IF NOT public.has_role('admin') THEN
    RAISE EXCEPTION 'Brak uprawnień administratora.';
  END IF;
  DELETE FROM public.quiz_versions WHERE id = p_version_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Wersja nie istnieje.';
  END IF;
END;
$function$;

CREATE OR REPLACE FUNCTION public.save_question_with_answers_rpc(payload jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
AS $function$
DECLARE
    v_question_id uuid;
    v_media_id uuid;
    v_existing_media_id uuid;
    v_answer jsonb;
    v_tag jsonb;
    v_answer_id uuid;
    v_existing_answers uuid[];
    v_payload_answer_ids uuid[];
BEGIN
    -- Extract or handle media
    IF payload->'question'->>'media_url' IS NOT NULL THEN
        SELECT id INTO v_existing_media_id FROM public.media_assets WHERE file_url = payload->'question'->>'media_url' LIMIT 1;
        IF v_existing_media_id IS NOT NULL THEN
            v_media_id := v_existing_media_id;
        ELSE
            INSERT INTO public.media_assets (file_url) VALUES (payload->'question'->>'media_url') RETURNING id INTO v_media_id;
        END IF;
    END IF;

    -- Upsert question
    IF payload->>'questionId' IS NOT NULL THEN
        v_question_id := (payload->>'questionId')::uuid;
        UPDATE public.questions SET
            content = payload->'question'->>'content',
            -- Explicit cast text -> ENUM
            question_type = (payload->'question'->>'question_type')::public.question_type_enum,
            media_id = v_media_id
        WHERE id = v_question_id;
    ELSE
        INSERT INTO public.questions (content, question_type, media_id)
        VALUES (
            payload->'question'->>'content',
            (payload->'question'->>'question_type')::public.question_type_enum,
            v_media_id
        ) RETURNING id INTO v_question_id;
    END IF;

    -- Handle answers
    -- get existing answer ids
    SELECT array_agg(id) INTO v_existing_answers FROM public.answers WHERE question_id = v_question_id;

    -- extract payload answer ids
    SELECT array_agg((a->>'id')::uuid) INTO v_payload_answer_ids
    FROM jsonb_array_elements(payload->'answers') a
    WHERE a->>'id' IS NOT NULL;

    -- delete answers not in payload
    IF v_existing_answers IS NOT NULL THEN
        DELETE FROM public.answers WHERE question_id = v_question_id AND id = ANY(v_existing_answers) AND (v_payload_answer_ids IS NULL OR NOT (id = ANY(v_payload_answer_ids)));
    END IF;

    -- loop answers
    FOR v_answer IN SELECT * FROM jsonb_array_elements(payload->'answers')
    LOOP
        IF v_answer->>'id' IS NOT NULL THEN
            v_answer_id := (v_answer->>'id')::uuid;
            UPDATE public.answers SET content = v_answer->>'content' WHERE id = v_answer_id;
        ELSE
            INSERT INTO public.answers (question_id, content) VALUES (v_question_id, v_answer->>'content') RETURNING id INTO v_answer_id;
        END IF;

        -- delete existing tags for this answer
        DELETE FROM public.answer_tags WHERE answer_id = v_answer_id;

        -- insert new tags
        IF jsonb_typeof(v_answer->'tags') = 'array' THEN
            FOR v_tag IN SELECT * FROM jsonb_array_elements(v_answer->'tags')
            LOOP
                INSERT INTO public.answer_tags (answer_id, tag_id, points)
                VALUES (v_answer_id, (v_tag->>'tag_id')::uuid, COALESCE((v_tag->>'points')::int, 0));
            END LOOP;
        END IF;
    END LOOP;

    RETURN jsonb_build_object('question_id', v_question_id);
EXCEPTION
    WHEN OTHERS THEN
        RAISE;
END;
$function$;

-- ---------- Quiz result submission ----------
-- Same signature/payload as before (web + mobile keep working). The client
-- `snapshot` is IGNORED: the stored snapshot (question, answers, tag points)
-- is rebuilt from quiz_versions.content, and every selected answer is checked
-- against that version.
CREATE OR REPLACE FUNCTION public.submit_quiz_result_rpc(payload jsonb)
 RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE
  v_user_id uuid := auth.uid();
  v_already_completed boolean;
  v_version public.quiz_versions%ROWTYPE;
  v_submission_id uuid;
  ans jsonb;
  v_qid uuid;
  v_question jsonb;
  v_selected uuid[];
  v_seen uuid[] := '{}';
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Brak autoryzacji. Użytkownik nie jest zalogowany.';
  END IF;

  -- Admins may submit repeatedly (testing); users only once.
  IF NOT public.has_role('admin') THEN
    SELECT quiz_completed INTO v_already_completed FROM public.user_quiz_status WHERE user_id = v_user_id;
    IF v_already_completed THEN
      RAISE EXCEPTION 'Użytkownik już ukończył quiz. Nie można wysłać ponownie.';
    END IF;
  END IF;

  -- Live or previously live (someone may finish a quiz started before a new publication).
  SELECT * INTO v_version FROM public.quiz_versions
   WHERE id = (payload->>'version_id')::uuid AND status IN ('live', 'archived');
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Nieprawidłowa lub nieopublikowana wersja quizu.';
  END IF;

  IF jsonb_typeof(payload->'answers') IS DISTINCT FROM 'array' OR jsonb_array_length(payload->'answers') = 0 THEN
    RAISE EXCEPTION 'Brak odpowiedzi do zapisania.';
  END IF;

  INSERT INTO public.quiz_submissions (user_id, version_id, completed_at, payment_status)
  VALUES (v_user_id, v_version.id, now(), 'unpaid')
  RETURNING id INTO v_submission_id;

  FOR ans IN SELECT * FROM jsonb_array_elements(payload->'answers')
  LOOP
    v_qid := (ans->>'question_id')::uuid;
    IF v_qid = ANY (v_seen) THEN
      RAISE EXCEPTION 'Pytanie występuje w odpowiedziach więcej niż raz.';
    END IF;
    v_seen := v_seen || v_qid;

    v_question := v_version.content->'questions'->(v_qid::text);
    IF v_question IS NULL THEN
      RAISE EXCEPTION 'Pytanie nie należy do tej wersji quizu.';
    END IF;

    SELECT array_agg(DISTINCT x::uuid) INTO v_selected
      FROM jsonb_array_elements_text(ans->'selected_answer_ids') x;
    IF v_selected IS NULL OR cardinality(v_selected) = 0 THEN
      RAISE EXCEPTION 'Brak zaznaczonej odpowiedzi dla jednego z pytań.';
    END IF;
    IF (v_question->>'question_type') IN ('single', 'scale') AND cardinality(v_selected) <> 1 THEN
      RAISE EXCEPTION 'To pytanie wymaga dokładnie jednej odpowiedzi.';
    END IF;
    IF EXISTS (
      SELECT 1 FROM unnest(v_selected) s
      WHERE NOT EXISTS (
        SELECT 1 FROM jsonb_array_elements(v_question->'answers') a WHERE (a->>'id')::uuid = s
      )
    ) THEN
      RAISE EXCEPTION 'Wybrana odpowiedź nie należy do pytania.';
    END IF;

    INSERT INTO public.submission_answers (submission_id, question_id, selected_answer_ids, snapshot)
    VALUES (
      v_submission_id,
      -- the library question may have been deleted since the version was saved
      CASE WHEN EXISTS (SELECT 1 FROM public.questions WHERE id = v_qid) THEN v_qid END,
      v_selected,
      jsonb_build_object(
        'question_content', v_question->>'content',
        'question_type', v_question->>'question_type',
        'answers', (
          SELECT jsonb_agg(jsonb_build_object(
            'answer_id', a->>'id',
            'content', a->>'content',
            'tags', COALESCE((
              SELECT jsonb_agg(jsonb_build_object('tag_slug', t->>'tag_slug', 'points', (t->>'points')::int))
              FROM jsonb_array_elements(a->'tags') t
            ), '[]'::jsonb)
          ))
          FROM jsonb_array_elements(v_question->'answers') a
        )
      )
    );
  END LOOP;

  UPDATE public.quiz_submissions
     SET computed_result = public.calculate_diagnostic_result(v_submission_id)
   WHERE id = v_submission_id;

  UPDATE public.user_quiz_status
     SET quiz_completed = true, completed_at = now()
   WHERE user_id = v_user_id;

  RETURN v_submission_id;
END;
$function$;

CREATE OR REPLACE FUNCTION public.calculate_diagnostic_result(v_submission_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
AS $function$
DECLARE
  v_result JSONB;
BEGIN
  WITH extracted_tags AS (
    SELECT
      tag->>'tag_slug' as tag_slug,
      (tag->>'points')::numeric as points
    FROM submission_answers sa,
    jsonb_array_elements(sa.snapshot->'answers') as ans,
    jsonb_array_elements(ans->'tags') as tag
    WHERE sa.submission_id = v_submission_id
      AND (ans->>'answer_id')::uuid = ANY(sa.selected_answer_ids)
  ),
  aggregated_tags AS (
    SELECT tag_slug, SUM(points) as total_points
    FROM extracted_tags
    GROUP BY tag_slug
  ),
  relation_path AS (
    SELECT tag_slug, total_points
    FROM aggregated_tags
    WHERE tag_slug IN ('poznac-siebie', 'poznac-kogos', 'pielegnowac-relacje')
    ORDER BY total_points DESC
    LIMIT 1
  ),
  user_style AS (
    SELECT tag_slug, total_points
    FROM aggregated_tags
    WHERE tag_slug IN ('bezp-styl', 'lek-styl', 'unik-styl')
    ORDER BY total_points DESC
    LIMIT 1
  ),
  partner_style AS (
    SELECT tag_slug, total_points
    FROM aggregated_tags
    WHERE tag_slug IN ('part-bezp-styl', 'part-unik-styl', 'part-lek-styl')
    ORDER BY total_points DESC
    LIMIT 1
  )
  SELECT jsonb_build_object(
    'relation_path', (SELECT tag_slug FROM relation_path),
    'user_style', (SELECT tag_slug FROM user_style),
    'partner_style', (SELECT tag_slug FROM partner_style)
  ) INTO v_result;

  RETURN COALESCE(v_result, '{}'::jsonb);
END;
$function$;

-- ---------- Module trigger functions (guards, draft bootstrap) ----------
-- Versions are immutable; published versions can never be deleted.
CREATE OR REPLACE FUNCTION public.module_versions_guard()
 RETURNS trigger LANGUAGE plpgsql SET search_path TO 'public'
AS $function$
BEGIN
  IF TG_OP = 'UPDATE' THEN
    IF NEW.flow_data IS DISTINCT FROM OLD.flow_data
       OR NEW.name IS DISTINCT FROM OLD.name
       OR NEW.module_id IS DISTINCT FROM OLD.module_id
       OR NEW.version_number IS DISTINCT FROM OLD.version_number
       OR NEW.created_at IS DISTINCT FROM OLD.created_at THEN
      RAISE EXCEPTION 'Zapisana wersja modułu nie może być zmieniana.';
    END IF;
    IF OLD.published_at IS NOT NULL AND NEW.published_at IS NULL THEN
      RAISE EXCEPTION 'Nie można cofnąć informacji o publikacji wersji.';
    END IF;
    RETURN NEW;
  END IF;

  IF OLD.published_at IS NOT NULL THEN
    RAISE EXCEPTION 'Nie można usunąć wersji, która była opublikowana.';
  END IF;
  RETURN OLD;
END;
$function$;

-- A module that was ever published cannot be deleted (users may have used it).
CREATE OR REPLACE FUNCTION public.modules_delete_guard()
 RETURNS trigger LANGUAGE plpgsql SET search_path TO 'public'
AS $function$
BEGIN
  IF OLD.live_version_id IS NOT NULL
     OR EXISTS (SELECT 1 FROM public.module_versions WHERE module_id = OLD.id AND published_at IS NOT NULL) THEN
    RAISE EXCEPTION 'Nie można usunąć modułu, który był opublikowany.';
  END IF;
  RETURN OLD;
END;
$function$;

-- Every new module automatically gets an empty draft.
CREATE OR REPLACE FUNCTION public.modules_create_draft()
 RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
BEGIN
  INSERT INTO public.module_drafts (module_id, updated_by) VALUES (NEW.id, auth.uid());
  RETURN NEW;
END;
$function$;

-- ---------- Module RPCs (versioning model, T5.2) ----------
-- Autosave. Fails with SQLSTATE RL409 when the draft changed since the editor
-- loaded it (other tab / other admin). Returns the new revision.
CREATE OR REPLACE FUNCTION public.save_module_draft_rpc(p_module_id uuid, p_flow_data jsonb, p_expected_revision integer)
 RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE
  v_revision integer;
BEGIN
  IF NOT public.has_role('admin') THEN
    RAISE EXCEPTION 'Brak uprawnień administratora.';
  END IF;

  IF (p_flow_data->>'schema_version') IS DISTINCT FROM '2'
     OR jsonb_typeof(p_flow_data->'views') IS DISTINCT FROM 'array' THEN
    RAISE EXCEPTION 'Nieprawidłowa struktura modułu.';
  END IF;

  UPDATE public.module_drafts
     SET flow_data = p_flow_data, revision = revision + 1, updated_by = auth.uid(), updated_at = now()
   WHERE module_id = p_module_id AND revision = p_expected_revision
  RETURNING revision INTO v_revision;

  IF v_revision IS NULL THEN
    IF NOT EXISTS (SELECT 1 FROM public.module_drafts WHERE module_id = p_module_id) THEN
      RAISE EXCEPTION 'Moduł nie istnieje.';
    END IF;
    RAISE EXCEPTION 'Szkic modułu został zmieniony w innym oknie lub przez inną osobę.' USING ERRCODE = 'RL409';
  END IF;

  UPDATE public.modules SET updated_at = now() WHERE id = p_module_id;
  RETURN v_revision;
END;
$function$;

-- Snapshot of the current draft as a new named version (next number).
-- p_expected_revision makes sure the snapshot is exactly what the admin sees.
CREATE OR REPLACE FUNCTION public.create_module_version_rpc(p_module_id uuid, p_name text, p_expected_revision integer)
 RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE
  v_draft public.module_drafts%ROWTYPE;
  v_number integer;
  v_id uuid;
BEGIN
  IF NOT public.has_role('admin') THEN
    RAISE EXCEPTION 'Brak uprawnień administratora.';
  END IF;

  IF p_name IS NULL OR char_length(btrim(p_name)) NOT BETWEEN 1 AND 60 THEN
    RAISE EXCEPTION 'Nazwa wersji musi mieć od 1 do 60 znaków.';
  END IF;

  -- Lock the module row so two saves cannot take the same number.
  PERFORM 1 FROM public.modules WHERE id = p_module_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Moduł nie istnieje.';
  END IF;

  SELECT * INTO v_draft FROM public.module_drafts WHERE module_id = p_module_id;
  IF v_draft.revision IS DISTINCT FROM p_expected_revision THEN
    RAISE EXCEPTION 'Szkic modułu został zmieniony w innym oknie lub przez inną osobę.' USING ERRCODE = 'RL409';
  END IF;

  SELECT COALESCE(MAX(version_number), 0) + 1 INTO v_number
    FROM public.module_versions WHERE module_id = p_module_id;

  INSERT INTO public.module_versions (module_id, version_number, name, flow_data, created_by)
  VALUES (p_module_id, v_number, btrim(p_name), v_draft.flow_data, auth.uid())
  RETURNING id INTO v_id;

  RETURN v_id;
END;
$function$;

-- Makes a saved version live (replaces the previous live version, which stays
-- available to users who are in the middle of it).
CREATE OR REPLACE FUNCTION public.publish_module_version_rpc(p_version_id uuid)
 RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE
  v_version public.module_versions%ROWTYPE;
BEGIN
  IF NOT public.has_role('admin') THEN
    RAISE EXCEPTION 'Brak uprawnień administratora.';
  END IF;

  SELECT * INTO v_version FROM public.module_versions WHERE id = p_version_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Wersja nie istnieje.';
  END IF;

  IF jsonb_array_length(COALESCE(v_version.flow_data->'views', '[]'::jsonb)) = 0 THEN
    RAISE EXCEPTION 'Nie można opublikować wersji bez widoków.';
  END IF;

  PERFORM public.validate_open_questions(v_version.module_id, v_version.flow_data);

  UPDATE public.module_versions SET published_at = COALESCE(published_at, now()) WHERE id = p_version_id;
  UPDATE public.modules SET live_version_id = p_version_id, updated_at = now() WHERE id = v_version.module_id;
END;
$function$;

-- Removes a version that was never published.
CREATE OR REPLACE FUNCTION public.delete_module_version_rpc(p_version_id uuid)
 RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
BEGIN
  IF NOT public.has_role('admin') THEN
    RAISE EXCEPTION 'Brak uprawnień administratora.';
  END IF;
  -- The guard trigger blocks published versions.
  DELETE FROM public.module_versions WHERE id = p_version_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Wersja nie istnieje.';
  END IF;
END;
$function$;

-- User progress: a new attempt starts on the live version; an attempt in
-- progress keeps its version even if a newer one is published meanwhile.
-- (Restarting on the newest version will be handled with the mobile player.)
CREATE OR REPLACE FUNCTION public.upsert_module_progress_rpc(p_module_id uuid, p_current_node_id text, p_tag_updates jsonb DEFAULT '{}'::jsonb)
 RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE
  v_user_id uuid := auth.uid();
  v_live uuid;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Brak zalogowanego użytkownika.';
  END IF;

  SELECT live_version_id INTO v_live FROM public.modules WHERE id = p_module_id;
  IF v_live IS NULL THEN
    RAISE EXCEPTION 'Moduł nie istnieje lub nie jest opublikowany.';
  END IF;

  INSERT INTO public.module_progress (user_id, module_id, module_version_id, current_node_id, collected_tags)
  VALUES (v_user_id, p_module_id, v_live, p_current_node_id, p_tag_updates)
  ON CONFLICT (user_id, module_id) DO UPDATE SET
    current_node_id = EXCLUDED.current_node_id,
    collected_tags = public.module_progress.collected_tags || p_tag_updates,
    updated_at = now();
END;
$function$;

-- ---------- Poll RPCs (T6) ----------
-- Poll results
-- Zwraca: { "total": 1150, "my_option_id": "abc" | null, "counts": { "<option_id>": 140, ... } }
CREATE OR REPLACE FUNCTION public.get_poll_results(p_module_id uuid, p_view_id text)
 RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE
  v_user uuid := auth.uid();
BEGIN
  IF v_user IS NULL THEN
    RAISE EXCEPTION 'Not authenticated' USING ERRCODE = '42501';
  END IF;

  RETURN jsonb_build_object(
    'total', (
      SELECT count(*) FROM public.module_poll_votes
      WHERE module_id = p_module_id AND view_id = p_view_id
    ),
    'my_option_id', (
      SELECT option_id FROM public.module_poll_votes
      WHERE module_id = p_module_id AND view_id = p_view_id AND user_id = v_user
    ),
    'counts', COALESCE((
      SELECT jsonb_object_agg(c.option_id, c.votes)
      FROM (
        SELECT option_id, count(*) AS votes
        FROM public.module_poll_votes
        WHERE module_id = p_module_id AND view_id = p_view_id
        GROUP BY option_id
      ) c
    ), '{}'::jsonb)
  );
END;
$function$;

-- Casting a vote
-- Opcja musi istnieć w sondażu z wersji, którą użytkownik może przechodzić:
-- aktualnej live albo przypiętej w jego postępie. Drugi głos na ten sam widok
-- jest ignorowany (liczy się pierwszy). Zwraca wyniki jak get_poll_results.
CREATE OR REPLACE FUNCTION public.cast_poll_vote(p_module_id uuid, p_view_id text, p_option_id text)
 RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE
  v_user uuid := auth.uid();
BEGIN
  IF v_user IS NULL THEN
    RAISE EXCEPTION 'Not authenticated' USING ERRCODE = '42501';
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM public.module_versions mv
    WHERE mv.module_id = p_module_id
      AND mv.id IN (
        SELECT m.live_version_id FROM public.modules m WHERE m.id = p_module_id
        UNION
        SELECT p.module_version_id FROM public.module_progress p
        WHERE p.module_id = p_module_id AND p.user_id = v_user
      )
      AND jsonb_path_exists(
        mv.flow_data,
        '$.views[*] ? (@.id == $view && @.block_type == "exercise-poll").config.options[*] ? (@.id == $option)',
        jsonb_build_object('view', p_view_id, 'option', p_option_id)
      )
  ) THEN
    RAISE EXCEPTION 'Unknown poll option' USING ERRCODE = '22023';
  END IF;

  INSERT INTO public.module_poll_votes (user_id, module_id, view_id, option_id)
  VALUES (v_user, p_module_id, p_view_id, p_option_id)
  ON CONFLICT (user_id, module_id, view_id) DO NOTHING;

  RETURN public.get_poll_results(p_module_id, p_view_id);
END;
$function$;

REVOKE ALL ON FUNCTION public.get_poll_results(uuid, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.cast_poll_vote(uuid, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_poll_results(uuid, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.cast_poll_vote(uuid, text, text) TO authenticated;

-- ---------- Event trigger function: auto-enable RLS on new public tables ----------
-- (Supabase default; the event trigger itself is created by the platform.)
CREATE OR REPLACE FUNCTION public.rls_auto_enable()
 RETURNS event_trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog'
AS $function$
DECLARE
  cmd record;
BEGIN
  FOR cmd IN
    SELECT *
    FROM pg_event_trigger_ddl_commands()
    WHERE command_tag IN ('CREATE TABLE', 'CREATE TABLE AS', 'SELECT INTO')
      AND object_type IN ('table','partitioned table')
  LOOP
     IF cmd.schema_name IS NOT NULL AND cmd.schema_name IN ('public') AND cmd.schema_name NOT IN ('pg_catalog','information_schema') AND cmd.schema_name NOT LIKE 'pg_toast%' AND cmd.schema_name NOT LIKE 'pg_temp%' THEN
      BEGIN
        EXECUTE format('alter table if exists %s enable row level security', cmd.object_identity);
        RAISE LOG 'rls_auto_enable: enabled RLS on %', cmd.object_identity;
      EXCEPTION
        WHEN OTHERS THEN
          RAISE LOG 'rls_auto_enable: failed to enable RLS on %', cmd.object_identity;
      END;
     ELSE
        RAISE LOG 'rls_auto_enable: skip % (either system schema or not in enforced list: %.)', cmd.object_identity, cmd.schema_name;
     END IF;
  END LOOP;
END;
$function$;

-- ---------- Paths (T7) ----------
-- ---------- Przypisanie ścieżki z wyniku quizu ----------
-- Ścieżka nadawana RAZ (pierwszy wynik z rozpoznaną ścieżką); kolejne wyniki
-- (np. admin testujący quiz) jej nie zmieniają – decyzja autora 01.12.2026.
CREATE OR REPLACE FUNCTION public.assign_user_path_from_result()
 RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE
  v_path_id uuid;
BEGIN
  IF NEW.user_id IS NULL THEN
    RETURN NEW;
  END IF;

  SELECT id INTO v_path_id FROM public.paths WHERE slug = NEW.computed_result->>'relation_path';
  IF v_path_id IS NULL THEN
    RETURN NEW;
  END IF;

  INSERT INTO public.user_paths (user_id, path_id)
  VALUES (NEW.user_id, v_path_id)
  ON CONFLICT (user_id) DO NOTHING;
  RETURN NEW;
END;
$function$;

-- ---------- Walidacja układu (wywoływana przy publikacji) ----------
-- Rzuca wyjątek z pierwszym znalezionym błędem (komunikat dla admina).
CREATE OR REPLACE FUNCTION public.validate_path_layout(p_path_id uuid, p_layout jsonb)
 RETURNS void LANGUAGE plpgsql STABLE SET search_path TO 'public'
AS $function$
DECLARE
  ch jsonb;
  v_no integer := 0;
  v_rows integer;
  v_title text;
  v_nodes text[];
  v_modules text[];
  v_bad text;
BEGIN
  IF (p_layout->>'schema_version') IS DISTINCT FROM '1'
     OR jsonb_typeof(p_layout->'chapters') IS DISTINCT FROM 'array' THEN
    RAISE EXCEPTION 'Nieprawidłowa struktura ścieżki.';
  END IF;
  IF jsonb_array_length(p_layout->'chapters') = 0 THEN
    RAISE EXCEPTION 'Ścieżka musi mieć co najmniej jeden rozdział.';
  END IF;

  IF EXISTS (
    SELECT 1 FROM jsonb_array_elements(p_layout->'chapters') c
    GROUP BY c->>'id' HAVING count(*) > 1 OR c->>'id' IS NULL
  ) THEN
    RAISE EXCEPTION 'Nieprawidłowe identyfikatory rozdziałów.';
  END IF;

  FOR ch IN SELECT value FROM jsonb_array_elements(p_layout->'chapters')
  LOOP
    v_no := v_no + 1;
    v_title := btrim(COALESCE(ch->>'title', ''));
    IF v_title = '' THEN
      RAISE EXCEPTION 'Rozdział % nie ma nazwy.', v_no;
    END IF;

    IF jsonb_typeof(ch->'rows') IS DISTINCT FROM 'number'
       OR jsonb_typeof(ch->'nodes') IS DISTINCT FROM 'array'
       OR jsonb_typeof(ch->'edges') IS DISTINCT FROM 'array' THEN
      RAISE EXCEPTION 'Rozdział „%”: nieprawidłowa struktura.', v_title;
    END IF;
    v_rows := (ch->>'rows')::integer;

    IF jsonb_array_length(ch->'nodes') = 0 THEN
      RAISE EXCEPTION 'Rozdział „%” nie ma żadnego modułu.', v_title;
    END IF;

    IF EXISTS (
      SELECT 1 FROM jsonb_array_elements(ch->'nodes') n
      WHERE jsonb_typeof(n->'row') IS DISTINCT FROM 'number'
         OR jsonb_typeof(n->'col') IS DISTINCT FROM 'number'
         OR (n->>'row')::integer NOT BETWEEN 0 AND v_rows - 1
         OR (n->>'col')::integer NOT BETWEEN 0 AND 2
    ) THEN
      RAISE EXCEPTION 'Rozdział „%”: moduł leży poza siatką.', v_title;
    END IF;

    IF EXISTS (
      SELECT 1 FROM jsonb_array_elements(ch->'nodes') n
      GROUP BY n->>'row', n->>'col' HAVING count(*) > 1
    ) THEN
      RAISE EXCEPTION 'Rozdział „%”: dwa moduły w jednym polu siatki.', v_title;
    END IF;

    IF EXISTS (
      SELECT 1
        FROM (
          SELECT
            (SELECT x.n FROM jsonb_array_elements(ch->'nodes') AS x(n) WHERE x.n->>'id' = ed.e->>'from' LIMIT 1) AS a,
            (SELECT x.n FROM jsonb_array_elements(ch->'nodes') AS x(n) WHERE x.n->>'id' = ed.e->>'to' LIMIT 1) AS b
          FROM jsonb_array_elements(ch->'edges') AS ed(e)
        ) t
       WHERE t.a IS NULL OR t.b IS NULL
          OR (t.a->>'row')::integer >= (t.b->>'row')::integer
    ) THEN
      RAISE EXCEPTION 'Rozdział „%”: połączenie musi prowadzić w dół, między modułami tego rozdziału.', v_title;
    END IF;

    IF EXISTS (
      SELECT 1 FROM jsonb_array_elements(ch->'edges') e
      GROUP BY e->>'from', e->>'to' HAVING count(*) > 1
    ) THEN
      RAISE EXCEPTION 'Rozdział „%”: zdublowane połączenie.', v_title;
    END IF;
  END LOOP;

  -- Węzły całej ścieżki: unikalne id, każdy moduł raz, istnieje, opublikowany, dozwolony.
  SELECT array_agg(n->>'id'), array_agg(n->>'module_id')
    INTO v_nodes, v_modules
    FROM jsonb_array_elements(p_layout->'chapters') c,
         jsonb_array_elements(c->'nodes') n;

  IF array_position(v_nodes, NULL) IS NOT NULL
     OR array_position(v_modules, NULL) IS NOT NULL
     OR (SELECT count(DISTINCT x) FROM unnest(v_nodes) x) <> cardinality(v_nodes) THEN
    RAISE EXCEPTION 'Nieprawidłowe identyfikatory modułów w układzie.';
  END IF;

  SELECT x INTO v_bad FROM unnest(v_modules) x GROUP BY x HAVING count(*) > 1 LIMIT 1;
  IF v_bad IS NOT NULL THEN
    RAISE EXCEPTION 'Moduł „%” występuje na ścieżce więcej niż raz.',
      COALESCE((SELECT title FROM public.modules WHERE id::text = v_bad), v_bad);
  END IF;

  IF EXISTS (
    SELECT 1 FROM unnest(v_modules) x
    WHERE NOT EXISTS (SELECT 1 FROM public.modules m WHERE m.id::text = x)
  ) THEN
    RAISE EXCEPTION 'Układ zawiera moduł, który został usunięty.';
  END IF;

  SELECT m.title INTO v_bad
    FROM public.modules m
   WHERE m.id::text = ANY (v_modules) AND m.live_version_id IS NULL
   LIMIT 1;
  IF v_bad IS NOT NULL THEN
    RAISE EXCEPTION 'Moduł „%” nie jest opublikowany.', v_bad;
  END IF;

  SELECT m.title INTO v_bad
    FROM public.modules m
   WHERE m.id::text = ANY (v_modules)
     AND EXISTS (SELECT 1 FROM public.module_paths mp WHERE mp.module_id = m.id)
     AND NOT EXISTS (SELECT 1 FROM public.module_paths mp WHERE mp.module_id = m.id AND mp.path_id = p_path_id)
   LIMIT 1;
  IF v_bad IS NOT NULL THEN
    RAISE EXCEPTION 'Moduł „%” nie jest przypisany do tej ścieżki.', v_bad;
  END IF;

  -- Pytanie otwarte najwyżej w 2 modułach ścieżki („wtedy” i „teraz”), T8.2.
  SELECT q.text INTO v_bad
    FROM public.modules m
    JOIN public.module_versions mv ON mv.id = m.live_version_id
    CROSS JOIN LATERAL public.flow_open_question_ids(mv.flow_data) AS u(question_id)
    JOIN public.open_questions q ON q.id::text = u.question_id
   WHERE m.id::text = ANY (v_modules)
   GROUP BY q.id, q.text
  HAVING count(DISTINCT m.id) > 2
   LIMIT 1;
  IF v_bad IS NOT NULL THEN
    RAISE EXCEPTION 'Pytanie „%” jest w więcej niż 2 modułach tej ścieżki. Zostaw je w dwóch.', v_bad;
  END IF;
END;
$function$;

-- ---------- RPC panelu ----------
-- Autozapis szkicu. RL409, gdy szkic zmienił się w innym oknie. Zwraca nową rewizję.
CREATE OR REPLACE FUNCTION public.save_path_draft_rpc(p_path_id uuid, p_layout jsonb, p_expected_revision integer)
 RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE
  v_revision integer;
BEGIN
  IF NOT public.has_role('admin') THEN
    RAISE EXCEPTION 'Brak uprawnień administratora.';
  END IF;

  IF (p_layout->>'schema_version') IS DISTINCT FROM '1'
     OR jsonb_typeof(p_layout->'chapters') IS DISTINCT FROM 'array' THEN
    RAISE EXCEPTION 'Nieprawidłowa struktura ścieżki.';
  END IF;

  UPDATE public.path_drafts
     SET layout = p_layout, revision = revision + 1, updated_by = auth.uid(), updated_at = now()
   WHERE path_id = p_path_id AND revision = p_expected_revision
  RETURNING revision INTO v_revision;

  IF v_revision IS NULL THEN
    IF NOT EXISTS (SELECT 1 FROM public.path_drafts WHERE path_id = p_path_id) THEN
      RAISE EXCEPTION 'Ścieżka nie istnieje.';
    END IF;
    RAISE EXCEPTION 'Szkic ścieżki został zmieniony w innym oknie lub przez inną osobę.' USING ERRCODE = 'RL409';
  END IF;

  RETURN v_revision;
END;
$function$;

-- Publikacja: szkic (dokładnie ten, który widzi admin) → paths.layout, po walidacji.
CREATE OR REPLACE FUNCTION public.publish_path_rpc(p_path_id uuid, p_expected_revision integer)
 RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE
  v_draft public.path_drafts%ROWTYPE;
BEGIN
  IF NOT public.has_role('admin') THEN
    RAISE EXCEPTION 'Brak uprawnień administratora.';
  END IF;

  SELECT * INTO v_draft FROM public.path_drafts WHERE path_id = p_path_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Ścieżka nie istnieje.';
  END IF;
  IF v_draft.revision IS DISTINCT FROM p_expected_revision THEN
    RAISE EXCEPTION 'Szkic ścieżki został zmieniony w innym oknie lub przez inną osobę.' USING ERRCODE = 'RL409';
  END IF;

  PERFORM public.validate_path_layout(p_path_id, v_draft.layout);

  UPDATE public.paths
     SET layout = v_draft.layout, published_at = now(), published_by = auth.uid()
   WHERE id = p_path_id;
END;
$function$;

-- Odrzucenie zmian: szkic := opublikowany układ. Zwraca nową rewizję.
CREATE OR REPLACE FUNCTION public.discard_path_draft_rpc(p_path_id uuid, p_expected_revision integer)
 RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE
  v_revision integer;
BEGIN
  IF NOT public.has_role('admin') THEN
    RAISE EXCEPTION 'Brak uprawnień administratora.';
  END IF;

  UPDATE public.path_drafts d
     SET layout = p.layout, revision = d.revision + 1, updated_by = auth.uid(), updated_at = now()
    FROM public.paths p
   WHERE d.path_id = p_path_id AND p.id = p_path_id AND d.revision = p_expected_revision
  RETURNING d.revision INTO v_revision;

  IF v_revision IS NULL THEN
    IF NOT EXISTS (SELECT 1 FROM public.path_drafts WHERE path_id = p_path_id) THEN
      RAISE EXCEPTION 'Ścieżka nie istnieje.';
    END IF;
    RAISE EXCEPTION 'Szkic ścieżki został zmieniony w innym oknie lub przez inną osobę.' USING ERRCODE = 'RL409';
  END IF;

  RETURN v_revision;
END;
$function$;

-- ---------- Rozwój (T8.1): zeszyty, strony, wiśnia ----------
-- Odkrycia stron i etap wiśni zapisuje baza (trigger na module_progress + leniwa
-- synchronizacja w get_my_shelf). Decyzje: relme-memory/plan-rozwoj.md.

CREATE OR REPLACE FUNCTION public.touch_updated_at()
 RETURNS trigger LANGUAGE plpgsql SET search_path TO 'public'
AS $function$
BEGIN
  NEW.updated_at := now();
  RETURN NEW;
END;
$function$;

-- ---------- Funkcje pomocnicze (wewnętrzne) ----------

-- Moduły opublikowanego układu ścieżki z kolejnością (rozdział, rząd, kolumna).
CREATE OR REPLACE FUNCTION public.path_module_positions(p_path_id uuid)
 RETURNS TABLE(module_id uuid, ord integer)
 LANGUAGE sql STABLE SET search_path TO 'public'
AS $function$
  SELECT (n->>'module_id')::uuid,
         row_number() OVER (ORDER BY c.ord, (n->>'row')::integer, (n->>'col')::integer)::integer
    FROM public.paths p
    CROSS JOIN LATERAL jsonb_array_elements(p.layout->'chapters') WITH ORDINALITY AS c(ch, ord)
    CROSS JOIN LATERAL jsonb_array_elements(c.ch->'nodes') AS n
   WHERE p.id = p_path_id;
$function$;

CREATE OR REPLACE FUNCTION public.growth_stage(p_done integer, p_total integer)
 RETURNS integer LANGUAGE sql IMMUTABLE
AS $function$
  SELECT CASE WHEN p_total <= 0 THEN 1
              ELSE LEAST(9, floor(p_done::numeric / p_total * 8)::integer + 1) END;
$function$;

-- Synchronizacja odkryć i etapu (idempotentna). Odkrywa strony za WSZYSTKIE
-- ukończone moduły ścieżki, więc łapie też nagrody dodane później w panelu.
-- Tylko strony opublikowane: szkic odkryje się dopiero po publikacji (z datą
-- tej chwili, więc trafi na koniec odkrytych jako „nowa”).
-- p_backfill = true: unlocked_at = data ukończenia modułu (migracja istniejących kont).
CREATE OR REPLACE FUNCTION public.sync_user_growth(p_user_id uuid, p_backfill boolean DEFAULT false)
 RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE
  v_path uuid;
  v_total integer;
  v_done integer;
  v_stage integer;
BEGIN
  SELECT path_id INTO v_path FROM public.user_paths WHERE user_id = p_user_id;
  IF v_path IS NULL THEN
    RETURN;
  END IF;

  INSERT INTO public.user_page_unlocks (user_id, page_id, module_id, unlocked_at)
  SELECT DISTINCT ON (m.page_id)
         p_user_id, m.page_id, m.module_id,
         CASE WHEN p_backfill THEN mp.completed_at ELSE now() END
    FROM public.path_module_positions(v_path) pos
    JOIN public.module_progress mp
      ON mp.module_id = pos.module_id AND mp.user_id = p_user_id AND mp.completed_at IS NOT NULL
    JOIN public.notebook_page_modules m ON m.module_id = pos.module_id
    JOIN public.notebook_pages pg ON pg.id = m.page_id AND pg.is_published
    JOIN public.notebook_paths nb ON nb.notebook_id = pg.notebook_id AND nb.path_id = v_path
   ORDER BY m.page_id, mp.completed_at
  ON CONFLICT (user_id, page_id) DO NOTHING;

  SELECT count(*), count(mp.completed_at)
    INTO v_total, v_done
    FROM public.path_module_positions(v_path) pos
    LEFT JOIN public.module_progress mp ON mp.module_id = pos.module_id AND mp.user_id = p_user_id;
  v_stage := public.growth_stage(v_done, v_total);

  INSERT INTO public.user_growth (user_id, max_stage)
  VALUES (p_user_id, v_stage)
  ON CONFLICT (user_id) DO UPDATE
    SET max_stage = GREATEST(public.user_growth.max_stage, EXCLUDED.max_stage),
        updated_at = now()
    WHERE EXCLUDED.max_stage > public.user_growth.max_stage;
END;
$function$;

-- Wszystkie strony widoczne dla użytkownika: osiągalne na jego ścieżce
-- (opublikowane) + już odkryte (opublikowane, nawet jeśli dziś nieosiągalne).
CREATE OR REPLACE FUNCTION public.user_notebook_pages(p_user_id uuid)
 RETURNS TABLE(notebook_id uuid, page_id uuid, path_ord integer, unlocked_at timestamp with time zone, seen_at timestamp with time zone, source_module_id uuid)
 LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $function$
  WITH up AS (
    SELECT path_id FROM public.user_paths WHERE user_id = p_user_id
  ), pos AS (
    SELECT x.module_id, x.ord FROM up CROSS JOIN LATERAL public.path_module_positions(up.path_id) x
  ), reach AS (
    SELECT pg.notebook_id, pg.id AS page_id, min(pos.ord)::integer AS ord
      FROM public.notebook_pages pg
      JOIN public.notebook_paths nb ON nb.notebook_id = pg.notebook_id
      JOIN up ON up.path_id = nb.path_id
      JOIN public.notebook_page_modules m ON m.page_id = pg.id
      JOIN pos ON pos.module_id = m.module_id
     WHERE pg.is_published
     GROUP BY pg.notebook_id, pg.id
  ), unl AS (
    SELECT pg.notebook_id, u.page_id, u.unlocked_at, u.seen_at, u.module_id
      FROM public.user_page_unlocks u
      JOIN public.notebook_pages pg ON pg.id = u.page_id
     WHERE u.user_id = p_user_id AND pg.is_published
  )
  SELECT COALESCE(r.notebook_id, u.notebook_id), COALESCE(r.page_id, u.page_id),
         r.ord, u.unlocked_at, u.seen_at, u.module_id
    FROM reach r
    FULL JOIN unl u ON u.page_id = r.page_id;
$function$;

-- ---------- Triggery ----------

-- Ukończenie modułu → odkrycia + etap. Błąd synchronizacji NIE może zablokować
-- zapisu postępu (leniwa synchronizacja w get_my_shelf go naprawi).
CREATE OR REPLACE FUNCTION public.module_progress_growth_sync()
 RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
BEGIN
  IF NEW.completed_at IS NOT NULL AND (TG_OP = 'INSERT' OR OLD.completed_at IS NULL) THEN
    BEGIN
      PERFORM public.sync_user_growth(NEW.user_id, false);
    EXCEPTION WHEN OTHERS THEN
      RAISE WARNING 'module_progress_growth_sync: % (%)', SQLERRM, SQLSTATE;
    END;
  END IF;
  RETURN NEW;
END;
$function$;

CREATE OR REPLACE FUNCTION public.notebook_paths_limit()
 RETURNS trigger LANGUAGE plpgsql SET search_path TO 'public'
AS $function$
BEGIN
  IF (SELECT count(*) FROM public.notebook_paths WHERE path_id = NEW.path_id) >= 6 THEN
    RAISE EXCEPTION 'Ta ścieżka ma już 6 zeszytów (maksimum).';
  END IF;
  RETURN NEW;
END;
$function$;
-- ---------- RPC: aplikacja mobilna ----------

-- Półka użytkownika: etap wiśni + zeszyty z licznikami.
-- Zwraca: {stage, modules_done, modules_total, next_stage_in (null na 9), has_new,
--          then_now_total, then_now_pending (kropka świeci też za nieuzupełnione),
--          notebooks: [{id, name, color_key, total_pages, unlocked_pages, new_pages}]}
CREATE OR REPLACE FUNCTION public.get_my_shelf()
 RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_path uuid;
  v_total integer := 0;
  v_done integer := 0;
  v_stage integer;
  v_next integer;
  v_notebooks jsonb;
  v_pending integer;
  v_then_now integer;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Brak zalogowanego użytkownika.';
  END IF;

  PERFORM public.sync_user_growth(v_uid, false);

  SELECT path_id INTO v_path FROM public.user_paths WHERE user_id = v_uid;
  IF v_path IS NOT NULL THEN
    SELECT count(*), count(mp.completed_at)
      INTO v_total, v_done
      FROM public.path_module_positions(v_path) pos
      LEFT JOIN public.module_progress mp ON mp.module_id = pos.module_id AND mp.user_id = v_uid;
  END IF;

  SELECT max_stage INTO v_stage FROM public.user_growth WHERE user_id = v_uid;
  v_stage := COALESCE(v_stage, 1);
  IF v_stage < 9 AND v_total > 0 THEN
    v_next := GREATEST(1, ceil(v_stage * v_total / 8.0)::integer - v_done);
  END IF;

  SELECT COALESCE(jsonb_agg(jsonb_build_object(
           'id', n.id, 'name', n.name, 'color_key', n.color_key,
           'total_pages', s.total, 'unlocked_pages', s.unlocked, 'new_pages', s.new_pages)
           ORDER BY n.position, n.created_at), '[]'::jsonb)
    INTO v_notebooks
    FROM (
      SELECT p.notebook_id,
             count(*)::integer AS total,
             count(p.unlocked_at)::integer AS unlocked,
             count(*) FILTER (WHERE p.unlocked_at IS NOT NULL AND p.seen_at IS NULL)::integer AS new_pages
        FROM public.user_notebook_pages(v_uid) p
       GROUP BY p.notebook_id
    ) s
    JOIN public.notebooks n ON n.id = s.notebook_id;

  SELECT count(*) FILTER (WHERE t.change_text IS NULL), count(*)
    INTO v_pending, v_then_now
    FROM public.user_then_now t
   WHERE t.user_id = v_uid;

  RETURN jsonb_build_object(
    'stage', v_stage,
    'modules_done', v_done,
    'modules_total', v_total,
    'next_stage_in', v_next,
    'then_now_total', v_then_now,
    'then_now_pending', v_pending,
    'has_new', v_pending > 0 OR EXISTS (SELECT 1 FROM jsonb_array_elements(v_notebooks) e WHERE (e->>'new_pages')::integer > 0),
    'notebooks', v_notebooks
  );
END;
$function$;

-- Spis stron zeszytu. Odkryte: w kolejności odkrycia; zakryte: za nimi wg
-- miejsca modułu na ścieżce. Zakryte strony NIE zdradzają tytułu ani treści.
-- Zwraca: {id, name, color_key, pages: [{no, unlocked: false} |
--          {no, unlocked: true, id, title, body, module_title, is_new}]}
CREATE OR REPLACE FUNCTION public.get_my_notebook(p_notebook_id uuid)
 RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_pages jsonb;
  v_nb public.notebooks%ROWTYPE;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Brak zalogowanego użytkownika.';
  END IF;

  SELECT jsonb_agg(
           CASE WHEN p.unlocked_at IS NULL
             THEN jsonb_build_object('no', p.no, 'unlocked', false)
             ELSE jsonb_build_object('no', p.no, 'unlocked', true, 'id', pg.id,
                    'title', pg.title, 'body', pg.body, 'module_title', m.title,
                    'is_new', p.seen_at IS NULL)
           END ORDER BY p.no)
    INTO v_pages
    FROM (
      SELECT x.*, row_number() OVER (
               ORDER BY x.unlocked_at IS NULL, x.unlocked_at, x.path_ord NULLS LAST, x.page_id)::integer AS no
        FROM public.user_notebook_pages(v_uid) x
       WHERE x.notebook_id = p_notebook_id
    ) p
    JOIN public.notebook_pages pg ON pg.id = p.page_id
    LEFT JOIN public.modules m ON m.id = p.source_module_id;

  IF v_pages IS NULL THEN
    RAISE EXCEPTION 'Ten zeszyt jest niedostępny.';
  END IF;

  SELECT * INTO v_nb FROM public.notebooks WHERE id = p_notebook_id;
  RETURN jsonb_build_object('id', v_nb.id, 'name', v_nb.name, 'color_key', v_nb.color_key, 'pages', v_pages);
END;
$function$;

-- Strona przeczytana: znika znaczek „nowa”.
CREATE OR REPLACE FUNCTION public.mark_notebook_page_seen(p_page_id uuid)
 RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path TO 'public'
AS $function$
  UPDATE public.user_page_unlocks
     SET seen_at = now()
   WHERE user_id = auth.uid() AND page_id = p_page_id AND seen_at IS NULL;
$function$;

-- Ekran końca modułu: czy pokazać gratulacje za nowy etap? Jeśli tak, zwraca
-- {from_stage, to_stage, modules_done} i oznacza etap jako pokazany; inaczej NULL.
CREATE OR REPLACE FUNCTION public.claim_growth_celebration()
 RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_row public.user_growth%ROWTYPE;
  v_done integer;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Brak zalogowanego użytkownika.';
  END IF;

  PERFORM public.sync_user_growth(v_uid, false);

  SELECT * INTO v_row FROM public.user_growth WHERE user_id = v_uid FOR UPDATE;
  IF NOT FOUND OR v_row.max_stage <= v_row.celebrated_stage THEN
    RETURN NULL;
  END IF;

  UPDATE public.user_growth SET celebrated_stage = v_row.max_stage, updated_at = now()
   WHERE user_id = v_uid;

  SELECT count(*) INTO v_done
    FROM public.module_progress mp
    JOIN public.user_paths up ON up.user_id = mp.user_id
    JOIN public.path_module_positions(up.path_id) pos ON pos.module_id = mp.module_id
   WHERE mp.user_id = v_uid AND mp.completed_at IS NOT NULL;

  RETURN jsonb_build_object('from_stage', v_row.celebrated_stage, 'to_stage', v_row.max_stage, 'modules_done', v_done);
END;
$function$;

-- ---------- RPC: panel admina ----------

-- Stan półek: dla każdej ścieżki jej zeszyty i liczba stron na tej ścieżce.
-- Zwraca: [{path_id, path_name, notebooks: [{id, name, color_key, pages, published_pages}]}]
-- Ostrzeżenia (3–6 zeszytów, min. 6 stron) liczy panel.
CREATE OR REPLACE FUNCTION public.get_notebook_shelf_status()
 RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE
  v_result jsonb;
BEGIN
  IF NOT public.has_role('admin') THEN
    RAISE EXCEPTION 'Brak uprawnień administratora.';
  END IF;

  SELECT COALESCE(jsonb_agg(jsonb_build_object(
           'path_id', p.id, 'path_name', p.name,
           'notebooks', COALESCE((
             SELECT jsonb_agg(jsonb_build_object(
                      'id', n.id, 'name', n.name, 'color_key', n.color_key,
                      'pages', (
                        SELECT count(DISTINCT pg.id)
                          FROM public.notebook_pages pg
                          JOIN public.notebook_page_modules m ON m.page_id = pg.id
                          JOIN public.path_module_positions(p.id) pos ON pos.module_id = m.module_id
                         WHERE pg.notebook_id = n.id),
                      'published_pages', (
                        SELECT count(DISTINCT pg.id)
                          FROM public.notebook_pages pg
                          JOIN public.notebook_page_modules m ON m.page_id = pg.id
                          JOIN public.path_module_positions(p.id) pos ON pos.module_id = m.module_id
                         WHERE pg.notebook_id = n.id AND pg.is_published))
                      ORDER BY n.position, n.created_at)
               FROM public.notebook_paths nb
               JOIN public.notebooks n ON n.id = nb.notebook_id
              WHERE nb.path_id = p.id), '[]'::jsonb))
           ORDER BY p.position), '[]'::jsonb)
    INTO v_result
    FROM public.paths p;

  RETURN v_result;
END;
$function$;

-- Numery stron zeszytu na każdej jego ścieżce (wg najwcześniejszego modułu-nagrody
-- w opublikowanym układzie). Liczone wśród WSZYSTKICH stron (także szkiców), żeby
-- admin widział docelowe miejsce. Strona bez modułu na ścieżce = brak wiersza.
CREATE OR REPLACE FUNCTION public.get_notebook_page_positions(p_notebook_id uuid)
 RETURNS TABLE(page_id uuid, path_id uuid, page_no integer, module_id uuid)
 LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $function$
BEGIN
  IF NOT public.has_role('admin') THEN
    RAISE EXCEPTION 'Brak uprawnień administratora.';
  END IF;

  RETURN QUERY
  WITH firsts AS (
    SELECT DISTINCT ON (pg.id, nb.path_id) pg.id AS pid, nb.path_id AS pth, pos.ord, m.module_id AS mid
      FROM public.notebook_pages pg
      JOIN public.notebook_paths nb ON nb.notebook_id = pg.notebook_id
      JOIN public.notebook_page_modules m ON m.page_id = pg.id
      JOIN LATERAL public.path_module_positions(nb.path_id) pos ON pos.module_id = m.module_id
     WHERE pg.notebook_id = p_notebook_id
     ORDER BY pg.id, nb.path_id, pos.ord
  )
  SELECT f.pid, f.pth, row_number() OVER (PARTITION BY f.pth ORDER BY f.ord)::integer, f.mid
    FROM firsts f;
END;
$function$;

-- Nowa kolejność zeszytów na półce (tablica id od góry).
CREATE OR REPLACE FUNCTION public.reorder_notebooks(p_ids uuid[])
 RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
BEGIN
  IF NOT public.has_role('admin') THEN
    RAISE EXCEPTION 'Brak uprawnień administratora.';
  END IF;

  UPDATE public.notebooks n
     SET position = x.idx
    FROM unnest(p_ids) WITH ORDINALITY AS x(id, idx)
   WHERE n.id = x.id;
END;
$function$;

-- ---------- Pytania otwarte (T8.2): „wtedy i teraz” ----------

-- Id pytań otwartych w treści modułu (z powtórzeniami; puste pomija).
CREATE OR REPLACE FUNCTION public.flow_open_question_ids(p_flow jsonb)
 RETURNS SETOF text LANGUAGE sql IMMUTABLE SET search_path TO 'public'
AS $function$
  SELECT x #>> '{}'
    FROM jsonb_path_query(p_flow, '$.views[*] ? (@.block_type == "exercise-open-question").config.question_id') AS x
   WHERE jsonb_typeof(x) = 'string' AND x #>> '{}' <> '';
$function$;

-- Walidacja przy publikacji wersji modułu (komunikat dla admina).
CREATE OR REPLACE FUNCTION public.validate_open_questions(p_module_id uuid, p_flow jsonb)
 RETURNS void LANGUAGE plpgsql STABLE SET search_path TO 'public'
AS $function$
DECLARE
  v_blocks integer;
  v_known integer;
  v_text text;
  v_path text;
BEGIN
  SELECT count(*) INTO v_blocks
    FROM jsonb_array_elements(COALESCE(p_flow->'views', '[]'::jsonb)) v
   WHERE v->>'block_type' = 'exercise-open-question';
  IF v_blocks = 0 THEN
    RETURN;
  END IF;

  SELECT count(*) INTO v_known
    FROM public.flow_open_question_ids(p_flow) AS u(question_id)
    JOIN public.open_questions q ON q.id::text = u.question_id;
  IF v_known <> v_blocks THEN
    RAISE EXCEPTION 'Blok „Pytanie otwarte” nie ma wybranego pytania albo pytanie zostało usunięte.';
  END IF;

  SELECT q.text INTO v_text
    FROM public.flow_open_question_ids(p_flow) AS u(question_id)
    JOIN public.open_questions q ON q.id::text = u.question_id
   GROUP BY q.id, q.text HAVING count(*) > 1
   LIMIT 1;
  IF v_text IS NOT NULL THEN
    RAISE EXCEPTION 'Pytanie „%” jest w tym module dwa razy.', v_text;
  END IF;

  -- Trzecie użycie na którejś ścieżce, na której stoi moduł.
  SELECT q.text, p.name INTO v_text, v_path
    FROM public.flow_open_question_ids(p_flow) AS u(question_id)
    JOIN public.open_questions q ON q.id::text = u.question_id
    JOIN public.paths p ON EXISTS (
      SELECT 1 FROM public.path_module_positions(p.id) pos WHERE pos.module_id = p_module_id)
   WHERE (
     SELECT count(DISTINCT m.id)
       FROM public.path_module_positions(p.id) pos
       JOIN public.modules m ON m.id = pos.module_id AND m.id <> p_module_id
       JOIN public.module_versions mv ON mv.id = m.live_version_id
      WHERE EXISTS (
        SELECT 1 FROM public.flow_open_question_ids(mv.flow_data) AS o(question_id)
         WHERE o.question_id = u.question_id)
   ) >= 2
   LIMIT 1;
  IF v_text IS NOT NULL THEN
    RAISE EXCEPTION 'Pytanie „%” jest już w dwóch innych modułach ścieżki „%”. Trzeci raz nie można.', v_text, v_path;
  END IF;
END;
$function$;

-- Pytania z odpowiedziami albo użyte w module nie da się usunąć.
CREATE OR REPLACE FUNCTION public.open_questions_delete_guard()
 RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
BEGIN
  IF EXISTS (SELECT 1 FROM public.user_open_answers WHERE question_id = OLD.id) THEN
    RAISE EXCEPTION 'Nie można usunąć pytania, na które ktoś już odpowiedział.';
  END IF;
  IF EXISTS (
       SELECT 1 FROM public.module_drafts d
       CROSS JOIN LATERAL public.flow_open_question_ids(d.flow_data) AS u(question_id)
       WHERE u.question_id = OLD.id::text)
     OR EXISTS (
       SELECT 1 FROM public.module_versions v
       CROSS JOIN LATERAL public.flow_open_question_ids(v.flow_data) AS u(question_id)
       WHERE u.question_id = OLD.id::text) THEN
    RAISE EXCEPTION 'Nie można usunąć pytania, które jest w module (także w szkicu albo w starszej wersji).';
  END IF;
  RETURN OLD;
END;
$function$;

-- Pytanie stojące w danym widoku modułu: wersja użytkownika (przypięta w
-- postępie), a bez postępu wersja live.
CREATE OR REPLACE FUNCTION public.open_question_in_view(p_user_id uuid, p_module_id uuid, p_view_id text)
 RETURNS uuid LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $function$
  SELECT q.id
    FROM public.module_versions mv
    CROSS JOIN LATERAL jsonb_array_elements(mv.flow_data->'views') AS v(view)
    JOIN public.open_questions q ON q.id::text = v.view->'config'->>'question_id'
   WHERE mv.id = COALESCE(
           (SELECT p.module_version_id FROM public.module_progress p WHERE p.module_id = p_module_id AND p.user_id = p_user_id),
           (SELECT m.live_version_id FROM public.modules m WHERE m.id = p_module_id))
     AND mv.module_id = p_module_id
     AND v.view->>'id' = p_view_id
     AND v.view->>'block_type' = 'exercise-open-question'
   LIMIT 1;
$function$;

-- Porównania użytkownika. „Wtedy” / „teraz” = kolejność odpowiedzi w czasie.
-- Do uzupełnienia na górze, potem najnowsze.
CREATE OR REPLACE FUNCTION public.user_then_now_list(p_user_id uuid, p_question_id uuid DEFAULT NULL)
 RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $function$
  SELECT COALESCE(jsonb_agg(jsonb_build_object(
           'question_id', t.question_id,
           'question', q.text,
           'change_text', t.change_text,
           'unlocked_at', t.created_at,
           'then', jsonb_build_object('answer', a.list[1]->>'answer', 'module_title', a.list[1]->>'module_title', 'at', a.list[1]->>'at'),
           'now', jsonb_build_object('answer', a.list[2]->>'answer', 'module_title', a.list[2]->>'module_title', 'at', a.list[2]->>'at'))
           ORDER BY t.change_text IS NOT NULL, t.created_at DESC), '[]'::jsonb)
    FROM public.user_then_now t
    JOIN public.open_questions q ON q.id = t.question_id
    JOIN LATERAL (
      SELECT array_agg(jsonb_build_object('answer', ua.answer, 'module_title', m.title, 'at', ua.created_at)
                       ORDER BY ua.created_at, ua.module_id) AS list
        FROM public.user_open_answers ua
        JOIN public.modules m ON m.id = ua.module_id
       WHERE ua.user_id = t.user_id AND ua.question_id = t.question_id
    ) a ON cardinality(a.list) >= 2
   WHERE t.user_id = p_user_id AND (p_question_id IS NULL OR t.question_id = p_question_id);
$function$;

-- Stan pytania w module dla użytkownika (wspólny wynik RPC poniżej).
CREATE OR REPLACE FUNCTION public.open_question_state(p_user_id uuid, p_module_id uuid, p_question_id uuid)
 RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE
  v_text text;
  v_answer text;
  v_others integer;
  v_completed boolean;
  v_revealed boolean;
  v_can_write boolean;
  v_comes_back boolean;
  v_compare jsonb;
BEGIN
  SELECT q.text INTO v_text FROM public.open_questions q WHERE q.id = p_question_id;

  SELECT a.answer INTO v_answer FROM public.user_open_answers a
   WHERE a.user_id = p_user_id AND a.question_id = p_question_id AND a.module_id = p_module_id;

  SELECT count(*) INTO v_others FROM public.user_open_answers a
   WHERE a.user_id = p_user_id AND a.question_id = p_question_id AND a.module_id <> p_module_id;

  v_completed := EXISTS (
    SELECT 1 FROM public.module_progress p
     WHERE p.user_id = p_user_id AND p.module_id = p_module_id AND p.completed_at IS NOT NULL);
  v_revealed := EXISTS (
    SELECT 1 FROM public.user_then_now t WHERE t.user_id = p_user_id AND t.question_id = p_question_id);
  v_can_write := NOT v_completed AND NOT v_revealed AND v_others < 2;

  -- Czy zapytamy jeszcze raz: nieukończony moduł ścieżki z tym samym pytaniem.
  v_comes_back := v_others = 0 AND EXISTS (
    SELECT 1
      FROM public.user_paths up
      JOIN public.path_module_positions(up.path_id) pos ON pos.module_id <> p_module_id
      JOIN public.modules m ON m.id = pos.module_id
      JOIN public.module_versions mv ON mv.id = m.live_version_id
     WHERE up.user_id = p_user_id
       AND EXISTS (
         SELECT 1 FROM public.flow_open_question_ids(mv.flow_data) AS u(question_id)
          WHERE u.question_id = p_question_id::text)
       AND NOT EXISTS (
         SELECT 1 FROM public.module_progress p
          WHERE p.user_id = p_user_id AND p.module_id = m.id AND p.completed_at IS NOT NULL));

  -- Porównanie tylko w module, w którym padła jedna z dwóch odpowiedzi.
  IF v_revealed AND v_answer IS NOT NULL THEN
    v_compare := public.user_then_now_list(p_user_id, p_question_id)->0;
  END IF;

  RETURN jsonb_build_object(
    'question_id', p_question_id,
    'question', v_text,
    'answered', v_answer IS NOT NULL,
    -- Schowana: moduł ukończony, a porównanie jeszcze zamknięte.
    'answer', CASE WHEN v_can_write OR v_revealed THEN v_answer END,
    'can_write', v_can_write,
    'comes_back', v_comes_back,
    'then_now', v_compare
  );
END;
$function$;

-- ---------- RPC: aplikacja mobilna ----------

-- Zwraca: {question_id, question, answered, answer|null, can_write, comes_back,
--          then_now|null: {question_id, question, change_text|null, unlocked_at,
--          then: {answer, module_title, at}, now: {…}}}
CREATE OR REPLACE FUNCTION public.get_open_question(p_module_id uuid, p_view_id text)
 RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_question uuid;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Brak zalogowanego użytkownika.';
  END IF;
  v_question := public.open_question_in_view(v_uid, p_module_id, p_view_id);
  IF v_question IS NULL THEN
    RAISE EXCEPTION 'To pytanie jest niedostępne.';
  END IF;
  RETURN public.open_question_state(v_uid, p_module_id, v_question);
END;
$function$;

-- Zapis odpowiedzi (także poprawka przed końcem modułu). Druga odpowiedź od razu
-- odblokowuje porównanie. Gdy pisać już nie wolno, nic nie zmienia i oddaje stan
-- (bezpieczne ponowienie po zerwanym połączeniu).
CREATE OR REPLACE FUNCTION public.save_open_answer(p_module_id uuid, p_view_id text, p_answer text)
 RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_question uuid;
  v_answer text := btrim(p_answer);
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Brak zalogowanego użytkownika.';
  END IF;
  v_question := public.open_question_in_view(v_uid, p_module_id, p_view_id);
  IF v_question IS NULL THEN
    RAISE EXCEPTION 'To pytanie jest niedostępne.';
  END IF;
  IF v_answer IS NULL OR char_length(v_answer) NOT BETWEEN 3 AND 1000 THEN
    RAISE EXCEPTION 'Odpowiedź musi mieć od 3 do 1000 znaków.';
  END IF;

  -- Dwa telefony naraz: zapisy jednego pytania idą po kolei.
  PERFORM pg_advisory_xact_lock(hashtextextended(v_uid::text || v_question::text, 0));

  IF (public.open_question_state(v_uid, p_module_id, v_question)->>'can_write')::boolean THEN
    INSERT INTO public.user_open_answers (user_id, question_id, module_id, answer)
    VALUES (v_uid, v_question, p_module_id, v_answer)
    ON CONFLICT (user_id, question_id, module_id) DO UPDATE SET answer = EXCLUDED.answer, updated_at = now();

    IF (SELECT count(*) FROM public.user_open_answers WHERE user_id = v_uid AND question_id = v_question) >= 2 THEN
      INSERT INTO public.user_then_now (user_id, question_id) VALUES (v_uid, v_question)
      ON CONFLICT (user_id, question_id) DO NOTHING;
    END IF;
  END IF;

  RETURN public.open_question_state(v_uid, p_module_id, v_question);
END;
$function$;

CREATE OR REPLACE FUNCTION public.get_my_then_now()
 RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $function$
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Brak zalogowanego użytkownika.';
  END IF;
  RETURN public.user_then_now_list(auth.uid());
END;
$function$;

-- „Co się zmieniło?” – zapis i późniejsza poprawka. Zwraca porównanie.
CREATE OR REPLACE FUNCTION public.save_then_now(p_question_id uuid, p_change_text text)
 RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_text text := btrim(p_change_text);
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Brak zalogowanego użytkownika.';
  END IF;
  IF v_text IS NULL OR char_length(v_text) NOT BETWEEN 3 AND 1000 THEN
    RAISE EXCEPTION 'Tekst musi mieć od 3 do 1000 znaków.';
  END IF;
  UPDATE public.user_then_now SET change_text = v_text, updated_at = now()
   WHERE user_id = v_uid AND question_id = p_question_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'To porównanie jest niedostępne.';
  END IF;
  RETURN public.user_then_now_list(v_uid, p_question_id)->0;
END;
$function$;

-- ---------- RPC: panel admina ----------

-- Biblioteka: użycia i LICZBA osób, które odpowiedziały (bez treści odpowiedzi).
-- Zwraca: [{id, text, created_at, updated_at, people, can_delete,
--   path_uses: [{path_id, module_id, module_title, ord, chapter_no, chapter_title}],
--   live_modules: [{id, title}], draft_modules: [{id, title}]}]
-- path_uses = wersje live w opublikowanych układach ścieżek.
CREATE OR REPLACE FUNCTION public.get_open_questions_overview()
 RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $function$
BEGIN
  IF NOT public.has_role('admin') THEN
    RAISE EXCEPTION 'Brak uprawnień administratora.';
  END IF;

  RETURN (
    WITH live AS (
      SELECT DISTINCT m.id AS module_id, m.title, u.question_id
        FROM public.modules m
        JOIN public.module_versions mv ON mv.id = m.live_version_id
        CROSS JOIN LATERAL public.flow_open_question_ids(mv.flow_data) AS u(question_id)
    ), drafts AS (
      SELECT DISTINCT m.id AS module_id, m.title, u.question_id
        FROM public.modules m
        JOIN public.module_drafts d ON d.module_id = m.id
        CROSS JOIN LATERAL public.flow_open_question_ids(d.flow_data) AS u(question_id)
    ), versions AS (
      SELECT DISTINCT u.question_id
        FROM public.module_versions v
        CROSS JOIN LATERAL public.flow_open_question_ids(v.flow_data) AS u(question_id)
    ), spots AS (
      SELECT p.id AS path_id, c.no AS chapter_no, c.ch->>'title' AS chapter_title,
             pos.module_id, pos.ord
        FROM public.paths p
        CROSS JOIN LATERAL jsonb_array_elements(p.layout->'chapters') WITH ORDINALITY AS c(ch, no)
        CROSS JOIN LATERAL jsonb_array_elements(c.ch->'nodes') AS n
        JOIN LATERAL public.path_module_positions(p.id) pos ON pos.module_id::text = n->>'module_id'
    )
    SELECT COALESCE(jsonb_agg(jsonb_build_object(
             'id', q.id, 'text', q.text, 'created_at', q.created_at, 'updated_at', q.updated_at,
             'people', a.people,
             'can_delete', a.people = 0
               AND NOT EXISTS (SELECT 1 FROM versions v WHERE v.question_id = q.id::text)
               AND NOT EXISTS (SELECT 1 FROM drafts d WHERE d.question_id = q.id::text),
             'path_uses', COALESCE((
               SELECT jsonb_agg(jsonb_build_object(
                        'path_id', s.path_id, 'module_id', l.module_id, 'module_title', l.title,
                        'ord', s.ord, 'chapter_no', s.chapter_no, 'chapter_title', s.chapter_title)
                        ORDER BY s.path_id, s.ord)
                 FROM live l JOIN spots s ON s.module_id = l.module_id
                WHERE l.question_id = q.id::text), '[]'::jsonb),
             'live_modules', COALESCE((
               SELECT jsonb_agg(jsonb_build_object('id', l.module_id, 'title', l.title) ORDER BY l.title)
                 FROM live l WHERE l.question_id = q.id::text), '[]'::jsonb),
             'draft_modules', COALESCE((
               SELECT jsonb_agg(jsonb_build_object('id', d.module_id, 'title', d.title) ORDER BY d.title)
                 FROM drafts d WHERE d.question_id = q.id::text), '[]'::jsonb))
             ORDER BY q.created_at DESC, q.id), '[]'::jsonb)
      FROM public.open_questions q
      CROSS JOIN LATERAL (
        SELECT count(DISTINCT ua.user_id)::integer AS people
          FROM public.user_open_answers ua WHERE ua.question_id = q.id
      ) a
  );
END;
$function$;

-- ---------- Uprawnienia do funkcji ----------
-- Wewnętrzne: nikt z zewnątrz (sync dla cudzego user_id, odczyt cudzych stron).
REVOKE EXECUTE ON FUNCTION public.sync_user_growth(uuid, boolean) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.user_notebook_pages(uuid) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.path_module_positions(uuid) FROM PUBLIC, anon;

REVOKE EXECUTE ON FUNCTION public.get_my_shelf() FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.get_my_notebook(uuid) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.mark_notebook_page_seen(uuid) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.claim_growth_celebration() FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.get_notebook_shelf_status() FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.get_notebook_page_positions(uuid) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.reorder_notebooks(uuid[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.path_module_positions(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_my_shelf() TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_my_notebook(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.mark_notebook_page_seen(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.claim_growth_celebration() TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_notebook_shelf_status() TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_notebook_page_positions(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.reorder_notebooks(uuid[]) TO authenticated;

-- Pytania otwarte (T8.2): wewnętrzne bez dostępu z zewnątrz.
REVOKE EXECUTE ON FUNCTION public.validate_open_questions(uuid, jsonb) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.open_questions_delete_guard() FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.open_question_in_view(uuid, uuid, text) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.user_then_now_list(uuid, uuid) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.open_question_state(uuid, uuid, uuid) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.get_open_question(uuid, text) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.save_open_answer(uuid, text, text) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.get_my_then_now() FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.save_then_now(uuid, text) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.get_open_questions_overview() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_open_question(uuid, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.save_open_answer(uuid, text, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_my_then_now() TO authenticated;
GRANT EXECUTE ON FUNCTION public.save_then_now(uuid, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_open_questions_overview() TO authenticated;

-- ---------- Triggers ----------
CREATE TRIGGER set_profiles_updated_at BEFORE UPDATE ON public.profiles FOR EACH ROW EXECUTE FUNCTION set_profile_updated_at();
CREATE TRIGGER on_auth_user_created AFTER INSERT ON auth.users FOR EACH ROW EXECUTE FUNCTION handle_new_user_profile();
CREATE TRIGGER on_auth_user_created_assign_role AFTER INSERT ON auth.users FOR EACH ROW EXECUTE FUNCTION handle_new_user_role();
CREATE TRIGGER on_auth_user_created_quiz_status AFTER INSERT ON auth.users FOR EACH ROW EXECUTE FUNCTION handle_new_user_quiz_status();
CREATE TRIGGER module_versions_guard BEFORE UPDATE OR DELETE ON public.module_versions FOR EACH ROW EXECUTE FUNCTION public.module_versions_guard();
CREATE TRIGGER modules_delete_guard BEFORE DELETE ON public.modules FOR EACH ROW EXECUTE FUNCTION public.modules_delete_guard();
CREATE TRIGGER modules_create_draft AFTER INSERT ON public.modules FOR EACH ROW EXECUTE FUNCTION public.modules_create_draft();
CREATE TRIGGER quiz_versions_guard BEFORE UPDATE OR DELETE ON public.quiz_versions FOR EACH ROW EXECUTE FUNCTION public.quiz_versions_guard();
CREATE TRIGGER quiz_submissions_assign_path AFTER INSERT OR UPDATE OF computed_result ON public.quiz_submissions FOR EACH ROW EXECUTE FUNCTION public.assign_user_path_from_result();
CREATE TRIGGER module_progress_growth_sync AFTER INSERT OR UPDATE OF completed_at ON public.module_progress FOR EACH ROW EXECUTE FUNCTION public.module_progress_growth_sync();
CREATE TRIGGER notebook_paths_limit BEFORE INSERT ON public.notebook_paths FOR EACH ROW EXECUTE FUNCTION public.notebook_paths_limit();
CREATE TRIGGER notebooks_touch_updated_at BEFORE UPDATE ON public.notebooks FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();
CREATE TRIGGER notebook_pages_touch_updated_at BEFORE UPDATE ON public.notebook_pages FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();
CREATE TRIGGER open_questions_touch_updated_at BEFORE UPDATE ON public.open_questions FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();
CREATE TRIGGER open_questions_delete_guard BEFORE DELETE ON public.open_questions FOR EACH ROW EXECUTE FUNCTION public.open_questions_delete_guard();
