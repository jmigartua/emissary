# Emissary — User Manual

*Version 0.7.1 · also available inside the app under **Help***

Emissary is a macOS-native reader and curation instrument for the
[radiometric-emissometers-db](https://github.com/jongablop/radiometric-emissometers-db)
dataset: published radiometric emissometer designs (1917–2026), one JSON
record per paper. The dataset's files remain the source of truth — the app never
hides them behind a private format. The counts quoted in the app (records,
instruments, repairs) are read from the loaded dataset, never written in the code.

## The two versions of the dataset

- **v1.0.0** (as released): one record per paper, seven free-text instrument
  fields, a citation graph. Emissary 0.7.0 reads a v1 folder exactly as 0.6 did.
- **v2.0.0**: the same records, with their instrument fields repaired, plus
  `instruments/` (one card per apparatus, with the papers that describe it and
  the fifteen coded variables), `vocab/families.json` (every raw word mapped to
  a family), `vocab/codebook.json` (the variables and their closed lists),
  `repairs.json` (the v1 → v2 difference, one entry per repaired field, with
  verdict and page), `places.json`, a citation graph rebuilt from the papers'
  reference lists (`graph.json`; v1's kept as `graph_v1.json`) and
  `datapackage.json` (version and counts).

The app reads the version from `datapackage.json`. The views marked (v2) need a
v2 folder; with a v1 folder they show a short note instead.

## Getting started

The app opens on the view chosen in Settings (the Library by default) with a
bundled copy of the dataset (v2.0.0). To work against a live checkout, press
**Open dataset…** in the sidebar and pick the repo folder — the repo root, its
`data/` folder, or `data/papers/` all work, v1 or v2. The choice is
remembered; if the folder disappears the app falls back to the bundled copy.

### Browser mode

The same page runs in a browser without the desktop shell: it then reads one
file, `data/bundle.json`, next to `index.html`. The bundle is written by
`python3 scripts/make_web_bundle.py <data folder> src/data/bundle.json` and has
the shape the desktop loader returns. The website demo and the self-test use
it. The bundle never carries the verbatim passages unless asked to
(`--with-quotes`, for local tests only).

## Switches (v2)

- **Values: v2 repaired | v1 as released** (sidebar). Every view — Library,
  inspector, plane, timeline, atlas, vocabulary — uses, for each record, either
  the repaired values or the values of v1.0.0 for the repaired fields. It makes
  the repairs auditable one by one.
- **Scope** (sidebar chips): *in scope*, *marginal*, *out of scope*. Out of scope
  is hidden by default but always counted (the Library line says how many are
  hidden). The Instruments list keeps every card and marks its scope.
- **Count: records | instruments** (plane, timeline, atlas). With v2 the
  instruments are the cards; with v1 they are the 0.6 lineage guess (a record
  citing an earlier one from the same city).

## First pass

The repairs, the instrument cards and the coding of the fifteen variables come
from a first, assisted reading of every paper. Validators checked them (every
passage found in its text), but **no second human reader has verified them
yet**. The app says so wherever it shows them (*first pass, not yet verified by
a second reader*; *verified by: not yet* on each card). The line changes when a
second reader has checked an instrument.

## Instruments (v2)

The list of instrument cards: name, institution, city and country, lab type,
the years of its papers, the number of records and the lineage state —
*confirmed* (several papers, the same apparatus by evidence), *probable* or
*single* (one paper). Search by name, institution, city, country or lab type;
sort by first year, records or name. Out-of-scope cards stay in the list,
dimmed and marked.

The card (right panel):

1. **Header** — lab type, country, years; institution, city, lineage, scope.
2. **Records** — the papers on a small year line, coloured by role (blue first
   description, ember upgrade, green application), and listed below; click one
   to open it in the Library. The lineage references follow.
3. **Hardware** — detectors, reference type, signal recovery, materials
   measured, domain, each with its page.
4. **The fifteen variables** V01–V15 — names and questions from the codebook
   (hover a name for the question), the value and its page, and the coder's
   note. V06 (stated uncertainty) reads as U, relative (%) or absolute, k,
   wavelength and temperature; V11 as largest dimension, spot and shape.
5. **Coded on / coder / verified by.**
6. **Show passages** — present only when the loaded folder carries the private
   `evidence-quotes.json`; it opens the verbatim passage under each value.

## The Library

- **Rows.** Each record shows first-author + year, venue, title, and two
  micro-bars: the instrument's spectral span (top, log scale) and temperature
  span (bottom), drawn against the corpus width (with v2 the limits come from
  the data, with v1 they are 0.15–1200 µm and 0–3100 K as before). The colored
  dot is the measurement geometry; a dashed ring means the paper doesn't state
  it. A small **ember ring** before the label marks a record with values repaired
  in v2 (filled while the v1 values are shown); *marginal* / *out of scope* tags
  follow the label.
- **Search** matches title, authors, venue, methods, country and city.
- **Facets** (sidebar): geometry, family and scope chips are additive toggles.
  With v2 the families are the review's six (FT-IR, array or fibre
  spectrometer, scanning or filter spectrometer, camera, pyrometer or
  radiometer, other or unspecified), mapped from the raw words by
  `vocab/families.json`; with v1 the six 0.6 families.
- **Sort** by year, citations, or author.

## The Inspector (right panel)

The whole record in one column:

1. **Fingerprint** — both capability spans plotted over a gray *corpus-coverage
   shadow*, plus a geometry glyph: single arrow = normal, fan = directional,
   dome = hemispherical. A temperature given only as a bound is a point.
2. **Scope** (v2) — the judgement and its reason; *duplicate of* links a
   duplicate record to its original.
3. **Ranges, bibliography, citations** — Scopus total with a freshness tag.
   *Stale* means the count was last refreshed before the record's own last edit.
4. **Open paper ↗** — opens `https://doi.org/<doi>` in your browser.
5. **Instrument** (v2) — the card this record belongs to (click to open it), the
   record's role and the instrument's other papers.
6. **Repaired in v2** — each repaired field with its v1 and v2 values (the one
   in use is darker), the verdict (*corrected* or *incomplete*), the page and,
   when the folder carries it, the passage.
7. **Methods, raw → family** — dashed chips are the strings exactly as
   published; the solid chip is the family. With v2, hover a raw chip for its
   family, and the paper's own hardware block and coding state follow.
8. **In-corpus citations** — cites / cited-by chips that jump to those records.
9. **Instrument lineage** (v1 only) — the 0.6 same-city guess.
10. **History** — the record's append-only changelog.

## Capability plane

Every record (or instrument) as a rectangle in wavelength × temperature space,
colored by geometry. Records missing one range are drawn as strips along the
matching axis; the top-right caption counts every group — nothing is silently
dropped. *Count: instruments* draws one rectangle per instrument, the envelope of
its papers' ranges; click it to open the card (v2). Toggle classes in the legend.

## Timeline · Atlas

One column per year stacked by geometry, counting records or instruments (an
instrument sits at the year of its first paper). The Atlas is a world map —
countries shaded by records or instruments per corresponding country (√ scale),
bundled Natural Earth outlines, no network needed. Locations (affiliation
cities; with v2 from `places.json`) are plotted as dots sized by record count:
hover a dot for the list, click it to open the records in the Library. Scroll
to zoom toward the cursor, drag to pan, double-click (or ⤢) to reset. The
count bars below read *instruments / records* or *records / instruments*.

## Layers (v2)

For thirteen of the fifteen variables (V01–V05, V07–V10, V12–V15; V06 and V11
are numbers, shown on the cards) a stacked bar gives the share of instruments in
each value, in the codebook's order, with counts and percentages; *none* /
*not stated* values are grey. The unit is the instrument, coded once on its most
complete paper, and the pool is the coded instruments whose scope is shown.
Filter by era (the year of the instrument's first paper: before 1990, 1990–1999,
2000–2009, 2010–2019, 2020 onward), country and lab type. Click a segment (or a
legend entry) to list the instruments behind it; click one to open its card.

## Repairs (v2)

The v1 → v2 difference as a file, made readable: a table of field repairs by
field and verdict (click a count to filter, or use the two selectors), then one
row per repair — the record (click to open it), the field, the verdict, the
page, the v1 and v2 values and, when present, the passage. The location and
record repairs (a corrected city or country, a duplicate record) follow.

## Health

With v2: records, instruments (with several records, confirmed / probable
lineages), citation links of v2 and of v1, repaired fields (opens Repairs),
scope counts, records without a place on the map (listed below the tiles and
clickable), the coding state (instruments coded, verified by a second reader)
and the loader's warnings (a file that could not be read is reported, never
fatal). With v1: the 0.6 tiles (incomplete ranges, missing geometry,
encoding-damaged names, vocabulary size, citation edges, the instrument bounds).
Clickable tiles open the records behind them as a filtered Library view; dismiss
with the ✕ chip in the sidebar.

