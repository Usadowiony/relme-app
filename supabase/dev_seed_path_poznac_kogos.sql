-- ============================================================
-- TYLKO NA CZAS TESTÓW (T7): ścieżka „Poznać kogoś” z dwoma rozdziałami
-- i 12 krótkimi, OPUBLIKOWANYMI modułami (2–3 widoki, ok. 2–4 min każdy).
-- Wygenerowane skryptem – treść modułów przeszła walidację publikacji z
-- relme-web (validateFlowContent), a normalizeFlow niczego w niej nie zmienia.
--
-- Co robi:
--   1. Tworzy 12 modułów (każdy typ w obu rozdziałach), dla każdego szkic +
--      wersja v1 opublikowana (live). Część modułów jest przypisana tylko do
--      ścieżki „Poznać kogoś”, reszta jest uniwersalna (test filtrów).
--   2. Ustawia OPUBLIKOWANY układ ścieżki „Poznać kogoś” (paths.layout) i taki
--      sam szkic (path_drafts.layout, revision + 1).
--   3. Przypisuje ścieżkę „Poznać kogoś” użytkownikowi testowemu
--      bfae6b12-c8aa-4d64-abda-643d37ed60d7 (NADPISUJE jego dotychczasową ścieżkę).
--
-- Rozwidlenia do przetestowania:
--   Rozdział 1 „Zanim kogoś poznasz” (4 rzędy):
--     [Czego naprawdę szukasz? – wiedza]                    (start)
--        ├─> [Twoje wartości – ćwiczenie]  (lewo)
--        └─> [Pierwsze wrażenie – lekcja]  (prawo)
--               └─> [Sygnały zainteresowania – ćwiczenie]   ŚLEPY ZAUŁEK
--     [Twoje wartości] + [Pierwsze wrażenie] ─> [Odwaga, by zagadać – lekcja]  (wymaga OBU)
--   Rozdział 2 „Pierwsze randki” (5 rzędów):
--     [Jak zaplanować randkę – lekcja] (start, lewo)   [Rozmowa, która płynie – wiedza] (start, prawo)
--     oba ─> [Pytania otwarte – ćwiczenie] (środek)
--     [Rozmowa…] ─> [Czerwone flagi – ćwiczenie] (przeskok o rząd w dół)  ŚLEPY ZAUŁEK
--     [Pytania otwarte] ─> [Granice – wiedza] (lewo) i ─> [Po randce – ćwiczenie] (przeskok o rząd)
--     [Granice] + [Po randce] ─> [Czy to coś więcej? – lekcja]  (wymaga OBU)
--
-- Ponowne uruchomienie jest bezpieczne: moduły mają stałe id – istniejące
-- zostają bez zmian (opublikowanych wersji i tak nie da się zmienić), układ
-- i przypisanie ścieżki są ustawiane od nowa. Skrypt przerywa działanie,
-- jeśli „Poznać kogoś” ma już opublikowany układ, który NIE pochodzi z tego skryptu.
-- Postęp użytkownika testowego w tych modułach (do testów od zera):
--   DELETE FROM public.module_progress WHERE user_id = 'bfae6b12-c8aa-4d64-abda-643d37ed60d7'
--     AND module_id IN (SELECT id FROM public.modules WHERE id::text = ANY (ARRAY['f26420b9-63b8-5aa6-90e1-c509798ee480', '46fc6274-3d94-533e-ae0f-741856c808fe', 'e40e9535-e0eb-51ab-881a-e60ffdc7ee8f', '6b1227ea-966b-5845-9f40-4cc6eda0c365', 'd92658be-e177-5f8f-a2b4-331e9e3ba315', '4921d0d4-6eb0-5c8e-bade-f44a935c1b69', 'c72c081e-0099-5b35-a8c2-d84526e9beb4', '3f18926b-f56b-5e33-aa28-5728482d81a8', '0fc51ed8-4805-5123-9249-040e63dc983d', '52313b09-b8d3-5dc0-bbe0-e7a62b966ca8', 'c9a1c9dd-0243-5e00-9ba7-38bafea0294b', 'cde749fe-52e8-5315-9786-a2a1c636c650']));
-- ============================================================

BEGIN;

DO $seed$
DECLARE
  v_path_id uuid;
  v_layout jsonb;
BEGIN
  SELECT id, layout INTO v_path_id, v_layout FROM public.paths WHERE slug = 'poznac-kogos';
  IF v_path_id IS NULL THEN
    RAISE EXCEPTION 'Brak ścieżki poznac-kogos – najpierw uruchom migrację T7.';
  END IF;
  IF jsonb_array_length(COALESCE(v_layout->'chapters', '[]'::jsonb)) > 0
     AND NOT (v_layout->'chapters' @> '[{"id": "95545aaa-c99f-5e08-a68d-0356f4b5d4e7"}]'::jsonb) THEN
    RAISE EXCEPTION 'Ścieżka „Poznać kogoś” ma już opublikowany układ spoza skryptu testowego – nie nadpisuję go.';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM auth.users WHERE id = 'bfae6b12-c8aa-4d64-abda-643d37ed60d7') THEN
    RAISE EXCEPTION 'Nie ma użytkownika testowego bfae6b12-c8aa-4d64-abda-643d37ed60d7.';
  END IF;
END
$seed$;

-- ---------- Czego naprawdę szukasz? (knowledge, 2 widoki) ----------
INSERT INTO public.modules (id, title, description, kind)
VALUES ('f26420b9-63b8-5aa6-90e1-c509798ee480', 'Czego naprawdę szukasz?', 'Zanim zaczniesz szukać, warto wiedzieć czego. Poznasz różnicę między „typem” a wartościami.', 'knowledge')
ON CONFLICT (id) DO NOTHING;
INSERT INTO public.module_versions (id, module_id, version_number, name, flow_data, published_at)
VALUES ('d234a0a4-ede0-5c2c-80d1-655770d80f68', 'f26420b9-63b8-5aa6-90e1-c509798ee480', 1, 'v1 – dane testowe', $json${
  "schema_version": 2,
  "views": [
    {
      "id": "42aedd47-45af-5f92-b95a-f119d873ac9c",
      "block_type": "knowledge-view",
      "config": {
        "elements": [
          {
            "id": "45853f6e-d7c3-5a76-914e-f52f52105785",
            "type": "heading",
            "level": 1,
            "text": "Typ czy {turkusowy}wartości{/}?"
          },
          {
            "id": "5d39aa60-b001-5949-8914-bfa18406d703",
            "type": "paragraph",
            "text": "Często mówimy „to nie mój typ” i mamy na myśli wygląd albo styl bycia. Tymczasem to, czy związek będzie dobry, zależy głównie od **wspólnych wartości** i tego, jak radzicie sobie z codziennością."
          },
          {
            "id": "7ba4402e-9c87-506f-822d-d464b9c61ec9",
            "type": "section-title",
            "icon": "good",
            "text": "Co sprawdza się na dłuższą metę?"
          },
          {
            "id": "5269d3e7-d5d6-577f-8cc4-ea51c70db8c9",
            "type": "list",
            "marker": "check",
            "items": [
              "Podobne podejście do bliskości i wolności",
              "Zgodność w ważnych planach (dom, dzieci, praca)",
              "Sposób rozwiązywania konfliktów",
              "Poczucie humoru, które się uzupełnia"
            ]
          }
        ]
      }
    },
    {
      "id": "51056c6a-1a27-5ab3-80ce-73b858953fff",
      "block_type": "knowledge-view",
      "config": {
        "elements": [
          {
            "id": "b809adaa-d7e6-5be7-a731-e9b71958aad3",
            "type": "heading",
            "level": 2,
            "text": "Lista „musi mieć” – krótko"
          },
          {
            "id": "b902bc1d-fe92-51dc-8044-e6126d547b7c",
            "type": "paragraph",
            "text": "Spróbuj ograniczyć swoją listę do **trzech rzeczy**, bez których związek nie ma sensu. Wszystko inne to „miło by było”."
          },
          {
            "id": "11f4a481-727d-57ad-ae03-52782c5c3c5d",
            "type": "callout",
            "variant": "info",
            "text": "Im krótsza lista warunków koniecznych, tym łatwiej zauważyć osobę, która naprawdę do Ciebie pasuje."
          }
        ]
      }
    }
  ]
}$json$::jsonb, now())
ON CONFLICT (id) DO NOTHING;
UPDATE public.module_drafts SET flow_data = (SELECT flow_data FROM public.module_versions WHERE id = 'd234a0a4-ede0-5c2c-80d1-655770d80f68')
 WHERE module_id = 'f26420b9-63b8-5aa6-90e1-c509798ee480' AND jsonb_array_length(flow_data->'views') = 0;
