# data/

| Složka | Obsah | Pravidlo |
|---|---|---|
| `zadani/` | podklady výzvy FN Brno, osobní údaje nahrazené fiktivní identitou (S001 Alena Hrubá, S002 Petr Kratochvíl) | neměnit |
| `extrahovano/` | ruční přepis vzorových pacientů S001 (diagnostika + titrace) a S002 (kontrola PAP) do JSON | zdroj pravdy pro S001/S002 |
| `vzory/` | vzorové vstupní soubory pro importy (Nox export, prismaCLOUD, AirView CSV, REDCap CSV, Excel), připraví Claude-1 | syntetické |
| `synthetic/` | generovaná FHIR data (`scripts/generate_synthetic.py`) | lze kdykoli přegenerovat |
| `externi/` | agregáty z dat VoZP (`vozp_agregaty.json`), surová data NE | viz docs/15 |

Žádná skutečná osobní data. CI kontroluje vzory RČ.
