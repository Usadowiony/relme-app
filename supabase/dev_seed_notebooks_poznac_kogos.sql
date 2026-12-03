-- ============================================================
-- TYLKO NA CZAS TESTÓW (T8.1): zeszyty Rozwoju dla ścieżki „Poznać kogoś”.
-- Wymaga: dev_seed_path_poznac_kogos.sql (12 modułów o stałych id) i T8.1 w bazie.
--
-- Co tworzy:
--   3 zeszyty na ścieżce „Poznać kogoś” (spełniają zasady: 3–6 zeszytów,
--   min. 6 stron), razem 19 stron, w tym:
--   - stronę z DWOMA modułami-nagrodami („Pierwsza randka bez presji”),
--   - moduł dający DWIE strony w jednym zeszycie („Rozmowa, która płynie”),
--   - moduły dające strony w różnych zeszytach,
--   - jeden SZKIC (niewidoczny w aplikacji, w panelu z numerem).
--   Użytkownik testowy (bfae6b12…) ma część modułów ukończonych: jego strony
--   odkryją się przy pierwszym otwarciu zakładki Rozwój (leniwa synchronizacja).
--
-- Ponowne uruchomienie jest bezpieczne (stałe id, upsert).
-- Sprzątanie: DELETE FROM public.notebooks WHERE id::text LIKE 'b8000000-0000-4000-8000-%';
--   (kaskadowo usuwa strony, przypisania i odkrycia użytkowników).
-- ============================================================

BEGIN;

-- ---------- Zeszyty ----------
INSERT INTO public.notebooks (id, name, color_key, position) VALUES
  ('b8000000-0000-4000-8000-000000000001', 'Ja w relacji',   'coral', 1),
  ('b8000000-0000-4000-8000-000000000002', 'Pierwsze kroki', 'teal',  2),
  ('b8000000-0000-4000-8000-000000000003', 'Rozmowa',        'blue',  3)
ON CONFLICT (id) DO UPDATE
  SET name = EXCLUDED.name, color_key = EXCLUDED.color_key, position = EXCLUDED.position;

INSERT INTO public.notebook_paths (notebook_id, path_id)
SELECT n.id, p.id
  FROM (VALUES ('b8000000-0000-4000-8000-000000000001'::uuid),
               ('b8000000-0000-4000-8000-000000000002'::uuid),
               ('b8000000-0000-4000-8000-000000000003'::uuid)) AS n(id)
  CROSS JOIN public.paths p
 WHERE p.slug = 'poznac-kogos'
   AND NOT EXISTS (SELECT 1 FROM public.notebook_paths x WHERE x.notebook_id = n.id AND x.path_id = p.id);

