# AI a digitální technologie ve spánkové medicíně a evidence pro zlepšení PAP terapie (stav k 11/2026)

How to read these notes: evidence tags are **[SILNÁ]** = meta-analysis, Cochrane or RCT; **[STŘEDNÍ]** = large observational or registry data; **[SLABÁ]** = small study, abstract, preprint, vendor data, press release or blog. Method limits: during this session, WebFetch could not reach pubmed.ncbi.nlm.nih.gov, accessdata.fda.gov or sleepreviewmag.com (DNS blocked), and the shared web search budget ran out at the end. Most figures therefore come from search snippets of abstracts, registries and press releases, not from full texts I read. Check the key numbers against the full text before the pitch, especially those marked "(ověřit)". Already known and not repeated here: AASM 2019 PAP guideline (Patil) and the ATS 2013 statement.

## 1. AI scoring of sleep studies (PSG/HSAT): products, regulatory status, agreement with manual scoring

### Takeaway
Several PSG/HSAT autoscoring tools are FDA-cleared: EnsoSleep, Philips Sleepware G3/Somnolyzer, Cerebra, HoneyNaps SOMNUM, SOMNOmedics DOMINO and Nox Noxturnal. The AASM certifies them against manual scoring. The reported agreement (epoch kappa about 0.70–0.80, high ICC/CCC for AHI) is comparable to agreement between two human scorers, but it drops on data from other centres. Every product works as "AI scores, a human reviews and signs". The only time-saving figures are vendor claims (EnsoData about 62 %).

