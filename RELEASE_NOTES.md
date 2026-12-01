# Release Notes

## 0.7.1 — 2026-12-01

A data update, no change to the app's code.

- **Places.** Six papers that carried no address in the dataset are placed from their text or instrument card: five
  at the National Bureau of Standards, Washington (among them Maki's spectroradiometer of 1960–1962), one at the
  Applied Physics Laboratory, Laurel. With the three corrections of 0.7.0 (De Vos 1954 in Arnhem, Worthing 1917 in
  Cleveland, Houtz 2018 in Boulder) every record now has a country; the atlas shows 67 cities and none unplaced.
- **One coded value corrected.** The Open University emissometer's stated uncertainty reads «~±2 % of ε»; it had
  been coded 0.02 % and is now 2 %.
- **The dataset** is v2.0.0 as proposed to its authors (pull request 1 on radiometric-emissometers-db): 10 location
  and record repairs instead of 4; every other value unchanged. The package now has 14 checks, among them one that
  every repair and coded value keeps its page.

## 0.7.0 — 2026-11-30

Emissary becomes the reader of the dataset **v2.0.0** and stays a reader of
v1.0.0. A v2 folder adds the instrument cards (`instruments/`), the
vocabularies and the codebook (`vocab/`), the field repairs (`repairs.json`),
the places (`places.json`), a rebuilt citation graph (`graph.json`, with v1's
kept as `graph_v1.json`) and a `datapackage.json` that carries the version and
the counts. The app reads the version from the data and switches its views
accordingly; nothing in the code knows how many records there are.

### Added

- **Instruments** (first view, ⌘1) — the instrument cards: name, institution,
  city, lab type, years, number of records, lineage state (confirmed /
  probable / single), with search and sorting. The card in the right panel
  shows the instrument's papers on a year line with their roles (first
  description, upgrade, application), the hardware (detectors, reference,
  signal recovery, materials, domain) and the fifteen coded variables V01–V15
  with value and page (names and closed lists from the codebook; V06 as U, k,
  relative or absolute, wavelength and temperature), the coder and
  «verified by: not yet». *Show passages* opens the verbatim quotes when the
  folder carries the private `evidence-quotes.json`; the public dataset never
  does. Clicking a record opens it in the Library.
- **Layers** (⌘6) — for thirteen of the variables (V01–V05, V07–V10,
  V12–V15) the share of instruments in each value, as stacked bars in the
  codebook's order with counts and percentages, over the coded instruments
  whose scope is shown. Filters by era (year of the instrument's first paper:
  before 1990, the 1990s, 2000s, 2010s, 2020 to the last year), country and lab
  type; clicking a segment lists the instruments behind it.
- **Repairs** (⌘7) — the v1 → v2 difference: field repairs counted by field and
  verdict (click a count to filter), one row per repair with the record, the
  v1 and v2 values, the verdict, the page and, when present, the passage; then
  the location and record repairs.
- **Values: v2 repaired | v1 as released** (sidebar) — every view switches to
  the v1 values of the repaired fields. Repaired records carry a small ember
  ring in the Library and the inspector (filled while v1 values are shown);
  the inspector lists each repaired field with both values, the verdict
  (corrected / incomplete), the page and the passage when available.
- **Scope** chips (sidebar): in scope / marginal / out of scope. Out of scope
  is hidden by default and always counted; the inspector shows the scope, its
  reason and a duplicate's original.
- **Count: records | instruments** in the capability plane, the timeline and
  the atlas (with v2 the instruments are the cards; with v1 the 0.6 lineage
  guess). In the plane an instrument is the envelope of its papers' ranges; in
  the timeline it sits at the year of its first paper.
- **Browser mode** — without the Tauri bridge the page loads `data/bundle.json`
  (written by `scripts/make_web_bundle.py`, the same shape as the Rust
  loader's dataset). The website demo and the headless tests run this code.
- **Self-test** — `tests/selftest.mjs` (Playwright): every view at 1280×820 and
  980×620 with v2 and with the v1 fixture, no console errors, nothing scrolling
  sideways, the Library and Instruments counts, the unit and values switches,
  Repairs and Layers totals checked against the data; screenshots of every view.

### Changed

- With v2, the detection families are the review's six (from
  `vocab/families.json`, highest precedence wins), the instrument of a record
  is its `instrument_key` (the lineage guess is retired), places come from
  `places.json` (records without a place are listed in Health), axis limits
  follow the data with margins, the first record by year is selected at
  launch, and Help draws its counts from the loaded dataset.