-- ---------- Strony ----------
INSERT INTO public.notebook_pages (id, notebook_id, title, body, is_published) VALUES
  -- Ja w relacji
  ('b8000000-0000-4000-8001-000000000101', 'b8000000-0000-4000-8000-000000000001', 'Czego naprawdę szukam',
   E'Zanim zaczniesz kogoś szukać, warto wiedzieć, **czego właściwie potrzebujesz**.\nNie chodzi o listę cech idealnej osoby, tylko o to, jak chcesz się czuć w relacji: bezpiecznie, swobodnie, ciekawie.\nWróć do tej strony, kiedy poczujesz, że gonisz za czymś, co do Ciebie nie pasuje.', true),
  ('b8000000-0000-4000-8001-000000000102', 'b8000000-0000-4000-8000-000000000001', 'Moje wartości',
   E'Wartości to Twój kompas. Kiedy wiesz, co jest dla Ciebie ważne, łatwiej zauważyć, z kim Ci po drodze.\n**Trzy wartości** z modułu to dobry punkt wyjścia do rozmowy, nie test dla drugiej osoby.', true),
  ('b8000000-0000-4000-8001-000000000103', 'b8000000-0000-4000-8000-000000000001', 'Odwaga to umiejętność',
   E'Odwagi nie dostaje się w prezencie. **Odwagę się ćwiczy**, małymi krokami.\nKażda krótka rozmowa z nieznajomą osobą to trening, nawet jeśli nic z niej nie wyniknie.', true),
  ('b8000000-0000-4000-8001-000000000104', 'b8000000-0000-4000-8000-000000000001', 'Granice to nie mury',
   E'Granica mówi drugiej osobie, **jak się z Tobą obchodzić**. Nie odpycha, tylko porządkuje.\nJasno postawiona granica na początku oszczędza wielu nieporozumień później.', true),
  ('b8000000-0000-4000-8001-000000000105', 'b8000000-0000-4000-8000-000000000001', 'Czekanie na wiadomość',
   E'Cisza po randce nie zawsze znaczy „nie”. Czasem ktoś po prostu ma pełny tydzień.\nZamiast zgadywać, **napisz to, co naprawdę myślisz**: krótko i bez presji.', true),
  ('b8000000-0000-4000-8001-000000000106', 'b8000000-0000-4000-8000-000000000001', 'Czego chcę dalej',
   E'Po kilku spotkaniach przychodzi pytanie: co to właściwie jest?\nNie musisz znać odpowiedzi od razu. Ważne, żeby **zapytać siebie, a potem drugą osobę**.', true),

  -- Pierwsze kroki
  ('b8000000-0000-4000-8001-000000000201', 'b8000000-0000-4000-8000-000000000002', 'Pierwsze wrażenie',
   E'Pierwsze wrażenie robi się w kilka sekund, ale **nie jest wyrokiem**.\nUśmiech, kontakt wzrokowy i ciekawość drugiej osoby znaczą więcej niż idealny strój.', true),
  ('b8000000-0000-4000-8001-000000000202', 'b8000000-0000-4000-8000-000000000002', 'Sygnały zainteresowania',
   E'Zainteresowanie widać w drobiazgach: ktoś dopytuje, pamięta szczegóły, sam proponuje kolejne spotkanie.\n**Jeden sygnał to za mało**, patrz na całość.', true),
  ('b8000000-0000-4000-8001-000000000203', 'b8000000-0000-4000-8000-000000000002', 'Plan na pierwszą randkę',
   E'Dobra pierwsza randka jest **krótka, w neutralnym miejscu i z łatwym wyjściem**.\nKawa albo spacer dają więcej swobody niż kolacja na trzy dania.', true),
  ('b8000000-0000-4000-8001-000000000204', 'b8000000-0000-4000-8000-000000000002', 'Czerwone flagi',
   E'Brak szacunku dla Twojego „nie”, presja i niespójne historie to **sygnały, których nie warto tłumaczyć**.\nZaufaj swojemu odczuciu: jeśli coś Ci nie pasuje, masz prawo wyjść.', true),
  ('b8000000-0000-4000-8001-000000000205', 'b8000000-0000-4000-8000-000000000002', 'Pierwsza randka bez presji',
   E'Randka to nie rozmowa kwalifikacyjna. **Nie musisz nikogo przekonywać**, wystarczy, że będziesz sobą.\nNajlepsze spotkania to te, po których obie osoby czują, że mogły odetchnąć.', true),
  ('b8000000-0000-4000-8001-000000000206', 'b8000000-0000-4000-8000-000000000002', 'Krok dalej',
   E'Kiedy spotkania stają się regularne, warto zatrzymać się i sprawdzić, **czy oboje idziecie w tę samą stronę**.', true),

  -- Rozmowa
  ('b8000000-0000-4000-8001-000000000301', 'b8000000-0000-4000-8000-000000000003', 'Mówić o sobie',
   E'Dobra rozmowa zaczyna się od tego, że **wiesz, co chcesz powiedzieć o sobie**.\nNie chodzi o autoprezentację, tylko o szczerość.', true),
  ('b8000000-0000-4000-8001-000000000302', 'b8000000-0000-4000-8000-000000000003', 'Pytania otwarte',
   E'Pytanie „czy lubisz podróże?” kończy się na „tak”. Pytanie „**jaka podróż najbardziej Cię zmieniła?**” otwiera historię.\nPytaj o doświadczenia, nie o fakty.', true),
  ('b8000000-0000-4000-8001-000000000303', 'b8000000-0000-4000-8000-000000000003', 'Rozmowa, która płynie',
   E'Rozmowa płynie, kiedy **obie strony słuchają, a nie tylko czekają na swoją kolej**.\nNawiąż do tego, co przed chwilą padło, zanim zmienisz temat.', true),
  ('b8000000-0000-4000-8001-000000000304', 'b8000000-0000-4000-8000-000000000003', 'Cisza w rozmowie',
   E'Chwila ciszy to nie porażka. **Daj jej wybrzmieć**, często to wtedy pada coś ważnego.', true),
  ('b8000000-0000-4000-8001-000000000305', 'b8000000-0000-4000-8000-000000000003', 'Wiadomość po spotkaniu',
   E'Krótka wiadomość po spotkaniu mówi więcej niż długi elaborat.\n**Nazwij jedną rzecz, która Ci się podobała**, to wystarczy.', true),
  ('b8000000-0000-4000-8001-000000000306', 'b8000000-0000-4000-8000-000000000003', 'Jak mówić o granicach',
   E'O granicach mów **wprost i spokojnie**, w pierwszej osobie: „potrzebuję”, „nie czuję się dobrze, gdy…”.', true),
  ('b8000000-0000-4000-8001-000000000307', 'b8000000-0000-4000-8000-000000000003', 'Trudne tematy (szkic)',
   '', false)
