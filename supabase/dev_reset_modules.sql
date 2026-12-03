-- ============================================================
-- TYLKO NA CZAS TESTÓW: usuwa WSZYSTKIE moduły i wszystko, co z nimi związane.
-- Nie uruchamiać na produkcji z prawdziwymi użytkownikami.
--
-- Czyści: modules, module_drafts, module_versions (także opublikowane i archiwalne),
--         module_progress (postęp wszystkich użytkowników), module_poll_votes (głosy w sondażach),
--         module_paths (przypisania modułów do ścieżek) oraz układy WSZYSTKICH ścieżek
--         (opublikowane i szkice – wskazywałyby na usunięte moduły).
--         notebook_page_modules (moduły-nagrody stron), user_page_unlocks (odkryte strony),
--         user_open_answers i user_then_now (odpowiedzi na pytania otwarte i porównania).
-- Zostają: zeszyty, strony, biblioteka pytań otwartych i etap wiśni (user_growth).
-- Nie rusza: quizu, użytkowników, profili, przypisanych ścieżek (user_paths), biblioteki mediów.
--
-- TRUNCATE nie odpala triggerów wierszowych, więc zabezpieczenia
-- „opublikowanego modułu nie da się usunąć” nie blokują czyszczenia –
-- i dalej działają normalnie dla zwykłego DELETE.
-- ============================================================

-- 1) Podgląd: co zostanie usunięte.
SELECT
  (SELECT count(*) FROM public.modules)           AS modules,
  (SELECT count(*) FROM public.module_versions)   AS versions,
  (SELECT count(*) FROM public.module_drafts)     AS drafts,
  (SELECT count(*) FROM public.module_progress)   AS progress,
  (SELECT count(*) FROM public.module_poll_votes) AS poll_votes,
  (SELECT count(*) FROM public.module_paths)      AS module_paths,
  (SELECT sum(jsonb_array_length(layout->'chapters')) FROM public.paths) AS published_chapters;

-- 2) Czyszczenie (wszystkie tabele w jednym poleceniu, bo nawzajem się wskazują).
TRUNCATE TABLE
  public.user_then_now,
  public.user_open_answers,
  public.user_page_unlocks,
  public.notebook_page_modules,
  public.module_paths,
  public.module_poll_votes,
  public.module_progress,
  public.module_drafts,
  public.module_versions,
  public.modules;

-- 3) Puste układy ścieżek (moduły, na które wskazywały, już nie istnieją).
UPDATE public.paths SET layout = '{"schema_version": 1, "chapters": []}'::jsonb, published_at = NULL, published_by = NULL;
UPDATE public.path_drafts SET layout = '{"schema_version": 1, "chapters": []}'::jsonb, revision = revision + 1, updated_at = now();