UPDATE public.modules SET live_version_id = 'd234a0a4-ede0-5c2c-80d1-655770d80f68' WHERE id = 'f26420b9-63b8-5aa6-90e1-c509798ee480' AND live_version_id IS NULL;
INSERT INTO public.module_paths (module_id, path_id)
SELECT 'f26420b9-63b8-5aa6-90e1-c509798ee480', id FROM public.paths WHERE slug = 'poznac-kogos'
ON CONFLICT DO NOTHING;

-- ---------- Twoje wartości w związku (exercise, 2 widoki) ----------
INSERT INTO public.modules (id, title, description, kind)
VALUES ('46fc6274-3d94-533e-ae0f-741856c808fe', 'Twoje wartości w związku', 'Krótkie ćwiczenie: sprawdź, co jest dla Ciebie najważniejsze w relacji.', 'exercise')
ON CONFLICT (id) DO NOTHING;
INSERT INTO public.module_versions (id, module_id, version_number, name, flow_data, published_at)
VALUES ('265766aa-1dc6-5a82-be6e-c967a33503b5', '46fc6274-3d94-533e-ae0f-741856c808fe', 1, 'v1 – dane testowe', $json${
  "schema_version": 2,
  "views": [
    {
      "id": "f7fc47d6-9fe8-5dcd-9116-b6853f28d873",
      "block_type": "exercise-poll",
      "config": {
        "question": "Co jest dla Ciebie najważniejsze na początku znajomości?",
        "options": [
          {
            "id": "54593ab2-f87b-5c51-b7bc-dafd3920437b",
            "text": "Swoboda w rozmowie"
          },
          {
            "id": "629897be-da3d-5816-ba17-6328b3433e5a",
            "text": "Wspólne zainteresowania"
          },
          {
            "id": "e376a0e0-af29-529b-8dc6-4986a97a9e07",
            "text": "Poczucie bezpieczeństwa"
          },
          {
            "id": "944c22e7-b44a-5eae-a777-6ac042529b6f",
            "text": "Chemia i przyciąganie"
          }
        ]
      }
    },
    {
      "id": "8ba80fc8-4cb2-5f69-aa36-0a749dfc4239",
      "block_type": "exercise-quiz",
      "config": {
        "instruction": "Zaznacz prawidłową odpowiedź.",
        "question": "Które zdanie najlepiej opisuje wartość, a nie preferencję?",
        "image": null,
        "options": [
          {
            "id": "87011858-810c-54df-a0d9-13e081fd6815",
            "text": "Lubię osoby, które słuchają tej samej muzyki co ja.",
            "is_correct": false,
            "explanation": "To preferencja – miła, ale nie decyduje o jakości związku."
          },
          {
            "id": "859566f5-751f-543f-9b0c-7dfd692a8146",
            "text": "Ważne jest dla mnie, żebyśmy mówili sobie prawdę, nawet trudną.",
            "is_correct": true,
            "explanation": "Szczerość to wartość: wpływa na zaufanie i sposób rozwiązywania problemów."
          },
          {
            "id": "c1e22989-d767-5776-b6f8-831c06efc4d0",
            "text": "Wolę wysokie osoby.",
            "is_correct": false,
            "explanation": "To preferencja dotycząca wyglądu."
          }
        ],
        "remember": {
          "variant": "remember",
          "text": "Wartości dotyczą tego, **jak żyjemy razem**. Preferencje – tego, co nam się podoba."
        }
      }
    }
  ]
}$json$::jsonb, now())
ON CONFLICT (id) DO NOTHING;
UPDATE public.module_drafts SET flow_data = (SELECT flow_data FROM public.module_versions WHERE id = '265766aa-1dc6-5a82-be6e-c967a33503b5')
 WHERE module_id = '46fc6274-3d94-533e-ae0f-741856c808fe' AND jsonb_array_length(flow_data->'views') = 0;
UPDATE public.modules SET live_version_id = '265766aa-1dc6-5a82-be6e-c967a33503b5' WHERE id = '46fc6274-3d94-533e-ae0f-741856c808fe' AND live_version_id IS NULL;

-- ---------- Pierwsze wrażenie (lesson, 3 widoki) ----------
INSERT INTO public.modules (id, title, description, kind)
VALUES ('e40e9535-e0eb-51ab-881a-e60ffdc7ee8f', 'Pierwsze wrażenie', 'Co naprawdę decyduje o pierwszym wrażeniu i jak nie dać się mu oszukać.', 'lesson')
ON CONFLICT (id) DO NOTHING;
INSERT INTO public.module_versions (id, module_id, version_number, name, flow_data, published_at)
VALUES ('7fdf945e-3b36-5a9e-afac-6ec5ad7ccbce', 'e40e9535-e0eb-51ab-881a-e60ffdc7ee8f', 1, 'v1 – dane testowe', $json${
  "schema_version": 2,
  "views": [
    {
      "id": "742cfb88-7790-5451-9858-b0c2bf9db46b",
      "block_type": "knowledge-view",
      "config": {
        "elements": [
          {
            "id": "c0083729-67ae-55e4-bbb8-287589cec765",
            "type": "heading",
            "level": 1,
            "text": "Pierwsze {fioletowy}7 sekund{/}"
          },
          {
            "id": "508e7006-8319-538b-a04a-716cbdd60ed1",
            "type": "paragraph",
            "text": "Pierwsze wrażenie powstaje bardzo szybko i opiera się głównie na mowie ciała, tonie głosu i uśmiechu. Jest ważne – ale **często się myli**."
          },
          {
            "id": "1d4e130c-c7cf-502f-8fe4-89e32bdeed42",
            "type": "list",
            "marker": "dot",
            "items": [
              "Kontakt wzrokowy pokazuje zainteresowanie",
              "Otwarta postawa zaprasza do rozmowy",
              "Uśmiech obniża napięcie obu stron"
            ]
          }
        ]
      }
    },
    {
      "id": "9da83728-020c-5dcb-bad3-2364c191e5b5",
      "block_type": "exercise-quiz",
      "config": {
        "instruction": "Zaznacz prawidłową odpowiedź.",
        "question": "Co zwykle robi najlepsze pierwsze wrażenie?",
        "image": null,
        "options": [
          {
            "id": "d6fff85d-665a-50b8-9fc1-b6ec024a1011",
            "text": "Idealnie przygotowany, zabawny monolog o sobie.",
            "is_correct": false,
            "explanation": "Monolog męczy rozmówcę – czuje się widzem, a nie uczestnikiem."
          },
          {
            "id": "88c9b191-049d-5569-b63f-4566a802d61e",
            "text": "Szczere zainteresowanie drugą osobą i pytania o nią.",
            "is_correct": true,
            "explanation": "Ludzie zapamiętują, jak się przy nas czuli. Ciekawość sprawia, że czują się ważni."
          },
          {
            "id": "9533871a-5b5e-5f53-8a18-c6d6096536c6",
            "text": "Unikanie tematów osobistych.",
            "is_correct": false,
            "explanation": "Zbytni dystans bywa odbierany jako chłód lub brak zainteresowania."
          }
        ],
        "remember": {
          "variant": "remember",
          "text": "Ciekawość drugiej osoby działa lepiej niż chęć zrobienia wrażenia."
        }
      }
    },
    {
      "id": "0ca317b5-7936-58d0-8982-87ac66ee5823",
      "block_type": "knowledge-behavioral-contrast",
      "config": {
        "kicker": "Na pierwszym spotkaniu:",
        "headline": "Bądź ciekawy, a nie „idealny” – ludzie lubią tych, przy których mogą być sobą.",
        "avoid": {
          "title": "Zamiast",
          "lead": "Starać się zaimponować, czyli:",
          "points": [
            "Opowiadać tylko o sukcesach",
            "Udawać zainteresowania, których nie masz",
            "Przerywać, żeby wtrącić swoją historię"
          ]
        },
        "focus": {
          "title": "Skup się na",
          "lead": "Prawdziwym kontakcie, czyli:",
          "points": [
            "Zadawaniu pytań i słuchaniu odpowiedzi",
            "Mówieniu o sobie po kawałku",
            "Reagowaniu na to, co mówi druga osoba"
          ]
        },
        "remember": {
          "variant": "remember",
          "text": "Pierwsze wrażenie można **poprawić**. Zainteresowanie drugą osobą zawsze działa na Twoją korzyść."
        }
      }
    }
  ]
}$json$::jsonb, now())
ON CONFLICT (id) DO NOTHING;
UPDATE public.module_drafts SET flow_data = (SELECT flow_data FROM public.module_versions WHERE id = '7fdf945e-3b36-5a9e-afac-6ec5ad7ccbce')
 WHERE module_id = 'e40e9535-e0eb-51ab-881a-e60ffdc7ee8f' AND jsonb_array_length(flow_data->'views') = 0;