## Vocabulary

With v2: every raw word of the detection, heating (temperature control) and
thermometry (temperature measurement) fields, mapped to its family, with the
number of records using it under the current values (v2 or v1). Words marked ?
are provisional; *artefact* marks a fragment of a comma-split string. With v1:
the raw strings grouped by collapsed key, so "electic heater" sits beside
"electric heater".

## Keyboard

| Keys | Action |
|---|---|
| ⌘K | Command palette — jump to any record, instrument or view |
| ⌘1 … ⌘9 | Instruments · Library · Plane · Timeline · Atlas · Layers · Repairs · Health · Vocabulary |
| ⌘, | Settings |
| ⌘[ / ⌘] | Back / forward through navigation history |
| ↑ ↓ ⏎ / Esc | Navigate / close the palette |

## Navigation history

Everywhere you go — a view, a record, an instrument, a filtered Health
drill-down — is a place. The ‹ › toolbar buttons (or ⌘[ / ⌘]) walk back and
forward through those places, exactly like a browser: going somewhere new clears
the forward stack.

## Settings (⌘,)

Theme (system / light / dark), sidebar (icons / labels / both), temperature unit
(Kelvin / Celsius), wavenumbers (cm⁻¹), the Wien-peak check, tooltip verbosity,
the fingerprint corpus-shadow, and the view that opens on launch. Stored
locally; applied immediately.