- **Health** with v2: records, instruments, citation links (v2 and v1),
  repaired fields, scope counts, records without a place, coding state (coded,
  verified by a second reader) and loader warnings. v1 folders keep the 0.6
  tiles.
- **Vocabulary** with v2: every raw detection, heating and thermometry word
  mapped to its family, with the number of records using it. v1 folders keep
  the grouping by collapsed key.
- ⌘1…⌘9 follow the new sidebar order (Instruments · Library · Plane ·
  Timeline · Atlas · Layers · Repairs · Health · Vocabulary).
- The version shown in the sidebar and Help comes from the app (one constant
  for browser mode); no other version string sits in the code.

### Fixed

- Record labels for authors written «Surname, Given» (e.g. «Wilthan 2013»,
  not «Boris 2013»).
- Fingerprint: end labels of a narrow span no longer overprint each other; a
  temperature known only as an upper or lower bound is drawn as a point.

### First pass

The repairs, the instrument cards and the coding come from a first, assisted
reading of every paper, checked by validators but not yet by a second human
reader. The app says so wherever it shows them.


## 0.6.1 — 2026-08-05

- Sidebar banner above the dataset section: app version and a © line whose
  hover popup carries the full ownership/licensing statement (TPMR Group ·
  UPV/EHU, MIT app / CC-BY-4.0 dataset, authors); clicking it opens Help.


## 0.6.0 — 2026-08-05

### Added

- **Precision atlas** — Natural Earth 10m map units, Douglas-Peucker
  simplified (~1 km tolerance, 200k vertices, 3.3 MB bundled): coastlines and
  borders remain true at the new 120× zoom, down to city scale.
- **Label hygiene** — city labels cull collisions greedily (largest count
  first) and flip anchor at the map edge; no more labels drifting over the
  wrong country.
- **Interactive country bars** — hover any bar for the full list
  (instruments · records · groups, ↩ marking updates of an earlier record);
  click to open those records in the Library under a dismissable country
  filter, integrated with back/forward history. From each record, Open
  paper ↗ reaches the DOI.


## 0.5.0 — 2026-08-05

### Changed — counts mean instruments now

- **Atlas counts instruments, not records.** Country shading, bars
  (instruments / records), and location-dot labels collapse lineage-linked
  records: Spain 5 records → **4 instruments** (the HAIRL counted once),
  China 53 → 48. Tooltips carry all three honest tiers:
  **instruments · records · research groups**.
- **Research-group tier** (same city + ≥2 shared author surnames): globally
  139 records → ≤128 lineage instruments → **99 group clusters**. China: 23
  groups for 53 records — Xinxiang's 18 records all belong to one group.
  The true instrument count lies between the two bounds; resolving it is
  curation (the planned instrument_key). Health shows both numbers.

### Added

- **High-resolution map** — Natural Earth 50m map units (2-decimal
  precision): coastlines and borders remain true at 40× zoom, so the
  location dots sit on recognizable geography.
- **Sidebar icons** (as in the original design), with a Settings option:
  icons · labels · both.


## 0.4.0 — 2026-08-05

### Changed — records vs instruments, made explicit

The dataset counts *publications* (new instruments **or substantial
modifications** — its own scope statement), not distinct emissometers. The
canonical example: the HAIRL at UPV/EHU Leioa is one emissometer with two
records (its 2006 instrument paper and its 2020 uncertainty-budget update).
The app now says so:

- Map and dot tooltips say **records**, and country tooltips list them.
- **Instrument lineage** in the inspector: a record citing an earlier
  in-corpus record from the same affiliation city is flagged as a likely
  update ("Updates / Updated by" chips, both directions).
- **Health** estimates distinct instruments: **≤128 of 139** — 6 same-city
  citation lineages cover 17 records (Braunschweig/PTB ×5 and ×2, Xinxiang ×4,
  Harbin ×2, Nanjing ×2, Leioa ×2). Clicking the tile opens all 17 for review.
  A conservative upper bound: true instrument identity needs curation
  (the planned Phase 2 instrument_key).

### Added

- Map zoom extended to 40×; city · record-count labels appear beyond 5×,
  showing the actual instrument locations when zoomed in.
- BibTeX escapes in names/titles now render as unicode ("Ballestr{\'\i}n" →
  Ballestrín). Note: one source record truncates that very name mid-escape —
  now caught by the Health name-damage scanner (extended to TeX remnants).