UPDATE public.modules SET live_version_id = '7fdf945e-3b36-5a9e-afac-6ec5ad7ccbce' WHERE id = 'e40e9535-e0eb-51ab-881a-e60ffdc7ee8f' AND live_version_id IS NULL;
INSERT INTO public.module_paths (module_id, path_id)
SELECT 'e40e9535-e0eb-51ab-881a-e60ffdc7ee8f', id FROM public.paths WHERE slug = 'poznac-kogos'
ON CONFLICT DO NOTHING;

-- ---------- Sygnały zainteresowania (exercise, 2 widoki) ----------
INSERT INTO public.modules (id, title, description, kind)
VALUES ('6b1227ea-966b-5845-9f40-4cc6eda0c365', 'Sygnały zainteresowania', 'Rozpoznaj, kiedy ktoś jest Tobą zainteresowany – a kiedy tylko uprzejmy.', 'exercise')
ON CONFLICT (id) DO NOTHING;
INSERT INTO public.module_versions (id, module_id, version_number, name, flow_data, published_at)
VALUES ('34f8158d-f876-5fea-9b70-b6a782698083', '6b1227ea-966b-5845-9f40-4cc6eda0c365', 1, 'v1 – dane testowe', $json${
  "schema_version": 2,
  "views": [
    {
      "id": "822ae4a2-f497-5dc0-81e7-453f3121a44c",
      "block_type": "exercise-quiz",
      "config": {
        "instruction": "Zaznacz prawidłowe odpowiedzi.",
        "question": "Które zachowania zwykle świadczą o zainteresowaniu? Zaznacz dwie odpowiedzi.",
        "image": null,
        "options": [
          {
            "id": "44e42489-1d78-52db-8683-fd372087fed8",
            "text": "Osoba podtrzymuje rozmowę i zadaje pytania.",
            "is_correct": true,
            "explanation": "Zadawanie pytań to jeden z najpewniejszych sygnałów zainteresowania."
          },
          {
            "id": "cb4ef481-7c45-5fb8-b254-8d500e5e7c95",
            "text": "Osoba co chwilę sprawdza telefon.",
            "is_correct": false,
            "explanation": "Częste zerkanie w telefon raczej świadczy o rozproszeniu lub znudzeniu."
          },
          {
            "id": "38a1794c-76cb-5120-af59-08bca7326a1e",
            "text": "Osoba pamięta szczegóły z poprzedniej rozmowy.",
            "is_correct": true,
            "explanation": "Pamiętanie szczegółów pokazuje, że naprawdę słuchała."
          },
          {
            "id": "b030802a-8ff5-59fd-88a3-7bcca3a5585a",
            "text": "Osoba odpowiada jednym słowem.",
            "is_correct": false,
            "explanation": "Krótkie odpowiedzi to często sygnał, że rozmowa jej nie wciąga."
          }
        ],
        "remember": {
          "variant": "remember",
          "text": "Jeden sygnał to za mało. Patrz na **kilka zachowań naraz** i na to, czy się powtarzają."
        }
      }
    },
    {
      "id": "06e4df7b-aee4-51c2-971a-43bcc0daccf5",
      "block_type": "exercise-poll",
      "config": {
        "question": "Jak najczęściej sprawdzasz, czy ktoś jest Tobą zainteresowany?",
        "options": [
          {
            "id": "a837a109-1e03-5320-9e23-a2eab77c66c6",
            "text": "Obserwuję mowę ciała"
          },
          {
            "id": "364db1e9-d8de-5726-91e0-6b587ae44ffd",
            "text": "Patrzę, czy sam(a) pisze pierwszy(-a)"
          },
          {
            "id": "5193a43e-34a0-5dfe-b063-f201a5e6597f",
            "text": "Po prostu pytam"
          },
          {
            "id": "a2e8c35c-2fcf-5cf5-ae67-e20c4aef94cd",
            "text": "Zgaduję i często się mylę"
          }
        ]
      }
    }
  ]
}$json$::jsonb, now())
ON CONFLICT (id) DO NOTHING;
UPDATE public.module_drafts SET flow_data = (SELECT flow_data FROM public.module_versions WHERE id = '34f8158d-f876-5fea-9b70-b6a782698083')
 WHERE module_id = '6b1227ea-966b-5845-9f40-4cc6eda0c365' AND jsonb_array_length(flow_data->'views') = 0;
UPDATE public.modules SET live_version_id = '34f8158d-f876-5fea-9b70-b6a782698083' WHERE id = '6b1227ea-966b-5845-9f40-4cc6eda0c365' AND live_version_id IS NULL;
INSERT INTO public.module_paths (module_id, path_id)
SELECT '6b1227ea-966b-5845-9f40-4cc6eda0c365', id FROM public.paths WHERE slug = 'poznac-kogos'
ON CONFLICT DO NOTHING;