## Tooltip physics

Hover tooltips name the covered IR bands (NIR 0.7–1.4 µm, SWIR 1.4–3 µm, MWIR
3–8 µm, LWIR 8–15 µm, FIR beyond), and state the blackbody emission peak for
the instrument's temperature range via Wien's displacement law
(λ_max = 2898 µm·K / T) together with whether that peak falls inside the
instrument's spectral band — a one-glance sanity check of the design.

## Records are not instruments

The dataset's unit is the *publication* — a new instrument **or a substantial
modification of an existing one**. One emissometer can therefore appear as
several records (the HAIRL at UPV/EHU Leioa: 2006 instrument paper + 2020
uncertainty-budget update). With v2 the instrument cards settle this with
evidence: each record carries its `instrument_key`, and the cards list their
papers with roles. With v1 the app falls back to the 0.6 guess (same
affiliation city + in-corpus citation, and a research-group tier of shared
authors), shown in the inspector's *Instrument lineage* and in Health.

## Data semantics worth knowing

- **Geometry**: `normal` (single angle near 0°), `directional`
  (angle-scanning), `hemispherical` (integrated). Unspecified = the paper
  doesn't say.
- **Spectral = no** means a *total* (wavelength-integrated) measurement — such
  records legitimately have no spectral range.
- Raw method strings are never destroyed or corrected in place; the families
  are a mapping layered on top (`vocab/families.json` in v2).
- A repair's verdict is *corrected* (v1's value was wrong) or *incomplete* (v1's
  value was right but partial); the page is the paper's printed page.

## Self-test

`NODE_PATH=<node_modules with playwright> node tests/selftest.mjs` builds the
browser bundle, serves `src/`, and checks every view with the bundled v2
dataset and with the v1 fixture at the app's two window sizes (no console
errors, nothing scrolling sideways, counts against the data, the switches).
It saves a screenshot of every view under `tests/shots/` and removes
`src/data/` when done.
