# 01 · Rešerše: vítězové podobných hackathonů a co z toho plyne

> Stav k 27. 11. 2026. Weby hackjakbrno.cz, rakathon.cz a ceehacks.com nebyly z prostředí přípravy přímo dostupné, údaje jsou z veřejných zpráv (zdroje dole). Co chybí (přesná kritéria HJB 2026, výsledky Rakathonu 2026), doplň na místě.

## Hack jak Brno 2025 (28.–30. 11. 2025, LF MU, 17 výzev, 120+ studentů)

| Místo | Tým | Výzva | Co postavili |
|---|---|---|---|
| 1. | **Na jedné vlně** | X-Face (FN Brno) | aplikace s běžnou webkamerou: ~500 bodů obličeje, hodnocení mimiky a synkinéz u obrny lícního nervu, domácí cvičení pod dohledem AI |
| 2. | **MEDIBIT** | Sarcoma FastTrack | webová aplikace pro rychlejší přístup k léčbě sarkomů |
| 3. | **MOOMINS** | Self Diagnostics | MediKiosk: autonomní zdravotnický kiosk |
| InterSystems 1. | **Voltavian** | StructREP | plugin do prohlížeče, který zpřehledňuje NIS |
| InterSystems 3. | **Brnomická věta** | MedAssist | multiagentní AI asistent pro zaměstnance nemocnice |

InterSystems Challenge HJB 2025: 1 500 / 1 000 / 500 EUR, „nejinovativnější řešení využívající GenAI nebo FHIR na InterSystems IRIS“, mentoři 24/7. Kritéria podobných InterSystems výzev v roce 2026: **inovace, reálný dopad, využití technologie InterSystems, technická soudržnost**.

## Hack jak Brno 2024 (1. ročník, 27 týmů, 19 ve finále, 9 výzev, 125 tis. Kč)

| Místo | Tým | Výzva | Co postavili |
|---|---|---|---|
| 1. | **Genomjäger** | PathoScan | detekce genů antibiotické rezistence z celogenomové sekvenace (strojová analýza) |
| 2. | Bronin.AI | HemoConnect | |
| InterSystems | Hospitalovo Plavidlo | PathoScan | |

## Rakathon 2025 (11.–13. 4. 2025, Praha, 29 týmů, výhry 150 tis. Kč)

| Cena | Tým | Projekt |
|---|---|---|
| Hlavní cena poroty (50 tis. Kč) | **Pixel Predators** (FEL ČVUT + VŠCHT) | **RadioProtect**: AI z kompletních CT snímků odhadne riziko toxicity radioterapie před zahájením léčby |
| Cena účastníků | **Commited to Care** (FEL ČVUT) | **RadMan**: optimalizace objednávání na PET a objednávek radiofarmak s krátkým poločasem |
| 3. místo + Novartis Award | tým FIT ČVUT | predikce návratu rakoviny prsu |

## Rakathon 2026 (16.–18. 10. 2026, Praha, Brno, Ostrava, finále 18. 10. NOC Motol)

Výsledky jsme ve veřejných zdrojích nedohledali (doplnit). Užitečné je zadání Asseco „MDTcore“, které řešil tým z repa [Plokar/Rakhaton2026](https://github.com/Plokar/Rakhaton2026), a jeho **zveřejněná váha kritérií**:

| Kritérium | Váha |
|---|---|
| Klinická hodnota a UX | 30 % |
| Spolehlivost AI | 20 % |
| Nastavitelnost | 20 % |
| Propojení dat a standardy | 15 % |
| Podpora procesu a zodpovědná AI | 15 % |
| Bonusy (kvalita, ne počet) | +10 % |

Finále: 5 minut, jeden pacient, celý proces živě.

## Co mají vítězové společného → co děláme my

| Vzorec u vítězů | Jak to využijeme |
|---|---|
| **Řeší přesně bolest zadavatele** a zadavatel to potvrdí (X-Face od FN Brno vyhrálo a FN Brno ho pak prezentovala) | každá funkce mapuje na slide 5 nebo konzultaci ([00_ZADANI.md](00_ZADANI.md) §3), MVDr. Pavlacká vidí demo dřív než porota |
| **Funguje naživo** na reálném vstupu (webkamera, CT) | živé demo na reálných (anonymizovaných) podkladech FN Brno, porotci vyplní ESS na svém telefonu |
| **Jasné číslo dopadu** (2 500 pacientů/rok, úspora času ambulance) | 20 min/pacienta, 1 200 h/rok, 35–100 tis. Kč za přístroj, 29,9 % pacientů bez aktivity ve 2. roce (VoZP) |
| **Integrace do existujícího NIS** (StructREP, InterSystems cena) | konektory NIS-A/NIS-B, FHIR na InterSystems IRIS → šance na InterSystems cenu navíc |
| **Provozní dopad** oceňují i účastníci (RadMan) | worklist varování, nároky, VZP kódy: věci, které sestře a lékaři šetří čas zítra |
| **AI tam, kde dává smysl**, ne všude | deterministická klinika, AI jen na extrakci ze skenu a návrh textu, vždy s potvrzením |

## Zdroje

- [med.muni.cz: AI aplikace pro vzdálenou diagnózu obličejové obrny vyhrála Hack jak Brno](https://www.med.muni.cz/aktuality/ai-aplikace-pro-vzdalenou-diagnozu-oblicejove-obrny-vyhrala-celostatni-zdravotnicky-hackathon-hack-jak-brno)
- [jinag.eu: AI aplikace … ovládla Hack jak Brno 2025](https://jinag.eu/cs/ai-aplikace-pro-vzdalenou-diagnozu-oblicejove-obrny-ovladla-zdravotnicky-hackathon-hack-jak-brno-2025)
- [fnbrno.cz: Aplikaci detekující obličej představilo vítězné uskupení](https://www.fnbrno.cz/aplikaci-detekujici-oblicej-ze-souteze-hackathon-hack-jak-brno-predstavilo-vitezne-uskupeni/t8366)
- [mou.cz: řešení pro MOÚ patřilo mezi nejlepší projekty](https://www.mou.cz/hack-jak-brno-reseni-pro-masarykuv-onkologicky-ustav-patrilo-mezi-nejlepsi-projekty/t2296)
- [developer.intersystems.com: InterSystems Challenge Hack Jak Brno 2025](https://developer.intersystems.com/intersystems-challenge-hack-jack-brno-2025/)
- [med.muni.cz: tisková zpráva HJB 2024](https://med.muni.cz/media/3756446/04112024_tz_hackjakbrno_lf-mu.pdf)
- [aktualne.cvut.cz: Dvě ceny pro týmy z Rakathonu 2025](https://aktualne.cvut.cz/stalo-se/20250423-technologie-z-fel-cvut-meni-lecbu-rakoviny-dve-ceny-pro-studentske-tymy-z)
- [fit.cvut.cz: predikce návratu rakoviny prsu (Rakathon 2025)](https://fit.cvut.cz/en/life-at-fit/fit-live/success-stories/22708-breast-cancer-recurrence-prediction-tool-developed-by-fit-ctu-students-at-rakathon-2025)
- [rakathon.cz](https://www.rakathon.cz/) · [hackjakbrno.cz](https://www.hackjakbrno.cz/)
- [github.com/Plokar/Rakhaton2026](https://github.com/Plokar/Rakhaton2026) (ARCHITEKTURA.md §1.7)