-- ---------- Odwaga, by zagadać (lesson, 2 widoki) ----------
INSERT INTO public.modules (id, title, description, kind)
VALUES ('d92658be-e177-5f8f-a2b4-331e9e3ba315', 'Odwaga, by zagadać', 'Jak zacząć rozmowę z kimś nowym bez gotowych tekstów na podryw.', 'lesson')
ON CONFLICT (id) DO NOTHING;
INSERT INTO public.module_versions (id, module_id, version_number, name, flow_data, published_at)
VALUES ('c0721b8b-ee41-58f1-a8f6-cabcea79bc3a', 'd92658be-e177-5f8f-a2b4-331e9e3ba315', 1, 'v1 – dane testowe', $json${
  "schema_version": 2,
  "views": [
    {
      "id": "7cb1bab9-5d7b-5710-b5a9-e6b45c353183",
      "block_type": "knowledge-view",
      "config": {
        "elements": [
          {
            "id": "faf6f53c-b595-51f0-9571-da9dc780c92d",
            "type": "heading",
            "level": 1,
            "text": "Najtrudniejsze jest {zielony}pierwsze zdanie{/}"
          },
          {
            "id": "45a65fdf-4436-57d2-b685-827dd04a34e1",
            "type": "paragraph",
            "text": "Nie potrzebujesz błyskotliwego tekstu. Najlepiej działają zdania **związane z sytuacją**, w której oboje jesteście – miejscem, wydarzeniem, wspólnym znajomym."
          },
          {
            "id": "2ae689a4-a298-5ce0-b1f1-fb239aafd639",
            "type": "section-title",
            "icon": "chat-good",
            "text": "Przykłady na start"
          },
          {
            "id": "66504406-5dbc-5abf-937a-090392821ceb",
            "type": "list",
            "marker": "check",
            "items": [
              "„Pierwszy raz tu jesteś? Polecasz coś z karty?”",
              "„Też przyszedłeś na ten koncert dla supportu?”",
              "„Widzę, że czytasz… – warto?”"
            ]
          }
        ]
      }
    },
    {
      "id": "6dce58c5-dc65-58b6-bf39-fc47affe76d5",
      "block_type": "exercise-quiz",
      "config": {
        "instruction": "Zaznacz prawidłową odpowiedź.",
        "question": "Które otwarcie rozmowy ma największą szansę zadziałać?",
        "image": null,
        "options": [
          {
            "id": "b0484fcf-81e8-50bb-ac22-34b0960fc11c",
            "text": "Gotowy tekst z internetu, który zawsze działa.",
            "is_correct": false,
            "explanation": "Wyuczone teksty brzmią sztucznie, a druga osoba szybko to wyczuwa."
          },
          {
            "id": "4274d284-11ed-5784-9b8b-d64a6311e841",
            "text": "Pytanie o coś, co dzieje się teraz wokół was.",
            "is_correct": true,
            "explanation": "Nawiązanie do sytuacji jest naturalne i łatwo na nie odpowiedzieć."
          },
          {
            "id": "9b32f9bd-ee73-566d-acf4-082897e6860d",
            "text": "Komplement dotyczący wyglądu na powitanie.",
            "is_correct": false,
            "explanation": "Komplement na start może onieśmielić albo zostać odebrany jako nachalny."
          }
        ],
        "remember": {
          "variant": "remember",
          "text": "Najlepsze pierwsze zdanie to takie, na które **łatwo odpowiedzieć**."
        }
      }
    }
  ]
}$json$::jsonb, now())
ON CONFLICT (id) DO NOTHING;
UPDATE public.module_drafts SET flow_data = (SELECT flow_data FROM public.module_versions WHERE id = 'c0721b8b-ee41-58f1-a8f6-cabcea79bc3a')
 WHERE module_id = 'd92658be-e177-5f8f-a2b4-331e9e3ba315' AND jsonb_array_length(flow_data->'views') = 0;
UPDATE public.modules SET live_version_id = 'c0721b8b-ee41-58f1-a8f6-cabcea79bc3a' WHERE id = 'd92658be-e177-5f8f-a2b4-331e9e3ba315' AND live_version_id IS NULL;

-- ---------- Jak zaplanować pierwszą randkę (lesson, 2 widoki) ----------
INSERT INTO public.modules (id, title, description, kind)
VALUES ('4921d0d4-6eb0-5c8e-bade-f44a935c1b69', 'Jak zaplanować pierwszą randkę', 'Miejsce, czas i nastawienie – proste zasady udanego pierwszego spotkania.', 'lesson')
ON CONFLICT (id) DO NOTHING;
INSERT INTO public.module_versions (id, module_id, version_number, name, flow_data, published_at)
VALUES ('bb78263c-393a-5048-bb2d-e9279d43e648', '4921d0d4-6eb0-5c8e-bade-f44a935c1b69', 1, 'v1 – dane testowe', $json${
  "schema_version": 2,
  "views": [
    {
      "id": "16557e83-f940-593c-b084-785cbcf70fc5",
      "block_type": "knowledge-view",
      "config": {
        "elements": [
          {
            "id": "5b85bb32-0572-5136-b289-9cdce3af1eee",
            "type": "heading",
            "level": 1,
            "text": "Prosta randka to {turkusowy}dobra randka{/}"
          },
          {
            "id": "55526a34-06d7-53bc-9597-b37f1b58454c",
            "type": "paragraph",
            "text": "Pierwsze spotkanie nie musi być wyjątkowe. Ma dać wam szansę **porozmawiać** i sprawdzić, jak się ze sobą czujecie."
          },
          {
            "id": "d304c650-0e3e-5484-b5d5-b9c7da1d2260",
            "type": "list",
            "marker": "check",
            "items": [
              "Wybierz miejsce, w którym słychać rozmówcę",
              "Umów się na krótko – godzina wystarczy",
              "Zaplanuj coś, co łatwo przedłużyć, jeśli będzie miło"
            ]
          }
        ]
      }
    },
    {
      "id": "26248da7-2557-564e-9c92-41f647a3704f",
      "block_type": "knowledge-behavioral-contrast",
      "config": {
        "kicker": "Planując spotkanie:",
        "headline": "Pierwsza randka ma być okazją do rozmowy, a nie występem.",
        "avoid": {
          "title": "Zamiast",
          "lead": "Planować wielkie wydarzenie, czyli:",
          "points": [
            "Kino, w którym nie da się rozmawiać",
            "Kolację na trzy godziny bez możliwości wyjścia",
            "Miejsce, w którym czujesz się nieswojo"
          ]
        },
        "focus": {
          "title": "Skup się na",
          "lead": "Swobodzie, czyli:",
          "points": [
            "Kawie, spacerze albo wystawie",
            "Miejscu blisko komunikacji",
            "Planie B na deszcz"
          ]
        },
        "remember": {
          "variant": "golden",
          "text": "Krótkie spotkanie, które zostawia niedosyt, jest lepsze niż długie, które męczy."
        }
      }
    }
  ]
}$json$::jsonb, now())
ON CONFLICT (id) DO NOTHING;
UPDATE public.module_drafts SET flow_data = (SELECT flow_data FROM public.module_versions WHERE id = 'bb78263c-393a-5048-bb2d-e9279d43e648')
 WHERE module_id = '4921d0d4-6eb0-5c8e-bade-f44a935c1b69' AND jsonb_array_length(flow_data->'views') = 0;
UPDATE public.modules SET live_version_id = 'bb78263c-393a-5048-bb2d-e9279d43e648' WHERE id = '4921d0d4-6eb0-5c8e-bade-f44a935c1b69' AND live_version_id IS NULL;
INSERT INTO public.module_paths (module_id, path_id)
SELECT '4921d0d4-6eb0-5c8e-bade-f44a935c1b69', id FROM public.paths WHERE slug = 'poznac-kogos'
ON CONFLICT DO NOTHING;