## 0.3.1 — 2026-08-05

### Fixed

- **French Guiana no longer shaded as France.** The map now uses Natural Earth
  110m *map units* instead of admin-0 countries, which separates overseas
  territories from their metropole — a choropleth must not paint a territory
  with data that belongs 7000 km away. France keeps only the metropole and
  Corsica; French Guiana renders as its own (data-less) unit.


## 0.3.0 — 2026-08-04

### Added

- **Zoomable Atlas with instrument locations** — country outlines now clearly
  visible; scroll-to-zoom toward the cursor, drag-to-pan, double-click or ⤢ to
  reset (+/− buttons too). The 66 instrument locations (corresponding-author
  affiliation cities, geocoded once via OpenStreetMap Nominatim and bundled —
  no network at runtime) are plotted as dots sized by record count; hover for
  the instruments there, click to open them in the Library with the city
  pre-filled in search.
- **Navigation history** — ‹ › toolbar buttons and ⌘[ / ⌘] walk back/forward
  through every place you've been (view + selected record + active filter),
  browser-style: new navigation clears the forward stack.
- Search now also matches affiliation cities.

### Verified

- 12-assertion in-DOM self-test: dot count and click-through with search
  prefill, zoom in/reset via buttons, back/forward via buttons and keyboard.


## 0.2.0 — 2026-08-04

### Added

- **Atlas world map** — choropleth of records per corresponding country
  (Natural Earth 110m outlines bundled, no network; √ scale; violet sequential
  ramp kept deliberately outside the categorical geometry palette). Hover a
  country for its instrument families; click to open its records in the
  Library. Count bars remain below the map.
- **Technical tooltips** — hover tooltips now carry the physics: IR band names
  (NIR / SWIR / MWIR / LWIR / FIR), the Wien-displacement peak for the
  instrument's temperature range (λ_max = 2898 µm·K / T) with an *in band ✓ /
  outside band ✗* verdict against its spectral range, optional wavenumbers
  (cm⁻¹, FTIR convention), detection methods and temperature metrology.
- **Settings** (⌘,) — theme override (system/light/dark), temperature unit
  (K/°C, applied everywhere including fingerprint axes), wavenumbers, Wien
  check, tooltip verbosity, fingerprint corpus-shadow, and view-on-launch.
  Stored locally, applied immediately.

### Verified

- 14-assertion in-DOM self-test: map rendering, country click-through to
  Library, tooltip physics content, Celsius relabeling, settings persistence,
  theme stamping, wavenumber toggle.


## 0.1.0 — 2026-08-04

First release: the read-only reader (Phase 1 of the design in
`DESIGN_PROPOSAL.md`).

### Added

- **Library** — searchable, faceted list of all 139 records with per-row λ/T
  micro-previews against the corpus width.
- **Inspector** — instrument fingerprint (capability spans over corpus-coverage
  shadow + geometry glyph), bibliography, citation freshness tag, raw →
  normalized method chips, clickable in-corpus cites/cited-by, append-only
  changelog, Open-paper-by-DOI.
- **Capability plane** — wavelength × temperature rectangles for the whole
  corpus, colorblind-validated geometry palette, partial records as axis
  strips, per-mark tooltips, click-to-inspect, class toggles.
- **Timeline** — instruments per year stacked by geometry, 1917–2026.
- **Atlas** — records per corresponding country.
- **Health** — live data-quality tiles (incomplete ranges, missing geometry,
  encoding damage, vocabulary size, citation edges); tiles open filtered views.
- **Vocabulary** — raw method strings grouped by collapsed key: the Phase 2
  normalization queue.
- **⌘K command palette**, ⌘1–⌘6 view switching, tooltips throughout, in-app
  Help/manual, native light/dark.
- **Dataset handling** — full dataset bundled in the app; **Open dataset…**
  points at any live checkout (repo root, `data/`, or `data/papers/`); stale
  paths fall back to the bundled copy.

### Known limitations

- Read-only: editing, changelog automation, git integration, vocabulary
  mapping, and DOI intake are Phase 2.
- Citation graph view not yet implemented (data is loaded; UI pending).
- Measurement spectra (SiC / FER / EKHI) are Phase 3.
- Unsigned build: on first launch, right-click → Open, or clear the quarantine
  flag (`xattr -dr com.apple.quarantine /Applications/Emissary.app`).