### Cited Findings
- **EnsoSleep (EnsoData, USA)**: FDA clearance in 2017, extended in 2021. AI scores waveforms from in-lab PSG and HSAT [SLABÁ, vendor]. — [EnsoData](https://www.ensodata.com/ensosleep/); [EnsoData press](https://www.ensodata.com/press_article/ensodata-earns-aasm-autoscoring-software-certification-for-ensosleep/)
- EnsoSleep v8.3 was the **first software to earn full PSG certification from the AASM** (May 2024), covering all four parameters: sleep stages, arousals, respiratory events and leg movements. — [AASM](https://aasm.org/aasm-announces-first-autoscoring-certification-awarded-to-ensodata/)
- **EnsoSleep PPG**: FDA 510(k) on 20 Feb 2024. AI scores data from FDA-cleared pulse oximeters (respiratory events, sleep stages). Output is editable by a clinician before it reaches the patient. — [AASM news](https://aasm.org/ensodata-receives-fda-clearance-for-ai-powered-sleep-diagnosis-using-pulse-oximeters/); [Healthcare IT News](https://www.healthcareitnews.com/news/fda-approves-sleep-apnea-tech-ensodata-samsung)
- Time savings: an industry guide credits EnsoData with **average time savings of 62 % on PSG** [SLABÁ, vendor claim, not independent]. — [Sleep Review – Autoscoring Software Comparison Guide](https://sleepreviewmag.com/sleep-diagnostics/connected-care/ai-machine-learning/autoscoring-software-guide/)
- **AASM Autoscoring Certification Program**: covers sleep stages, arousals, respiratory events and leg movements, for both PSG and HSAT software. Certification lasts 3 years. Eligibility requires FDA 510(k) clearance or a documented pending submission. — [AASM program page](https://aasm.org/about/industry-programs/autoscoring-certification/)
- The first pilot certificate went to **Philips Sleepware G3 with Somnolyzer v4.0.2.0**. — [AASM](https://aasm.org/american-academy-of-sleep-medicine-announces-first-recipient-of-autoscoring-software-certification/)
- **SOMNOmedics DOMINO v3.0** received sleep-stage certification in the pilot. — [Sleep Review](https://sleepreviewmag.com/?p=411917)
- **Somnolyzer 24×7**: earlier adult study reported epoch-by-epoch agreement with an expert of 80 % (Cohen's κ 0.72). A 2025 paediatric validation found high agreement on RDI. — [PMC12213436 (2025)](https://www.ncbi.nlm.nih.gov/pmc/articles/PMC12213436/)
- Benchmark of an automatic PSG scoring system in a population with suspected sleep disorders: two experts agreed with each other on 78.29 % of epochs (κ 0.702). Agreement between an expert and the autoscore rose from 79.59 % to 82.2 % after review ("AI + human review" is the model that works) [STŘEDNÍ]. — [PMC9981786 (2023)](https://pmc.ncbi.nlm.nih.gov/articles/PMC9981786/)
- **Generalization**: a deep-learning stager reached κ ≈ 0.80 on its own dataset but **an average κ of 0.54 on external datasets**. Each new centre needs local validation. — [PLOS ONE (2021)](https://journals.plos.org/plosone/article?id=10.1371%2Fjournal.pone.0256111)
- **Cerebra Sleep System** (with the ORP sleep-depth index): FDA 510(k) K213007, decision 6 Jul 2022, product code OLV. A self-applied home Type II PSG (EEG, EOG, chin EMG, SpO2, airflow, effort), also usable as Level 3 HSAT. ORP validation claims come from the company [SLABÁ]. — [AASM](https://aasm.org/cerebra-sleep-system-receives-fda-510k-clearance/); [FDA.report K213007](https://fda.report/PMN/K213007)
- **HoneyNaps SOMNUM (South Korea)**: FDA 510(k) for **SOMNUM V3.0, K253390**, announced 16 Jul 2026. AI detects apneas and hypopneas and classifies them as obstructive, central or mixed. The physician can edit or delete events and generate a report. An earlier version (V1.1.2) was cleared before that. — [PR Newswire](https://www.prnewswire.com/news-releases/honeynaps-receives-us-fda-510k-clearance-for-somnum-v3-0-for-ai-based-sleep-disordered-breathing-analysis-302827031.html); [AASM](https://aasm.org/fda-clears-honeynaps-somnum-v3-0-sleep-analysis-software/)
- SOMNUM V3.0 reportedly had overall percent agreement >97 % across respiratory event categories in the FDA submission [SLABÁ, secondary]. — [SleepWorld (2026)](https://sleepworldmagazine.com/2026/07/20/honey-naps-fda-clearance-ai-analysis/)
- **Nox (Noxturnal, Nox AI), which matters for ClinicFlow because FN Brno uses Nox**: a 2026 single-centre study (Saudi Arabia, n=173, Nox T3 HSAT) found automatic AHI agreed well with manual scoring (CCC 0.919; apnea index CCC 0.993, LoA −3.4 to +3.1/h) [STŘEDNÍ]. — [PMC13727058 (2026)](https://pmc.ncbi.nlm.nih.gov/articles/PMC13727058)
- An older Nox-T3 study reported only modest agreement between automatic and manual scoring, and that agreement varies by device. — [ResearchGate](https://www.researchgate.net/publication/352913144_Is_the_Nox-T3_device_scoring_algorithm_accurate_enough_for_the_diagnosis_of_obstructive_sleep_apnea)
- Nox itself reports r² 0.98 (lab) and 0.97 (home) for automatic analysis, citing Xu et al. 2017 [SLABÁ, vendor]. Nox sells "Nox AI" analyses on the international market. — [Nox Medical](https://noxmedical.com/about/news-press/article/noxturnal-automatic-analysis/); [Nox AI handout 2024](https://noxmedical.com/wp-content/uploads/2024/10/Nox-AI-Handout-for-International-Market_WEB.pdf)
- Under guidelines, automatic scoring of respiratory events in polygraphy requires manual review. — [PMC4549605 (2015)](https://www.ncbi.nlm.nih.gov/pmc/articles/PMC4549605/)

### Inferences
- For ClinicFlow, AI scoring is the vendor's job (Nox/Philips/EnsoData), not ours. We import the result. The FHIR record should carry who scored the study (autoscore vs. manual review) and the software version, using Provenance/Device. This fits our "AI only suggests" rule.
- A pitch claim like "AI can shorten scoring" is defensible only as "vendors report up to about 60 %". There is no independent RCT-level evidence on time saved.
- Generalization (κ 0.80 dropping to 0.54) supports the argument that FN Brno needs local validation and human review.

### Gaps
- I could not verify **CE marking under MDR / EUDAMED** for any of the tools (EnsoSleep, Somnolyzer, Nox AI, SOMNUM, Neurobit, Onera). The relevant hosts were unreachable and the search budget ran out. This is the key regulatory gap for the EU.
- I found no current data on **Neurobit PSG, Onera (patch PSG), Nox DeepRESP**, or on the FDA number and date for Nox AI/Somnolyzer.
- I found no independent study that measured scorer time saved per study (minutes) for Somnolyzer or Nox. The full current list of AASM-certified products (2025–2026) also needs checking on the AASM page.

## 2. Home and consumer diagnostics (HSAT, wearables) and impact on referral volumes

### Takeaway
Since 2024, two OTC smartwatch features (Samsung De Novo in Feb 2024, Apple 510(k) in Sep 2024) and contactless or minimally invasive HSATs (Withings Sleep Rx, Sunrise, NightOwl) have been FDA-authorized. The wearables are screening tools only, tuned for specificity (Apple misses about a third of moderate-to-severe cases). Every positive result means a referral to a sleep centre. I found no quantitative data on how this changes referral volumes.

### Cited Findings
- **Samsung Sleep Apnea Feature**: FDA De Novo **DEN230041**, submitted 31 May 2023. An OTC software-only mobile medical app for the Galaxy Watch and phone, using PPG and actigraphy. — [FDA DEN230041](https://www.accessdata.fda.gov/cdrh_docs/reviews/DEN230041.pdf)
- Samsung De Novo authorization date was 6 Feb 2024. In the validation study against in-lab PSG for moderate-to-severe OSA, sensitivity was **82.7 % (167/202)** and specificity **87.7 % (235/268)**. Specificity missed the pre-specified acceptance criterion; a modified calculation gave 91.1 % [SLABÁ, secondary blogs; check against the FDA summary]. — [Sahha blog](https://sahha.ai/blog/smartwatch-sleep-apnea-detection/); [Sensai blog](https://www.sensai.fit/blog/can-a-smartwatch-detect-sleep-apnea)
- Samsung "Sleep Apnea 2.0" (Watch and Galaxy Ring), 510(k) **K261011**, July 2026. Reported sensitivity 90.8 % and specificity 90.3 %, n=475 [SLABÁ, unverified in the FDA database]. — [Sensai blog](https://www.sensai.fit/blog/can-a-smartwatch-detect-sleep-apnea)
- **Apple Watch Sleep Apnea Notification**: 510(k) **K240929** (Sep 2024). Prospective study n=1,499 against a **Nox T3s HSAT**. Sensitivity for AHI ≥15 was **66.3 % (95% CI 62.2–70.3)**, specificity for AHI <15 was **98.5 % (98.0–99.0)**. — [FDA 510(k) summary via Innolitics](https://fda.innolitics.com/device/K240929)
- Apple sensitivity by severity: 89.1 % in severe vs. 43.4 % in moderate OSA. — [Healio (2024)](https://www.healio.com/news/pulmonology/20241015/qa-advantages-pitfalls-of-sleepmonitoring-apps-trackers)
- Apple white paper: on the sequestered test set, 66.6 % sensitivity and 95.9 % specificity. The operating point was deliberately chosen to favour specificity. — [Apple white paper (Sep 2024)](https://apple.com/health/pdf/sleep-apnea/Sleep_Apnea_Notifications_on_Apple_Watch_September_2024.pdf)
- **Withings Sleep Rx** (under-mattress mat): FDA 510(k) clearance announced 9 Sep 2024. Prescription device that computes AHI from a pneumatic sensor plus sound. — [AASM](https://aasm.org/fda-clears-sleep-rx-mat-for-osa-diagnosis/); [MobiHealthNews](https://www.mobihealthnews.com/news/withings-sleep-rx-mat-receives-fda-510k-clearance)
- Its EU predecessor, Withings Sleep Analyzer (JCSM 2021, n=118): AHI ≥15 sensitivity 88.0 % / specificity 88.6 %; AHI ≥30 sensitivity 86.0 % / specificity 91.2 % against PSG [SLABÁ, cited secondarily]. — [Sleep Health Hub](https://sleephh.com/signal/withings-sleep-mat-review/)
- **Sunrise** (chin mandibular-movement sensor): De Novo DEN210015, then 510(k) **K222262** (22 Dec 2022) and **K250874** (29 Aug 2025). — [FDA K222262](https://www.accessdata.fda.gov/scripts/cdrh/cfdocs/cfpmn/pmn.cfm?ID=K222262); [FDA DEN210015](https://www.accessdata.fda.gov/cdrh_docs/reviews/DEN210015.pdf); [FDA K250874](https://www.accessdata.fda.gov/scripts/cdrh/cfdocs/cfpmn/pmn.cfm?ID=K250874)
- **ResMed NightOwl**: fully disposable FDA-cleared HSAT based on peripheral arterial tonometry (PAT). US-wide launch in April 2025. Validated for 3 % and 4 % hypopnea rules. — [ResMed newsroom (2025)](https://newsroom.resmed.com/news-releases/news-details/2025/Resmed-Announces-Small-Easy-to-Use-Home-Sleep-Apnea-Test-NightOwl-Now-Available-Across-the-US/default.aspx)
- **WatchPAT (PAT)**: a 2013 meta-analysis of 12 studies found pooled AHI correlation with PSG r=0.893 [SILNÁ]. — [PubMed 24158564](https://pubmed.ncbi.nlm.nih.gov/24158564/)
- A 2022 JCSM meta-analysis (17 studies, n=1,318) found AHI bias of only 0.30, but a **percentage error of 230 %**, i.e. clinically significant discordance with PSG at the level of individual patients [SILNÁ]. — [PubMed 34879903](https://pubmed.ncbi.nlm.nih.gov/34879903/)
- Both watch features are screening only. No notification does not mean no apnea, and diagnosis still needs PSG or HSAT. — [FDA K240929 via Innolitics](https://fda.innolitics.com/device/K240929); [Sahha](https://sahha.ai/blog/smartwatch-sleep-apnea-detection/)

### Inferences
- Wearables will push patients to sleep centres who are already "pre-screened" (high specificity, mostly severe OSA). The sleep centre's bottleneck shifts toward triage, HSAT and fast PAP initiation, where ClinicFlow helps (tablet ESS, automatic report). For the pitch: "Patients arrive with a notification from their watch. The centre needs to process them faster."
- Apple's reference standard was a Nox T3s HSAT. Nox is the same ecosystem FN Brno uses, which is a useful narrative link.
- The high correlation but large individual error of PAT HSATs is an argument for showing raw data and the scoring method in the report, not just the AHI number.

### Gaps
- I found **no quantitative study on how many referrals watch notifications generate** (or what share are false positives) in sleep centres, in the US or the EU. An independent Stanford evaluation of Samsung (reported 94 % sensitivity / 67 % specificity) appeared only in a blog without a primary source, so it is unverified.
- I could not verify Withings, Samsung and Apple status in the EU (CE/MDR) or availability in the Czech Republic. I have no Wesper data.

## 3. Telemonitoring, engagement apps, SMS and behavioural interventions: effect on adherence and cost-effectiveness

### Takeaway
Meta-analyses of RCTs show that telemonitoring adds a **modest +29 to 41 min/night** (heterogeneous, mainly in the first 3–6 months). Behavioural interventions (Cochrane) add **+1.31 h/night (high certainty)**, and supportive ones add +0.70 h/night. The strongest "no extra staff" evidence is **telemonitoring with automated feedback** (Tele-OSA, +36–60 min). SMS reminders alone have only weak evidence. Spanish RCTs show **lower costs at equal effect** rather than higher adherence. Vendor big data (myAir) show large but confounded effects.

### Cited Findings
**Meta-analyses and Cochrane [SILNÁ]**
- **Cochrane, Askland et al. 2020** (CD007736.pub3, 41 studies, 9,005 participants). **Behavioural** interventions: **+1.31 h/night (95% CI 0.95–1.66; 8 studies; N=578; high certainty)**. **Supportive** (ongoing support): **+0.70 h/night (0.36–1.05; 13 studies; N=1,426; moderate certainty)**. **Educational**: very low certainty, uncertain effect. — [Cochrane summary](https://www.cochrane.org/evidence/CD007736_do-supportive-educational-and-behavioural-interventions-improve-usage-continuous-positive-airway); [Cochrane abstract PDF](https://cochranelibrary.com/cdsr/doi/10.1002/14651858.CD007736.pub3/pdf/CDSR/CD007736/CD007736_abstract.pdf); [AAFP 2021 (study count)](https://www.aafp.org/afp/2021/1000/p356)
- **Sleep Medicine Reviews 2021** (telemedicine for CPAP adherence; 16 RCTs; 3,039 participants): **+29.2 min/night**, I²=75 %. RR 1.09 for reaching ≥4 h/night. Effect strongest between months 3 and 6. — [PubMed 34537668](https://pubmed.ncbi.nlm.nih.gov/34537668/); [ScienceDirect](https://www.sciencedirect.com/science/article/abs/pii/S1087079221001283)
- Meta-analysis "Telemonitor care helps CPAP compliance" (2020; 19 studies; 2,464 patients): **MD +0.68 h/night (95% CI 0.48–0.89)**, I²=49 %. — [ResearchGate](https://www.researchgate.net/publication/339767670_Telemonitor_care_helps_CPAP_compliance_in_patients_with_obstructive_sleep_apnea_a_systemic_review_and_meta-analysis_of_randomized_controlled_trials)
- Another meta-analysis (reported by AJMC): WMD **+0.76 h (0.31–1.20)**, no heterogeneity. — [AJMC](https://www.ajmc.com/view/telemonitoring-might-improve-cpap-adherence-for-patients-with-osa)
- eHealth interventions meta-analysis (18 studies; N=5,429): about **+0.5 h/night** in the first months of therapy. — [PMC7055847 (JMIR 2020)](https://www.ncbi.nlm.nih.gov/pmc/articles/PMC7055847/)
- **2026 update (JMIR preprint, RCTs up to June 2026, under review)**: telemedicine improves objective adherence. Effect is larger early in therapy, and automated interventions are a relevant factor [SLABÁ, preprint]. — [JMIR Preprints 107551](https://preprints.jmir.org/preprint/107551)
- Context: pooled CPAP use across RCTs is about 4.5 h/night (median follow-up about 13 weeks). — [PMC13164055](https://pmc.ncbi.nlm.nih.gov/articles/PMC13164055/)

**Key RCTs**
- **Tele-OSA (Hwang et al., AJRCCM 2018;197(1):117–126)**: 4-arm RCT, n=1,455. Telemonitoring with automated, individualized feedback (no extra clinician time) gave **+36 to 60 min/night at 90 days**. Tele-education had no effect. In those still receiving feedback, use stayed higher at 12 months (only 556 completed one year) [SILNÁ]. — [MDedge](https://mdedge.com/content/telemonitoring-feedback-improves-cpap); [Sleep Review](https://sleepreviewmag.com/sleep-health/demographics/age/randomized-controlled-trial-cpap-adherence-improves-telemonitoring-automated-messages/)
- **Chest 2020** (multicentre RCT, multimodal telemonitoring, symptomatic OSA with low cardiovascular risk): **no benefit**, 4.73 h vs. 5.08 h/night at 6 months [SILNÁ, negative]. — [ScienceDirect – Chest 2020](https://www.sciencedirect.com/science/article/abs/pii/S0012369220318651)
- **Netherlands RCT (Sleep Breath 2024)**: telemonitoring did **not improve** adherence and **increased** contacts with staff in weeks 3–10. The title points to the effect of how standard care was already organised. Nurse call protocol: <3 h/night in week 1, <4 h in weeks 2–3, <5 h in weeks 4–10 [SILNÁ, negative]. — [PMC11303419](https://www.ncbi.nlm.nih.gov/pmc/articles/PMC11303419/)
- **Turino et al., ERJ 2017** (Spain, RCT n=100, AHI >15): adherence 4.9 vs. 5.1 h/night (not significant), **lower cost with telemedicine: €123.65 vs. €170.97 per patient (p=0.022)**, ICER €17,358.65/QALY, **lower patient satisfaction** with telemonitoring. — [ERS publications](https://publications.ersnet.org/lookup/doi/10.1183/13993003.01128-2016); [PubMed 28990455](https://pubmed.ncbi.nlm.nih.gov/28990455/)
- **Isetta et al., Thorax 2015** (Spain, RCT n=139, Bayesian cost-effectiveness): telemedicine follow-up was as effective as hospital follow-up (CPAP effectiveness, quality of life) at **lower cost to society**. — [Universitat de Barcelona – full text](https://diposit.ub.edu/dspace/bitstream/2445/103353/1/657661.pdf)
- **Virtual Sleep Unit RCT** (Spain): comprehensive telemedicine OSA management had **lower total and OSA-related costs** than hospital care. — [PMC6812794](https://www.ncbi.nlm.nih.gov/pmc/articles/PMC6812794/)

**Engagement apps and big data [STŘEDNÍ, vendor]**
- **Malhotra et al., Chest 2018;153(4):843–850**: retrospective analysis of ResMed AirView and myAir data, n=128,037, propensity matched 1:2. CMS adherence was **87.3 % with myAir vs. 70.4 %** with usual monitoring (p<0.0001). "Struggling" patients improved by 17.6 percentage points. Authors are ResMed employees. — [PMC5989636](https://pmc.ncbi.nlm.nih.gov/articles/PMC5989636)
- **Correction to the brief**: the 2.6M users are not Malhotra 2018. They are **Cistulli et al., Sleep Med 2019;59:114–116**, n=2,621,182 from the ResMed cloud: **75 % met the CMS criterion in the first 90 days**, mean 5.1 h/night. — [PMC6589354](https://pmc.ncbi.nlm.nih.gov/articles/PMC6589354)
- **France**: the 2018 national CPAP telemonitoring and pay-for-performance scheme; the IMPACT-PAP cohort (11,166 patients, 2018–2019) found a positive effect on 1-year adherence (ověřit: link points to the probable PMC paper). — [PMC9424323](https://pmc.ncbi.nlm.nih.gov/articles/PMC9424323)
- **Spain**: national implementation of CPAP telemonitoring with pay-for-performance (Arch Bronconeumol 2024). I did not read the results. — [Arch Bronconeumol](https://www.archbronconeumol.org/es-national-implementation-cpap-telemonitoring-pay-for-performance-articulo-S030028962400228X)

**SMS and automated messages [SLABÁ]**
- **U-Sleep (Sleep Breath 2015)**: automated texts and emails triggered by preset conditions (n=58) vs. scheduled calls (n=64). Medicare adherence 83 % vs. 73 % (not significant), but **significantly less coaching labour**. A ResMed product. — [Springer](https://link.springer.com/article/10.1007/s11325-015-1298-4)
- Pilot RCT (dissertation 2019, n=57): weekly theory-based motivational SMS gave adherence 14.8 percentage points higher than generic texts, a non-significant trend. — [UTK dissertation](https://trace.tennessee.edu/utk_graddiss/5950)
- Rotenberg 2016 (82 studies, 1994–2015): behavioural interventions improved use by about 1 h/night on average. — [PMC4992257](https://www.ncbi.nlm.nih.gov/pmc/articles/PMC4992257/)

### Inferences
- Claims for ClinicFlow that the evidence supports: (1) "telemonitoring with automated feedback adds about 30–60 min/night on average in the first months" (meta-analyses and Tele-OSA); (2) "remote follow-up can lower costs at equal effect" (Isetta, Turino); (3) "behavioural support has the strongest evidence (+1.3 h)". Claims we cannot make: "SMS alone improves adherence"; "telemonitoring always helps". There are negative RCTs (Chest 2020, Netherlands 2024), especially where standard care is already good.
- Design implications: (a) automated patient messages in the patient app are low cost and backed by Tele-OSA; (b) concentrate interventions in **weeks 1–12**; (c) patient satisfaction can fall with remote follow-up (Turino), so keep the option of a human contact.
- The myAir figures (87 % vs. 70 %) are attractive for a pitch but confounded (self-selection of engaged patients, vendor authors). If used, label them "observational, vendor data".

### Gaps
- I found **no DreamMapper (Philips)** data with effect sizes, and no independent RCT of myAir.
- I did not find specific 2023–2026 cost-effectiveness studies (US/EU) beyond Spain, or the French ALASKA results. A Löwenstein prismaCLOUD effect study is also missing.
- I have no results for the Spanish 2024 pay-for-performance study (title only).

## 4. Predictive models for CPAP non-adherence, residual AHI and leak thresholds

### Takeaway
Usage in **the first 3–14 days** is the strongest predictor of long-term adherence: >4 h on day 3 predicts day 30, and the week-2 pattern explains most of the variance at month 3. ML models reach AUC >0.9 only when they include early usage data. Without it they are not clinically useful. Device-reported residual AHI <10/h is a reasonable sign of effective treatment, but it is less accurate with leak and at low values. I found no evidence-based leak thresholds.

### Cited Findings
- **Budhiraja et al. (Sleep 2007)**: objective use >4 h/night measured **3 days** after starting CPAP predicted adherence at 30 days. Younger age was associated with lower adherence [STŘEDNÍ]. — [Univ. of Arizona record](https://experts.arizona.edu/en/publications/early-cpap-use-identifies-subsequent-adherence-to-cpap-therapy/)
- A 2012 review: the adherence pattern is set **in the first week** and predicts long-term use (cites Weaver 1997 and Budhiraja). — [Springer review (2012)](https://link.springer.com/article/10.1007/s13665-012-0015-z)
- Ye et al. 2012 (n=91): first-week use averaged 3.4 ± 2.7 h. Lower use was associated with higher residual AHI and with side effects. — [Ye 2012 PDF (UPenn)](https://www.med.upenn.edu/uep/assets/user-content/documents/Ye2012-Predictorsofcontinuouspositiveairwaypressure.pdf)
- **Thorax 2025**: early usage behaviour explained **86 % of the variance** in non-adherence at month 3 (validation dataset). The week-2 pattern identifies risk (ověřit: link to the probable PubMed record) [STŘEDNÍ]. — [PubMed 40015971](https://pubmed.ncbi.nlm.nih.gov/40015971/)
- **Rusk, Nygate, Fernandez et al. (EnsoData), Sleep 2024 (abstract)**: N=21,397 (2015–2021). Deep learning on daily usage predicted 90-day CMS compliance with **ROC-AUC >0.90 within the first 7–14 days**. Secondary coverage reports AUC 0.97 at 2 weeks with sensitivity and specificity >90 % [SLABÁ, abstract or vendor]. — [EnsoData research](https://www.ensodata.com/research/deep-learning-classification-of-future-pap-adherence-based-on-cms-and-other-adherence-criteria/); [Sleep Review](https://sleepreviewmag.com/sleep-diagnostics/connected-care/ai-machine-learning/ai-predicts-cpap-adherence-within-weeks-treatment/)
- **May & Dalton, Frontiers in Sleep 2024** (VA cohort): gradient boosting was best (RMSE 37.2), but **all models were clinically useless without 30-day usage data**. — [Frontiers](https://www.frontiersin.org/articles/10.3389/frsle.2024.1278086)
- Rafael-Palou et al.: adherence on day 3 and the ESS score were the strongest predictors. Demographics (age, sex) do not predict consistently. — [PMC6145365](https://www.ncbi.nlm.nih.gov/pmc/articles/PMC6145365/)
- Kyoto pilot (Sci Rep 2022, n=219): ML on CPAP logs to find factors behind poor adherence at 12 weeks (CMS: >4 h on at least 5 nights per week). — [PMC9666632](https://www.ncbi.nlm.nih.gov/pmc/articles/PMC9666632/)
- **MiSAOS RCT** (JMIR): an ML-based intelligent monitoring system for early prediction of adherence **increased daily use** compared with standard care [SILNÁ, single RCT]. — [PMC8561405](https://www.ncbi.nlm.nih.gov/pmc/articles/PMC8561405/)
- **Residual AHI**: a device AHI (AHIFlow) cutoff of 10/h gave AUC 0.98, sensitivity 0.92 and specificity 0.84 against PSG. AHIFlow <10/h is "strong evidence of good treatment efficacy". Below 10, the device tends to **overestimate** (ověřit: attribution of the paper). — [PMC4355899](https://pmc.ncbi.nlm.nih.gov/articles/PMC4355899)
- Residual respiratory events on CPAP are common, can be missed by the device, and are predicted by a high central apnea index at diagnosis (2016). — [PMC4957193](https://pmc.ncbi.nlm.nih.gov/articles/PMC4957193)
- Another validation: sensitivity and PPV of device detection were very low at several cutoffs. The positive likelihood ratio was adequate only at residual AHI ≥10. — [Brunel repository](https://bura.brunel.ac.uk/bitstream/2438/33670/2/FullText.pdf)

### Inferences
- ClinicFlow's rules ("3 nights <4 h", "<70 % nights ≥4 h over 30 days", "residual AHI >10/h") match the evidence. We should add **early-window logic**: an extra alert or priority in **days 1–14** (e.g. average <4 h on day 3, or a poor week-1 pattern). This is deterministic, explainable, and backed by Budhiraja, Thorax 2025 and EnsoData.
- An ML model is not necessary. Simple rules on early usage capture most of the signal (86 % of variance), and an ML model without early data is useless (May & Dalton). For the pitch: "deterministic early alert in week 1–2, based on evidence".
- Residual AHI >10 is a reasonable trigger for **clinical review** (polygraphy on PAP), not an automatic diagnosis of failure. Show it together with leak, because leak lowers accuracy.

### Gaps
- I did not verify **evidence-based leak thresholds** (ResMed "large leak" vs. Philips vs. Löwenstein, 95th percentile in L/min). Leak definitions differ by manufacturer and are not comparable. For the "high leak" rule, document the threshold per device, citing manufacturer documentation.
- A 2026 study in *Respiration* (n=98) reportedly showed that PAP device data underestimate residual AHI against polygraphy because of leak, but I could not pin down its URL. The figure "up to 25 % of patients have residual AHI >10 on PAP" also lacks a verified source.
- I did not find the full text of the Engleman & Wild review (predictors explain only 4–25 % of variance).

## 5. Alert fatigue, workload and nurse-led telemonitoring

### Takeaway
There is little sleep-specific evidence on how many alerts a clinician can handle. Studies show telemonitoring **can save nursing time** (Finland: median 39 vs. 58 min per patient in the habituation phase). It can also be time-neutral, or **raise the number of contacts** (Netherlands 2024). Automated patient feedback without staff (Tele-OSA, U-Sleep) is what saves work. From general remote monitoring: a small share of patients generates most alerts (15 % of users caused >50 % of alerts).

### Cited Findings
- Finland (RCT n=111, 2016): median nursing time per patient in the CPAP habituation phase was **39 min (12–132) with telemonitoring vs. 58 min (40–180) with usual care**, p<0.001 [SILNÁ, single RCT]. — [Springer Medicine](https://www.springermedicine.com/telemonitoring-of-cpap-therapy-may-save-nursing-time/21770658)
- Danish-type habituation RCT (Frontiers 2021): total consultation time was no different (TM 163 min [147–178] vs. UC 178 min [159–197]). — [Frontiers in Medicine 2021](https://www.frontiersin.org/articles/10.3389/fmed.2021.626361/pdf)
- Netherlands RCT 2024: telemonitoring did not improve adherence and **raised the number of contacts** with professionals in weeks 3–10. Escalation thresholds: <3 h (week 1), <4 h (weeks 2–3), <5 h (weeks 4–10). — [PMC11303419](https://www.ncbi.nlm.nih.gov/pmc/articles/PMC11303419/)
- Nurse time accounting in a CPAP telemonitoring trial: online data check 0.5 min, remote pressure change 1 min, phone guidance 5 min, each extra call 10 min (estimated from the first 20 patients). — [ClinicalTrials.gov NCT04868422](https://clinicaltrials.gov/study/NCT04868422)
- Tele-OSA: the adherence gain from automated feedback required **no extra clinician time or staffing**. — [MDedge](https://mdedge.com/content/telemonitoring-feedback-improves-cpap)
- U-Sleep: automated messages significantly reduced coaching labour compared with scheduled calls. — [Springer](https://link.springer.com/article/10.1007/s11325-015-1298-4)
- Remote monitoring outside sleep medicine (hypertension, Maasstad hospital, JMIR Med Inform 2025): strict thresholds create many alerts and alert fatigue. **15 % of users caused >50 % of manually processed alerts**. The authors propose a structured framework for reducing alerts. — [JMIR Med Inform 2025](https://medinform.jmir.org/2025/1/e66066)

### Inferences
- The dashboard should be a **prioritized worklist** (sorted by severity and time since therapy start), not a stream of notifications. Show each alert once per episode (deduplicate) and let the clinician snooze or acknowledge it with a reason. Thresholds can scale with week of therapy, as in the Dutch protocol (week 1 <3 h, then <4 h).
- The efficient model is "automation first (patient message), nurse second (call), doctor third (clinical change)". Rough workload math from NCT04868422: a data check at 0.5 min per patient means 100 patients ≈ 50 min of review a week. Exception-based screening (alerts only) cuts this further.
- Expect a small share of patients to generate most alerts. Show "chronic" problem patients separately so they don't drown out new problems.

### Gaps
- I found **no sleep-specific study** that measured alerts per clinician or per day, or the alert-to-action ratio, in CPAP telemonitoring. I found no published nurse-led CPAP telemonitoring model with staffing ratios (e.g. 1 FTE per X patients).

## 6. LLMs and generative AI in clinical documentation (ambient scribes, report drafting, extraction from PDFs)

### Takeaway
Two RCTs from November 2025 (NEJM AI) show ambient AI scribes give **modest** documentation time savings (about 10 % in one product) and a small reduction in burnout. Sentence-level hallucination rate in LLM summaries is about **1.5 %**, omissions about **3.5 %**. Structured extraction from reports reaches **86–91 % field-level accuracy** (near a second human annotator), so every field needs human verification. Sleep-specific LLM studies (PSG interpretation) conclude the models are **not yet ready** for clinical use.

### Cited Findings
- **UCLA pragmatic RCT (NEJM AI, 26 Nov 2025; Lukac et al.)**: 238 physicians, 14 specialties, about 72,000 encounters, randomized to Microsoft DAX, Nabla or usual care. **Nabla reduced time-in-note by about 10 %**. Both scribes gave modest improvements in burnout, work exhaustion and task load [SILNÁ]. — [PMC12768499](https://pmc.ncbi.nlm.nih.gov/articles/PMC12768499/); [UCLA Health](https://www.uclahealth.org/news/release/ucla-study-finds-ai-scribes-may-reduce-documentation-time)
- **Stepped-wedge pragmatic RCT (NEJM AI 2025)**, 66 practitioners in two US states: significant drop in work exhaustion and interpersonal disengagement. Documentation time fell **without compromising diagnosis, billing compliance or note quality** [SILNÁ]. — [NEJM AI](https://ai.nejm.org/doi/abs/10.1056/AIoa2500945)
- **Asgari et al., npj Digital Medicine 2025**: CREOLA framework, 18 LLM configurations, 12,999 clinician-annotated sentences, 450 notes. **Hallucination 1.47 %, omissions 3.45 %**. Refining prompts and workflow brought major errors below reported human rates [STŘEDNÍ]. — [PMC12075489](https://pmc.ncbi.nlm.nih.gov/articles/PMC12075489/)
- A 2026 preprint shows the **serialization format of FHIR data affects** LLM accuracy in medication reconciliation, and omissions remain a persistent problem [SLABÁ, preprint]. — [arXiv 2604.21076](https://arxiv.org/pdf/2604.21076)
- **Extraction from reports**: GPT-4o zero-shot extraction of demographics, diagnoses and medications reached **91.4 % accuracy**, varying by data type. — [JMIR AI 2025](https://ai.jmir.org/2025/1/e68776)
- Fine-tuned Llama-3.1 8B ("Strata", Sci Rep 2025): exact-match accuracy (all variables in a report correct) **90.0 ± 1.7 %**, non-inferior to a second human annotator on 4 datasets. — [PubMed 41286063](https://pubmed.ncbi.nlm.nih.gov/41286063/)
- Open-weight LLMs (15 models, 6 tasks, 3 countries, pathology and radiology) approach expert annotations without fine-tuning [SLABÁ, preprint]. — [arXiv 2511.10658](https://arxiv.org/html/2511.10658v1)
- **PDF reports (ultrasound, 49 reports, 185 fields)**: best local 20B model reached **86.02 % field-level accuracy**. LLMs and humans make different types of errors. The LLM was better on structured fields (dates, measurements) [SLABÁ, preprint]. — [arXiv 2601.09053](https://arxiv.org/pdf/2601.09053v2)
- A 2026 review names factual consistency (hallucination) as the main remaining limitation of clinical extraction. — [J Med Syst 2026](https://link.springer.com/article/10.1007/s10916-026-02353-w)
- **Sleep-specific work**: Seifen et al. (Nature and Science of Sleep, July 2025) tested locally run LLMs on real PSG data for OSA and concluded **they need further refinement before routine use**. — [St Andrews research portal](https://research-portal.st-andrews.ac.uk/en/publications/evaluating-locally-run-large-language-models-for-obstructive-slee/)
- Huppertz et al. (Eur Arch Otorhinolaryngol, March 2025): ChatGPT-4o interpreting PSG results vs. sleep physicians. The authors call for larger studies on real data and reproducibility checks. — [Uni Mainz repository](https://openscience.ub.uni-mainz.de/bitstreams/2538f18b-1fc0-44af-9be0-faf530c030e1/download)
- Research prototypes: a framework for generating standardized sleep reports from signals with distilled models (Frontiers in Physiology, Jan 2026). Preprints SleepLM and SleepVLM (2026; PSG-to-language, staging with rationale per AASM rules) [SLABÁ]. — [Frontiers in Physiology](https://www.frontiersin.org/articles/10.3389/fphys.2025.1678364/full); [arXiv SleepLM](https://arxiv.org/pdf/2602.23605); [arXiv SleepVLM](https://arxiv.org/pdf/2603.26738)

### Inferences
- ClinicFlow is set up correctly: LLM output is visually marked, confirmed by a doctor, and carries Provenance with AIAST. Even at about 1.5 % hallucinations and 3.5 % omissions, a 1-page report will regularly contain an error, so confirmation is required.
- For OCR and extraction from scans: show **each field with its source excerpt or page** and highlight low-confidence fields. Expect roughly 1 in 10 fields to be wrong (86–91 % accuracy). Deterministic validators (ranges, TST = sum of stages, units) catch some errors without AI. This matches our "show inconsistencies, don't fix them silently" rule.
- The FHIR → LLM serialization finding (arXiv 2604.21076) suggests testing the input format when drafting reports from FHIR (e.g. compact text summary vs. raw JSON).
- For the pitch, a defensible claim is "LLM drafts save documentation time (RCT: about 10 %, less burnout)". We cannot claim "AI writes the report itself". A sleep-specific claim is weak, since the published studies are negative.
- On-prem: Seifen 2025 tested **locally run** models, which is relevant to on-prem deployment (GDPR). Quality is lower than cloud models.

### Gaps
- I found no study of LLM drafting **specifically for sleep-medicine reports** (PSG or titration reports) with measured time saved or error rates in clinical deployment.
- I have no specific data on time saved from automatic report generation in a sleep lab (non-LLM, template-based) either.

## 7. Digital CBT-I and comorbid insomnia with OSA (COMISA)

### Takeaway
CBT-I **before** starting CPAP increased CPAP use by **+61 min/night** in an RCT (Sweetman 2019, n=145). Other RCTs show an improvement in insomnia but **not** in PAP adherence, so the evidence is mixed. Digital CBT-I is effective for insomnia (moderate to large effects in meta-analyses) and works in people with high-risk OSA too (2024, non-randomized). RCTs of digital CBT-I for CPAP adherence in COMISA are still **registered or ongoing**.

### Cited Findings
- **Sweetman et al., Sleep 2019** (RCT n=145, AHI ≥15 with comorbid insomnia): 4 sessions of CBT-I before CPAP gave **+61 min/night average CPAP adherence** and higher initial CPAP acceptance compared with usual care [SILNÁ]. — [PubMed 31403168](https://pubmed.ncbi.nlm.nih.gov/31403168/)
- **JCSM 2022** (3-arm RCT, n=121: CBT-I then PAP, CBT-I with PAP at the same time, PAP alone): CBT-I improves insomnia more than PAP alone but **does not improve PAP adherence** [SILNÁ, negative for adherence]. — [Strathprints – Tu et al. JCSM 2022](https://strathprints.strath.ac.uk/79348/1/Tu_etal_JCSM_2022_A_randomized_controlled_trial_of_CBT_I_and_PAP_for_obstructive_sleep_apnea_and_comorbid_insomnia.pdf)
- VA RCT (n=125): **integrated CBT-I with a PAP adherence program run by a sleep coach** improved both sleep and PAP use (ověřit: link to the probable PMC paper, Sleep 2021). — [PMC8033453](https://pmc.ncbi.nlm.nih.gov/articles/PMC8033453)
- **Sweetman et al., Frontiers in Sleep 2024** (quasi-experimental): self-guided 5-session digital CBT-I was **effective in insomnia alone and in comorbid insomnia with high-risk OSA** [SLABÁ]. — [Strathprints](https://strathprints.strath.ac.uk/88774/7/Sweetman-etal-FS-2024-Effect-of-high-risk-sleep-apnea-on-treatment-response-to-a-tailored-digital-cognitive-behavioral-therapy-for-insomnia.pdf)
- Fully automated digital CBT-I, meta-analysis of 29 RCTs (9,475 participants): **moderate to large effects** on insomnia severity versus control (ověřit: attribution to this PMC paper). — [PMC11903857](https://pmc.ncbi.nlm.nih.gov/articles/PMC11903857)
- Network meta-analysis (Sci Rep 2023, corrected): large effects on insomnia severity for telehealth, face-to-face, smartphone, group and unguided iCBT-I. Guided iCBT-I had a medium effect. — [PMC9894949](https://www.ncbi.nlm.nih.gov/pmc/articles/PMC9894949/); [Correction PMC12078491](https://www.ncbi.nlm.nih.gov/pmc/articles/PMC12078491/)
- 2026 meta-analysis of digital interventions: wide 95 % prediction intervals for insomnia severity (−2.04 to 0.22), i.e. high heterogeneity between trials. — [JMIR 2026](https://www.jmir.org/2026/1/e90905)
- Ongoing or registered trials: digital CBT-I added to CPAP in OSA with chronic insomnia ([NCT07556432](https://clinicaltrials.gov/study/NCT07556432)); timing of digital CBT-I with upper airway stimulation, about 100 patients ([NCT07838870](https://clinicaltrials.gov/study/NCT07838870)); web-based CBT-I in OSA with insomnia ([NCT04473534](https://clinicaltrials.gov/study/NCT04473534)); SMART protocol for digital CBT-I with PAP (2022) ([PMC9509569](https://pmc.ncbi.nlm.nih.gov/articles/PMC9509569)).

### Inferences
- A cheap, evidence-based add-on for ClinicFlow: include the **ISI (Insomnia Severity Index)** next to ESS on the intake tablet, with a deterministic COMISA flag (e.g. ISI ≥15 and AHI ≥15). The doctor then sees the risk of poorer adherence and can refer to CBT-I before or alongside CPAP. Don't present "CBT-I improves CPAP adherence" as settled (Sweetman positive, JCSM 2022 negative).
- Linking to an existing digital CBT-I program (rather than building one) is the realistic hackathon scope.

### Gaps
- I did not verify FDA or CE status and current availability of specific digital CBT-I products (Somryst, Sleepio, and Czech or German DiGA equivalents) in 2026. I also have no Czech-language digital CBT-I tool.
- No completed RCT of digital CBT-I on CPAP adherence in COMISA has been published yet (as far as I found).

## 8. Health impact and pitch data: prevalence, consequences, real-world adherence

### Takeaway
Worldwide, about **936 million** adults aged 30–69 have OSA, 425 million of them moderate to severe (Benjafield 2019, ResMed-funded). Czech estimates for clinically relevant OSA cluster around **5–10 % of adults**, but a reliable national figure is missing. CPAP lowers crash risk by about 72 % (observational data). Good CPAP adherence is associated with **31 % fewer recurrent cardiovascular events** (IPD meta-analysis) and **39 % lower mortality** (French cohort). Yet about a third of patients do not adhere, and nearly half of French patients stop therapy within 3 years.

### Cited Findings
- **Benjafield et al., Lancet Respir Med 2019**: **936 million (95% CI 903–970)** adults aged 30–69 with mild to severe OSA, **425 million** with moderate to severe. Data from 16 countries and 17 studies, with other countries extrapolated by BMI, race and geography. Funded by ResMed. — [PubMed 31300334](https://pubmed.ncbi.nlm.nih.gov/31300334/)
- Czech Republic: a 2026 review in Vnitřní lékařství cites OSA prevalence of 9–38 % of adults and 6–17 % at AHI ≥15 (international studies, not Czech data). — [Vnitřní lékařství 2026](https://www.casopisvnitrnilekarstvi.cz/usr/vnl_2026_5/files/assets/common/downloads/page0010.pdf)
- Czech lay press: about 10 % of the population have OSA, and **only about a fifth are diagnosed** [SLABÁ, no source]. — [Deník](https://www.denik.cz/zdravi/spankova-apnoe/)
- An older Czech review (2006): 5–8 % of the population. — [Medicína pro praxi 2006](https://www.medicinapropraxi.cz/savepdfs/med/2006/03/05.pdf)
- Single-centre figure (dissertation, LF UP Olomouc): about 1,000 diagnostic studies and 1,900 CPAP titrations at one sleep centre. — [Genzor dissertation](https://theses.cz/id/9snbte/Disertace_Genzor_final.pdf)
- **Crashes**: Tregear et al. 2009 (JCSM): people with OSA have clearly increased crash risk. — [PMC2792976](https://pmc.ncbi.nlm.nih.gov/articles/PMC2792976/)
- **Tregear et al. 2010** (meta-analysis of 9 observational studies): crash risk after CPAP had **RR 0.278 (95% CI 0.22–0.35)**. — [PMC2941424](https://pmc.ncbi.nlm.nih.gov/articles/PMC2941424); [FMCSA evidence report](https://www.fmcsa.dot.gov/sites/fmcsa.dot.gov/files/docs/OSA_Evidence_Report_Tregear.pdf)
- **Cardiovascular**: Sánchez-de-la-Torre et al., JAMA 2023;330(13):1255–1265, IPD meta-analysis of 3 RCTs, n=4,186 with cardiovascular disease and OSA. The ITT analysis showed no benefit. In the on-treatment analysis, **good adherence was associated with lower MACCE risk: HR 0.69 (95% CI 0.52–0.92)**. Adherence was not randomized. — [PubMed 37787793](https://pubmed.ncbi.nlm.nih.gov/37787793/)
- **Mortality**: French SNDS (Chest 2022): continuing CPAP vs. stopping, all-cause mortality **HR 0.61 (0.57–0.65)** [STŘEDNÍ]. — [PubMed 35176275](https://pubmed.ncbi.nlm.nih.gov/35176275/)
- **Real-world adherence**: CPAP termination in France was **23.1 % / 37.1 % / 47.7 % after 1 / 2 / 3 years** (2015–2016 cohort, before telemonitoring) [STŘEDNÍ]. — [J Clin Med 2021 (MDPI)](https://mdpi.com/2077-0383/10/5/936)
- Rotenberg et al. 2016 (82 studies, 1994–2015): **non-adherence 34.1 %**, no improvement over 20 years. Mean use 4.46 h/night. — [PMC4992257](https://www.ncbi.nlm.nih.gov/pmc/articles/PMC4992257/)
- Cistulli 2019: 75 % met CMS adherence in the first 90 days (n=2.6M, ResMed cloud). APPLES (RCT): 42 % at 6 months. — [PMC6589354](https://pmc.ncbi.nlm.nih.gov/articles/PMC6589354)

### Inferences
- Pitch storyline: "Only about 1 in 5 OSA patients is diagnosed (CZ estimate). Of those treated, about 1/3 don't adhere and nearly 1/2 stop within 3 years (FR). Adherent patients have about 30 % fewer cardiovascular events and about 40 % lower mortality. ClinicFlow targets the first weeks, when adherence is decided." Always mark the cardiovascular and mortality benefit as **association** (non-randomized adherence), not causation.
- Benjafield is funded by ResMed and partly extrapolated. Present it as an estimate.

### Gaps
- **Czech national figures**: number of patients on CPAP or PAP (VZP or other insurers), number of sleep centres and labs (Česká společnost pro výzkum spánku a spánkovou medicínu), and Benjafield's country estimate for the Czech Republic (in the paper's supplement). Not found, because the search budget ran out. The paper "Adherence of OSAS patients to PAP therapy – 10-year follow-up" (PubMed 34282803, possibly Czech) was not checked.
- I did not verify the FDA status or current availability of Somryst. Pear Therapeutics' bankruptcy is from my memory only, with no source.