-- ---------- Rozmowa, która płynie (knowledge, 2 widoki) ----------
INSERT INTO public.modules (id, title, description, kind)
VALUES ('c72c081e-0099-5b35-a8c2-d84526e9beb4', 'Rozmowa, która płynie', 'Dlaczego jedne rozmowy płyną same, a inne utykają po trzech pytaniach.', 'knowledge')
ON CONFLICT (id) DO NOTHING;
INSERT INTO public.module_versions (id, module_id, version_number, name, flow_data, published_at)
VALUES ('e4f9b6df-39db-552f-b1af-ba39ec3b007f', 'c72c081e-0099-5b35-a8c2-d84526e9beb4', 1, 'v1 – dane testowe', $json${
  "schema_version": 2,
  "views": [
    {
      "id": "ed85eb92-4d83-5bc9-9fbc-3d05ff91b368",
      "block_type": "knowledge-view",
      "config": {
        "elements": [
          {
            "id": "d67664b8-97ae-5398-8b00-dc9973ca5cdd",
            "type": "heading",
            "level": 1,
            "text": "Pytania {fioletowy}otwarte{/} i zamknięte"
          },
          {
            "id": "2930ffc0-8dec-5eb3-8f95-16321d2b12e8",
            "type": "paragraph",
            "text": "Na pytanie zamknięte da się odpowiedzieć „tak” albo „nie”. Pytanie otwarte zaprasza do opowiadania – i daje Ci materiał na kolejne pytania."
          },
          {
            "id": "630bc43d-c540-5eb3-ad7f-848875d3989e",
            "type": "section-title",
            "icon": "wrong",
            "text": "Zamknięte"
          },
          {
            "id": "a724d2af-852f-5751-8b8a-486ae972bfa6",
            "type": "list",
            "marker": "cross",
            "items": [
              "„Lubisz swoją pracę?”",
              "„Byłaś kiedyś w Hiszpanii?”"
            ]
          },
          {
            "id": "35755c4f-61d9-5145-8200-dd20d07768e0",
            "type": "section-title",
            "icon": "good",
            "text": "Otwarte"
          },
          {
            "id": "7f23de0d-d959-553e-a586-6164ae8c19f3",
            "type": "list",
            "marker": "check",
            "items": [
              "„Co najbardziej lubisz w swojej pracy?”",
              "„Jaka podróż najbardziej Cię zaskoczyła?”"
            ]
          }
        ]
      }
    },
    {
      "id": "af3979bf-e0b9-58f5-ad7f-fbf9d3c6b729",
      "block_type": "knowledge-view",
      "config": {
        "elements": [
          {
            "id": "18b161d8-456a-503d-8c9c-a92cd9bee7a6",
            "type": "heading",
            "level": 2,
            "text": "Słuchaj, żeby zrozumieć"
          },
          {
            "id": "544d8119-d206-5fd6-9714-988dbfa0d007",
            "type": "paragraph",
            "text": "Najlepsi rozmówcy nie mają gotowych tematów. **Wyłapują szczegóły** z odpowiedzi i pytają o nie dalej."
          },
          {
            "id": "0e587aa9-7c4e-5deb-a6f9-e54ae35ca0dd",
            "type": "callout",
            "variant": "remember",
            "text": "Zasada 70/30: pozwól drugiej osobie mówić przez większość czasu, a sam(a) dopytuj."
          }
        ]
      }
    }
  ]
}$json$::jsonb, now())
ON CONFLICT (id) DO NOTHING;
UPDATE public.module_drafts SET flow_data = (SELECT flow_data FROM public.module_versions WHERE id = 'e4f9b6df-39db-552f-b1af-ba39ec3b007f')
 WHERE module_id = 'c72c081e-0099-5b35-a8c2-d84526e9beb4' AND jsonb_array_length(flow_data->'views') = 0;
UPDATE public.modules SET live_version_id = 'e4f9b6df-39db-552f-b1af-ba39ec3b007f' WHERE id = 'c72c081e-0099-5b35-a8c2-d84526e9beb4' AND live_version_id IS NULL;

-- ---------- Pytania otwarte w praktyce (exercise, 2 widoki) ----------
INSERT INTO public.modules (id, title, description, kind)
VALUES ('3f18926b-f56b-5e33-aa28-5728482d81a8', 'Pytania otwarte w praktyce', 'Przećwicz zamienianie pytań zamkniętych na otwarte.', 'exercise')
ON CONFLICT (id) DO NOTHING;
INSERT INTO public.module_versions (id, module_id, version_number, name, flow_data, published_at)
VALUES ('b9555dfb-fcee-5f4a-b864-2dbf5f857314', '3f18926b-f56b-5e33-aa28-5728482d81a8', 1, 'v1 – dane testowe', $json${
  "schema_version": 2,
  "views": [
    {
      "id": "401bc01f-5cac-5638-8bec-f1a600c71a60",
      "block_type": "exercise-quiz",
      "config": {
        "instruction": "Zaznacz prawidłową odpowiedź.",
        "question": "Które pytanie jest otwarte?",
        "image": null,
        "options": [
          {
            "id": "ffd27bb0-3cdf-5156-bee0-e1902d23a6fc",
            "text": "Masz rodzeństwo?",
            "is_correct": false,
            "explanation": "Na to pytanie wystarczy odpowiedź „tak” lub „nie”."
          },
          {
            "id": "5c863cb0-4356-5b1a-a5dc-a9ecd7303b08",
            "text": "Jak wyglądał Twój idealny weekend w dzieciństwie?",
            "is_correct": true,
            "explanation": "To pytanie zaprasza do opowieści i wspomnień."
          },
          {
            "id": "b038579c-c96e-5d66-8fd9-1cf328f8b415",
            "text": "Lubisz góry?",
            "is_correct": false,
            "explanation": "Odpowiedź może się skończyć na jednym słowie."
          }
        ],
        "remember": {
          "variant": "remember",
          "text": "Pytania zaczynające się od **„jak”, „co”, „dlaczego”** zwykle otwierają rozmowę."
        }
      }
    },
    {
      "id": "190ef7b7-9e42-50de-be96-021e7c880ff2",
      "block_type": "exercise-quiz",
      "config": {
        "instruction": "Zaznacz prawidłową odpowiedź.",
        "question": "Rozmówca mówi: „W weekend byłem na spływie kajakowym”. Co najlepiej podtrzyma rozmowę?",
        "image": null,
        "options": [
          {
            "id": "ae92f373-4e57-562c-9ed3-ea0066c96464",
            "text": "„Fajnie.”",
            "is_correct": false,
            "explanation": "Krótka reakcja nie daje rozmówcy niczego, czego mógłby się chwycić."
          },
          {
            "id": "fb56c166-f632-5465-826c-64d9553a6997",
            "text": "„Ja wolę rower.”",
            "is_correct": false,
            "explanation": "Przeniesienie uwagi na siebie zamyka temat rozmówcy."
          },
          {
            "id": "9058bd3b-6690-5657-97a0-433cfbb60b87",
            "text": "„Co było najlepsze na tym spływie?”",
            "is_correct": true,
            "explanation": "Dopytujesz o szczegóły – rozmówca czuje, że jego historia Cię interesuje."
          }
        ],
        "remember": null
      }
    }
  ]
}$json$::jsonb, now())
ON CONFLICT (id) DO NOTHING;
UPDATE public.module_drafts SET flow_data = (SELECT flow_data FROM public.module_versions WHERE id = 'b9555dfb-fcee-5f4a-b864-2dbf5f857314')
 WHERE module_id = '3f18926b-f56b-5e33-aa28-5728482d81a8' AND jsonb_array_length(flow_data->'views') = 0;
UPDATE public.modules SET live_version_id = 'b9555dfb-fcee-5f4a-b864-2dbf5f857314' WHERE id = '3f18926b-f56b-5e33-aa28-5728482d81a8' AND live_version_id IS NULL;
INSERT INTO public.module_paths (module_id, path_id)
SELECT '3f18926b-f56b-5e33-aa28-5728482d81a8', id FROM public.paths WHERE slug = 'poznac-kogos'
ON CONFLICT DO NOTHING;