ON CONFLICT (id) DO UPDATE
  SET notebook_id = EXCLUDED.notebook_id, title = EXCLUDED.title,
      body = EXCLUDED.body, is_published = EXCLUDED.is_published;

-- ---------- Nagrody: moduł → strona ----------
-- Moduły (dev_seed_path_poznac_kogos.sql), w kolejności na ścieżce:
--   1 Czego naprawdę szukasz?        f26420b9…   7 Pytania otwarte w praktyce     3f18926b…
--   2 Twoje wartości w związku       46fc6274…   8 Rozmowa, która płynie          c72c081e…
--   3 Pierwsze wrażenie              e40e9535…   9 Granice od pierwszego dnia     0fc51ed8…
--   4 Sygnały zainteresowania        6b1227ea…  10 Czerwone flagi na randce       52313b09…
--   5 Odwaga, by zagadać             d92658be…  11 Po randce: napisać czy czekać? c9a1c9dd…
--   6 Jak zaplanować pierwszą randkę 4921d0d4…  12 Czy to coś więcej?             cde749fe…
INSERT INTO public.notebook_page_modules (page_id, module_id) VALUES
  ('b8000000-0000-4000-8001-000000000101', 'f26420b9-63b8-5aa6-90e1-c509798ee480'),
  ('b8000000-0000-4000-8001-000000000102', '46fc6274-3d94-533e-ae0f-741856c808fe'),
  ('b8000000-0000-4000-8001-000000000103', 'd92658be-e177-5f8f-a2b4-331e9e3ba315'),
  ('b8000000-0000-4000-8001-000000000104', '0fc51ed8-4805-5123-9249-040e63dc983d'),
  ('b8000000-0000-4000-8001-000000000105', 'c9a1c9dd-0243-5e00-9ba7-38bafea0294b'),
  ('b8000000-0000-4000-8001-000000000106', 'cde749fe-52e8-5315-9786-a2a1c636c650'),

  ('b8000000-0000-4000-8001-000000000201', 'e40e9535-e0eb-51ab-881a-e60ffdc7ee8f'),
  ('b8000000-0000-4000-8001-000000000202', '6b1227ea-966b-5845-9f40-4cc6eda0c365'),
  ('b8000000-0000-4000-8001-000000000203', '4921d0d4-6eb0-5c8e-bade-f44a935c1b69'),
  ('b8000000-0000-4000-8001-000000000204', '52313b09-b8d3-5dc0-bbe0-e7a62b966ca8'),
  ('b8000000-0000-4000-8001-000000000205', 'e40e9535-e0eb-51ab-881a-e60ffdc7ee8f'),
  ('b8000000-0000-4000-8001-000000000205', '4921d0d4-6eb0-5c8e-bade-f44a935c1b69'),
  ('b8000000-0000-4000-8001-000000000206', 'cde749fe-52e8-5315-9786-a2a1c636c650'),

  ('b8000000-0000-4000-8001-000000000301', 'f26420b9-63b8-5aa6-90e1-c509798ee480'),
  ('b8000000-0000-4000-8001-000000000302', '3f18926b-f56b-5e33-aa28-5728482d81a8'),
  ('b8000000-0000-4000-8001-000000000303', 'c72c081e-0099-5b35-a8c2-d84526e9beb4'),
  ('b8000000-0000-4000-8001-000000000304', 'c72c081e-0099-5b35-a8c2-d84526e9beb4'),
  ('b8000000-0000-4000-8001-000000000305', 'c9a1c9dd-0243-5e00-9ba7-38bafea0294b'),
  ('b8000000-0000-4000-8001-000000000306', '0fc51ed8-4805-5123-9249-040e63dc983d'),
  ('b8000000-0000-4000-8001-000000000307', '52313b09-b8d3-5dc0-bbe0-e7a62b966ca8')
ON CONFLICT DO NOTHING;

COMMIT;