-- ---------- Granice od pierwszego dnia (knowledge, 2 widoki) ----------
INSERT INTO public.modules (id, title, description, kind)
VALUES ('0fc51ed8-4805-5123-9249-040e63dc983d', 'Granice od pierwszego dnia', 'Mówienie o swoich granicach to nie brak romantyzmu, tylko szacunek do siebie.', 'knowledge')
ON CONFLICT (id) DO NOTHING;
INSERT INTO public.module_versions (id, module_id, version_number, name, flow_data, published_at)
VALUES ('ca791093-a4cf-5d43-afea-b6dbdea099fa', '0fc51ed8-4805-5123-9249-040e63dc983d', 1, 'v1 – dane testowe', $json${
  "schema_version": 2,
  "views": [
    {
      "id": "94ad7b1a-bd20-5c39-b0cf-d9d97fb8acb5",
      "block_type": "knowledge-view",
      "config": {
        "elements": [
          {
            "id": "cad4b572-d692-59e4-8d9d-29314800e4d7",
            "type": "heading",
            "level": 1,
            "text": "Granice budują {zielony}zaufanie{/}"
          },
          {
            "id": "3e3cdc89-9ab0-5981-8c96-4413bcc333dd",
            "type": "paragraph",
            "text": "Granica to informacja, co jest dla Ciebie w porządku, a co nie. Gdy mówisz o niej spokojnie i wcześnie, druga osoba **wie, jak Cię szanować**."
          },
          {
            "id": "0a325d6b-afa1-549a-8030-7ed5c2870530",
            "type": "list",
            "marker": "dot",
            "items": [
              "„Wolę się nie spieszyć z poznawaniem rodziny.”",
              "„Nie odpisuję w pracy – odezwę się wieczorem.”",
              "„Nie piję alkoholu, ale chętnie pójdę na kawę.”"
            ]
          },
          {
            "id": "7387a069-a621-5d05-be01-806ae58f7433",
            "type": "callout",
            "variant": "golden",
            "text": "Reakcja na Twoją granicę dużo mówi o drugiej osobie. Szacunek na początku zwykle oznacza szacunek później."
          }
        ]
      }
    },
    {
      "id": "4eeb330a-746a-59b9-bd7b-e8da78406202",
      "block_type": "knowledge-behavioral-contrast",
      "config": {
        "kicker": "Gdy coś Ci nie pasuje:",
        "headline": "Granica wypowiedziana spokojnie jest prośbą, a nie oskarżeniem.",
        "avoid": {
          "title": "Zamiast",
          "lead": "Milczeć albo wybuchać, czyli:",
          "points": [
            "Zgadzać się na wszystko, żeby nie robić problemu",
            "Czekać, aż ktoś się domyśli",
            "Wyrzucić wszystko naraz w złości"
          ]
        },
        "focus": {
          "title": "Skup się na",
          "lead": "Jasnym komunikacie, czyli:",
          "points": [
            "Mówieniu o swoim odczuciu",
            "Konkretnej prośbie",
            "Spokojnym tonie i dobrym momencie"
          ]
        },
        "remember": null
      }
    }
  ]
}$json$::jsonb, now())
ON CONFLICT (id) DO NOTHING;
UPDATE public.module_drafts SET flow_data = (SELECT flow_data FROM public.module_versions WHERE id = 'ca791093-a4cf-5d43-afea-b6dbdea099fa')
 WHERE module_id = '0fc51ed8-4805-5123-9249-040e63dc983d' AND jsonb_array_length(flow_data->'views') = 0;
UPDATE public.modules SET live_version_id = 'ca791093-a4cf-5d43-afea-b6dbdea099fa' WHERE id = '0fc51ed8-4805-5123-9249-040e63dc983d' AND live_version_id IS NULL;

-- ---------- Czerwone flagi na randce (exercise, 2 widoki) ----------
INSERT INTO public.modules (id, title, description, kind)
VALUES ('52313b09-b8d3-5dc0-bbe0-e7a62b966ca8', 'Czerwone flagi na randce', 'Ćwiczenie: odróżnij sygnały ostrzegawcze od zwykłej tremy.', 'exercise')
ON CONFLICT (id) DO NOTHING;
INSERT INTO public.module_versions (id, module_id, version_number, name, flow_data, published_at)
VALUES ('8f57da45-7c3a-521f-b2a1-e8af320c2f77', '52313b09-b8d3-5dc0-bbe0-e7a62b966ca8', 1, 'v1 – dane testowe', $json${
  "schema_version": 2,
  "views": [
    {
      "id": "177954c1-75ce-57ba-9395-e69afe50e8fe",
      "block_type": "exercise-quiz",
      "config": {
        "instruction": "Zaznacz prawidłowe odpowiedzi.",
        "question": "Które zachowania na randce to sygnały ostrzegawcze? Zaznacz dwie odpowiedzi.",
        "image": null,
        "options": [
          {
            "id": "150a0a7f-15da-5205-9da6-99aad398d012",
            "text": "Ignoruje Twoje „nie” i naciska.",
            "is_correct": true,
            "explanation": "Lekceważenie granic na samym początku to jeden z najpoważniejszych sygnałów."
          },
          {
            "id": "8b5fd834-a805-5396-8ca9-64cb4bf48249",
            "text": "Jest zdenerwowany i trochę się jąka.",
            "is_correct": false,
            "explanation": "Trema to normalna reakcja na ważne spotkanie."
          },
          {
            "id": "b3c9002d-e09a-5a02-884a-015e1003f2e9",
            "text": "Źle mówi o wszystkich byłych partnerach.",
            "is_correct": true,
            "explanation": "Gdy winni są zawsze inni, warto zachować ostrożność."
          },
          {
            "id": "7e423b77-9d4e-5858-9180-4cc883e215bd",
            "text": "Spóźnił się 5 minut i przeprosił.",
            "is_correct": false,
            "explanation": "Drobne spóźnienie z przeprosinami to nie powód do niepokoju."
          }
        ],
        "remember": {
          "variant": "remember",
          "text": "Trema mija. **Brak szacunku** zwykle nie."
        }
      }
    },
    {
      "id": "23e8aeee-a1f0-50df-b04a-1a2795f53668",
      "block_type": "exercise-poll",
      "config": {
        "question": "Co zrobisz, gdy zauważysz czerwoną flagę na pierwszej randce?",
        "options": [
          {
            "id": "3741ceea-f302-5790-93a6-fa622ef8091d",
            "text": "Kończę spotkanie"
          },
          {
            "id": "2651228d-5c94-5a41-9299-82135b81ec19",
            "text": "Obserwuję dalej"
          },
          {
            "id": "83bd7898-f379-5d4e-89b0-b9c310514938",
            "text": "Mówię o tym wprost"
          },
          {
            "id": "901a9d03-e225-5041-a196-6ee7b012ce3a",
            "text": "Nie wiem"
          }
        ]
      }
    }
  ]
}$json$::jsonb, now())
ON CONFLICT (id) DO NOTHING;
UPDATE public.module_drafts SET flow_data = (SELECT flow_data FROM public.module_versions WHERE id = '8f57da45-7c3a-521f-b2a1-e8af320c2f77')
 WHERE module_id = '52313b09-b8d3-5dc0-bbe0-e7a62b966ca8' AND jsonb_array_length(flow_data->'views') = 0;
UPDATE public.modules SET live_version_id = '8f57da45-7c3a-521f-b2a1-e8af320c2f77' WHERE id = '52313b09-b8d3-5dc0-bbe0-e7a62b966ca8' AND live_version_id IS NULL;
INSERT INTO public.module_paths (module_id, path_id)
SELECT '52313b09-b8d3-5dc0-bbe0-e7a62b966ca8', id FROM public.paths WHERE slug = 'poznac-kogos'
ON CONFLICT DO NOTHING;

-- ---------- Po randce: napisać czy czekać? (exercise, 2 widoki) ----------
INSERT INTO public.modules (id, title, description, kind)
VALUES ('c9a1c9dd-0243-5e00-9ba7-38bafea0294b', 'Po randce: napisać czy czekać?', 'Krótki trening decyzji po pierwszym spotkaniu.', 'exercise')
ON CONFLICT (id) DO NOTHING;
INSERT INTO public.module_versions (id, module_id, version_number, name, flow_data, published_at)
VALUES ('9214786d-14f3-5f0d-8b44-f96d3c994163', 'c9a1c9dd-0243-5e00-9ba7-38bafea0294b', 1, 'v1 – dane testowe', $json${
  "schema_version": 2,
  "views": [
    {
      "id": "27f17f84-4f38-5f20-aa48-406e35b3ca85",
      "block_type": "exercise-poll",
      "config": {
        "question": "Kiedy Twoim zdaniem warto napisać po udanej randce?",
        "options": [
          {
            "id": "1f699807-a998-5374-86a9-ec2a1e2b3ac5",
            "text": "Tego samego wieczoru"
          },
          {
            "id": "97c46af0-dd22-5b1b-952d-45c5d9b3ed6e",
            "text": "Następnego dnia"
          },
          {
            "id": "96e170a3-62d5-5b74-84fe-d5649f34bfb8",
            "text": "Po kilku dniach"
          },
          {
            "id": "2a6ff797-e571-5724-a458-1a48e7bfdc42",
            "text": "Czekam, aż napisze druga osoba"
          }
        ]
      }
    },
    {
      "id": "572b6f86-8640-5fa0-a9e6-9eb19b2cdd03",
      "block_type": "exercise-quiz",
      "config": {
        "instruction": "Zaznacz prawidłową odpowiedź.",
        "question": "Randka była udana. Co najlepiej napisać?",
        "image": null,
        "options": [
          {
            "id": "725d1a8b-d5b0-5023-86eb-0d713bb1fa19",
            "text": "„Hej.”",
            "is_correct": false,
            "explanation": "Sama zaczepka niczego nie mówi o Twoim nastawieniu."
          },
          {
            "id": "5cf174ff-2efc-5246-af14-95ed499c7589",
            "text": "„Dzięki za dziś, świetnie się bawiłem/am. Może powtórzymy w sobotę?”",
            "is_correct": true,
            "explanation": "Jasno mówisz, co czujesz, i proponujesz konkret."
          },
          {
            "id": "a1d73314-b622-5ea5-a0fe-f174d3b49a2f",
            "text": "Nic – nie chcę wyjść na zbyt zainteresowanego.",
            "is_correct": false,
            "explanation": "Udawanie obojętności często kończy znajomość, która mogła się rozwinąć."
          }
        ],
        "remember": {
          "variant": "remember",
          "text": "Szczerość i konkret działają lepiej niż gry w czekanie."
        }
      }
    }
  ]
}$json$::jsonb, now())
ON CONFLICT (id) DO NOTHING;
UPDATE public.module_drafts SET flow_data = (SELECT flow_data FROM public.module_versions WHERE id = '9214786d-14f3-5f0d-8b44-f96d3c994163')
 WHERE module_id = 'c9a1c9dd-0243-5e00-9ba7-38bafea0294b' AND jsonb_array_length(flow_data->'views') = 0;
UPDATE public.modules SET live_version_id = '9214786d-14f3-5f0d-8b44-f96d3c994163' WHERE id = 'c9a1c9dd-0243-5e00-9ba7-38bafea0294b' AND live_version_id IS NULL;

-- ---------- Czy to coś więcej? (lesson, 3 widoki) ----------
INSERT INTO public.modules (id, title, description, kind)
VALUES ('cde749fe-52e8-5315-9786-a2a1c636c650', 'Czy to coś więcej?', 'Jak rozpoznać, że znajomość zmienia się w coś poważniejszego – i jak o tym porozmawiać.', 'lesson')
ON CONFLICT (id) DO NOTHING;
INSERT INTO public.module_versions (id, module_id, version_number, name, flow_data, published_at)
VALUES ('4ef7bd99-d4a8-50a2-bd1d-018f724f2c6b', 'cde749fe-52e8-5315-9786-a2a1c636c650', 1, 'v1 – dane testowe', $json${
  "schema_version": 2,
  "views": [
    {
      "id": "d381a6a8-c2d4-5417-b57f-e20459906605",
      "block_type": "knowledge-view",
      "config": {
        "elements": [
          {
            "id": "94062036-8837-51e8-908d-16fe5db05622",
            "type": "heading",
            "level": 1,
            "text": "Od randek do {turkusowy}relacji{/}"
          },
          {
            "id": "e0a9f2ea-5c9d-5a8a-9cb4-3c9e92c93434",
            "type": "paragraph",
            "text": "Nie ma jednego momentu, w którym znajomość staje się związkiem. Pomagają za to sygnały: **planujecie razem**, chcecie poznać swoich bliskich, czujecie się przy sobie swobodnie."
          },
          {
            "id": "2cab6a26-f0ea-5c40-bbf0-80e4f01da77c",
            "type": "list",
            "marker": "check",
            "items": [
              "Spotkania przestają być „wydarzeniem”",
              "Rozmawiacie też o trudniejszych sprawach",
              "Oboje inicjujecie kontakt"
            ]
          }
        ]
      }
    },
    {
      "id": "3c486b1a-e973-5a74-a8df-54423d3e18ed",
      "block_type": "exercise-quiz",
      "config": {
        "instruction": "Zaznacz prawidłową odpowiedź.",
        "question": "Jak najlepiej zacząć rozmowę o tym, „kim dla siebie jesteście”?",
        "image": null,
        "options": [
          {
            "id": "037143a3-3e94-558f-80f2-bbb5f137275f",
            "text": "Zapytać wprost i spokojnie, co druga osoba czuje i czego chce.",
            "is_correct": true,
            "explanation": "Bezpośrednie, spokojne pytanie daje przestrzeń na szczerą odpowiedź."
          },
          {
            "id": "98dc05e4-40eb-591c-a9dc-14978eae82ee",
            "text": "Czekać, aż temat sam się pojawi.",
            "is_correct": false,
            "explanation": "Czekanie latami rodzi niepewność i domysły."
          },
          {
            "id": "2ec36809-a201-5120-856c-bcfc04bced0b",
            "text": "Postawić ultimatum.",
            "is_correct": false,
            "explanation": "Ultimatum wywołuje presję, a nie szczerość."
          }
        ],
        "remember": {
          "variant": "remember",
          "text": "Rozmowa o oczekiwaniach to nie presja – to **dbanie o siebie i o drugą osobę**."
        }
      }
    },
    {
      "id": "560a556e-9a73-596b-9844-d9f6989d65c1",
      "block_type": "knowledge-behavioral-contrast",
      "config": {
        "kicker": "Gdy chcesz czegoś więcej:",
        "headline": "Mów o swoich uczuciach, zanim zaczniesz się domyślać uczuć drugiej osoby.",
        "avoid": {
          "title": "Zamiast",
          "lead": "Zgadywać, czyli:",
          "points": [
            "Analizować każdą wiadomość",
            "Pytać znajomych, co to znaczy"
          ]
        },
        "focus": {
          "title": "Skup się na",
          "lead": "Rozmowie, czyli:",
          "points": [
            "Powiedzeniu, czego Ty chcesz",
            "Zapytaniu o perspektywę drugiej osoby"
          ]
        },
        "remember": {
          "variant": "remember",
          "text": "Dwie osoby mogą chcieć różnych rzeczy – i lepiej dowiedzieć się o tym wcześnie."
        }
      }
    }
  ]
}$json$::jsonb, now())
ON CONFLICT (id) DO NOTHING;
UPDATE public.module_drafts SET flow_data = (SELECT flow_data FROM public.module_versions WHERE id = '4ef7bd99-d4a8-50a2-bd1d-018f724f2c6b')
 WHERE module_id = 'cde749fe-52e8-5315-9786-a2a1c636c650' AND jsonb_array_length(flow_data->'views') = 0;
UPDATE public.modules SET live_version_id = '4ef7bd99-d4a8-50a2-bd1d-018f724f2c6b' WHERE id = 'cde749fe-52e8-5315-9786-a2a1c636c650' AND live_version_id IS NULL;

-- ---------- Układ ścieżki „Poznać kogoś” (opublikowany + szkic) ----------
UPDATE public.paths
   SET layout = $json${
  "schema_version": 1,
  "chapters": [
    {
      "id": "95545aaa-c99f-5e08-a68d-0356f4b5d4e7",
      "title": "Zanim kogoś poznasz",
      "rows": 4,
      "nodes": [
        {
          "id": "2b4bf8ef-1ae5-5563-866c-cd729bd41a1c",
          "module_id": "f26420b9-63b8-5aa6-90e1-c509798ee480",
          "row": 0,
          "col": 1
        },
        {
          "id": "23ea8f4c-f178-5a4a-a1aa-e7908c5d98c4",
          "module_id": "46fc6274-3d94-533e-ae0f-741856c808fe",
          "row": 1,
          "col": 0
        },
        {
          "id": "ee44f62d-f5b0-5af3-b525-a60735679b4e",
          "module_id": "e40e9535-e0eb-51ab-881a-e60ffdc7ee8f",
          "row": 1,
          "col": 2
        },
        {
          "id": "749a7e5c-81c0-5a7d-af4a-821dc910e642",
          "module_id": "6b1227ea-966b-5845-9f40-4cc6eda0c365",
          "row": 2,
          "col": 2
        },
        {
          "id": "174bf879-19a8-56c1-99c7-f0d84f68b3dd",
          "module_id": "d92658be-e177-5f8f-a2b4-331e9e3ba315",
          "row": 3,
          "col": 1
        }
      ],
      "edges": [
        {
          "from": "2b4bf8ef-1ae5-5563-866c-cd729bd41a1c",
          "to": "23ea8f4c-f178-5a4a-a1aa-e7908c5d98c4"
        },
        {
          "from": "2b4bf8ef-1ae5-5563-866c-cd729bd41a1c",
          "to": "ee44f62d-f5b0-5af3-b525-a60735679b4e"
        },
        {
          "from": "ee44f62d-f5b0-5af3-b525-a60735679b4e",
          "to": "749a7e5c-81c0-5a7d-af4a-821dc910e642"
        },
        {
          "from": "23ea8f4c-f178-5a4a-a1aa-e7908c5d98c4",
          "to": "174bf879-19a8-56c1-99c7-f0d84f68b3dd"
        },
        {
          "from": "ee44f62d-f5b0-5af3-b525-a60735679b4e",
          "to": "174bf879-19a8-56c1-99c7-f0d84f68b3dd"
        }
      ]
    },
    {
      "id": "a0163495-79e6-5e83-8331-2eceb96491d0",
      "title": "Pierwsze randki",
      "rows": 5,
      "nodes": [
        {
          "id": "9757f230-89c2-5d22-897c-b0947068b5a8",
          "module_id": "4921d0d4-6eb0-5c8e-bade-f44a935c1b69",
          "row": 0,
          "col": 0
        },
        {
          "id": "c44a8f8b-c88e-51b6-9396-c2916a810c58",
          "module_id": "c72c081e-0099-5b35-a8c2-d84526e9beb4",
          "row": 0,
          "col": 2
        },
        {
          "id": "39781f57-13f9-5ccc-a80f-ac30137d6d4f",
          "module_id": "3f18926b-f56b-5e33-aa28-5728482d81a8",
          "row": 1,
          "col": 1
        },
        {
          "id": "9d781351-8fe2-52db-b000-c4b2c6566232",
          "module_id": "0fc51ed8-4805-5123-9249-040e63dc983d",
          "row": 2,
          "col": 0
        },
        {
          "id": "870c797c-3131-5fdf-b5f2-6b63686d1044",
          "module_id": "52313b09-b8d3-5dc0-bbe0-e7a62b966ca8",
          "row": 2,
          "col": 2
        },
        {
          "id": "9b233086-ff27-5e00-9820-8024ce5597cb",
          "module_id": "c9a1c9dd-0243-5e00-9ba7-38bafea0294b",
          "row": 3,
          "col": 1
        },
        {
          "id": "08fdd18a-2646-5396-a1f0-9a74c4d4fd6f",
          "module_id": "cde749fe-52e8-5315-9786-a2a1c636c650",
          "row": 4,
          "col": 1
        }
      ],
      "edges": [
        {
          "from": "9757f230-89c2-5d22-897c-b0947068b5a8",
          "to": "39781f57-13f9-5ccc-a80f-ac30137d6d4f"
        },
        {
          "from": "c44a8f8b-c88e-51b6-9396-c2916a810c58",
          "to": "39781f57-13f9-5ccc-a80f-ac30137d6d4f"
        },
        {
          "from": "c44a8f8b-c88e-51b6-9396-c2916a810c58",
          "to": "870c797c-3131-5fdf-b5f2-6b63686d1044"
        },
        {
          "from": "39781f57-13f9-5ccc-a80f-ac30137d6d4f",
          "to": "9d781351-8fe2-52db-b000-c4b2c6566232"
        },
        {
          "from": "39781f57-13f9-5ccc-a80f-ac30137d6d4f",
          "to": "9b233086-ff27-5e00-9820-8024ce5597cb"
        },
        {
          "from": "9d781351-8fe2-52db-b000-c4b2c6566232",
          "to": "08fdd18a-2646-5396-a1f0-9a74c4d4fd6f"
        },
        {
          "from": "9b233086-ff27-5e00-9820-8024ce5597cb",
          "to": "08fdd18a-2646-5396-a1f0-9a74c4d4fd6f"
        }
      ]
    }
  ]
}$json$::jsonb, published_at = now(), published_by = NULL
 WHERE slug = 'poznac-kogos';

UPDATE public.path_drafts d
   SET layout = p.layout, revision = d.revision + 1, updated_at = now(), updated_by = NULL
  FROM public.paths p
 WHERE p.slug = 'poznac-kogos' AND d.path_id = p.id;

-- Sanity check: ten sam walidator co przy publikacji z panelu.
SELECT public.validate_path_layout(id, layout) FROM public.paths WHERE slug = 'poznac-kogos';

-- ---------- Użytkownik testowy → „Poznać kogoś” ----------
INSERT INTO public.user_paths (user_id, path_id)
SELECT 'bfae6b12-c8aa-4d64-abda-643d37ed60d7', id FROM public.paths WHERE slug = 'poznac-kogos'
ON CONFLICT (user_id) DO UPDATE SET path_id = EXCLUDED.path_id, assigned_at = now();

COMMIT;

-- ---------- Podgląd ----------
SELECT c.ord AS rozdzial, c.ch->>'title' AS tytul, n->>'row' AS rzad, n->>'col' AS kolumna, m.title AS modul, m.kind AS typ
  FROM public.paths p,
       jsonb_array_elements(p.layout->'chapters') WITH ORDINALITY AS c(ch, ord),
       jsonb_array_elements(c.ch->'nodes') n
  JOIN public.modules m ON m.id::text = n->>'module_id'
 WHERE p.slug = 'poznac-kogos'
 ORDER BY c.ord, (n->>'row')::int, (n->>'col')::int;
