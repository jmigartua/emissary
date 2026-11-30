/* Emissary — frontend. Plain ES module, no framework.
   Data flows one way: dataset → compact() → state → render*().
   The dataset comes from Rust `load_dataset` in the desktop app, or from data/bundle.json in a browser
   (website demo, headless tests); both have the same shape. v1 folders (papers + graph) read as in 0.6;
   v2 folders add instruments, vocabularies, the codebook, repairs and places, and the views use them. */

const APP_VERSION = "0.7.0"; // shown in browser mode only; the desktop app asks Tauri for its version
const T = window.__TAURI__ ?? null;
const invoke = T?.core?.invoke;

const DIRS = [
  { k: "normal",        lbl: "Normal",        v: "--c-nor" },
  { k: "directional",   lbl: "Directional",   v: "--c-dir" },
  { k: "hemispherical", lbl: "Hemispherical", v: "--c-hem" },
  { k: null,            lbl: "Unspecified",   v: "--c-uns" },
];
const FAMS_V1 = ["FTIR", "Monochromator", "Radiometer", "IR camera", "Fiber-optic", "Other"];
let FAMS = FAMS_V1.slice();      // v2: the review families, from ds.families.precedence.detection
const SCOPES = ["in scope", "marginal", "out of scope"];
const css = v => getComputedStyle(document.documentElement).getPropertyValue(v).trim();
const dirColor = d => css((DIRS.find(x => x.k === d) || DIRS[3]).v);
const esc = s => String(s ?? "").replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const $ = id => document.getElementById(id);
const plural = (n, w) => `${n} ${w}${n === 1 ? "" : "s"}`;

// scales shared by fingerprint, list sparks and the plane; v1 keeps the 0.6 limits, v2 takes them from the data
const V1_AXES = [0.15, 1200, 0, 3100];
let [LMIN, LMAX, TMIN, TMAX] = V1_AXES;
const lx = (v, w) => (Math.log10(v) - Math.log10(LMIN)) / (Math.log10(LMAX) - Math.log10(LMIN)) * w;
const ty = (v, h) => h - (v - TMIN) / (TMAX - TMIN) * h;
const LTICKS = [0.1, 0.2, 0.5, 1, 2, 5, 10, 20, 50, 100, 200, 500, 1000, 2000, 5000];
const inL = v => v >= LMIN && v <= LMAX, inT = v => v > TMIN && v <= TMAX;
const tSteps = step => { const out = []; for (let v = Math.ceil((TMIN + 1) / step) * step; v <= TMAX; v += step) out.push(v); return out; };

function famOf(det) {
  const s = det.join(" ").toLowerCase();
  if (/ftir|bruker|nicolet|jasco|bomem|vertex|invenio|is50|ifs/.test(s)) return "FTIR";
  if (/camera/.test(s)) return "IR camera";
  if (/fiber|nirquest|ocean/.test(s)) return "Fiber-optic";
  if (/monochromator|grating|scanning spectrometer|prism/.test(s)) return "Monochromator";
  if (/pyrometer|radiometer|thermopile|photodiode|golay|cell/.test(s)) return "Radiometer";
  return "Other";
}
// v2: each raw token maps to a review family (vocab/families.json); a record takes the family of highest precedence
function famV2(det) {
  const map = DS?.families?.detection || {};
  let best = -1;
  det.forEach(t => { const r = FAMS.indexOf(map[t]); if (r >= 0 && (best < 0 || r < best)) best = r; });
  return best < 0 ? FAMS[FAMS.length - 1] : FAMS[best];
}

// BibTeX escapes leak into some source strings ("Ballestr{\\'\\i}n") — normalize to unicode.
const TEX_ACC = { "'": "́", "`": "̀", '"': "̈", "^": "̂", "~": "̃", "v": "̌", "c": "̧", "=": "̄", ".": "̇", "u": "̆", "H": "̋" };
function deTex(s) {
  if (s == null || !/[\\{}]/.test(s)) return s;
  s = String(s)
    .replace(/\\([`'^"~=.uvHc])\s*\{?\\?([a-zA-Z])\}?/g, (m, acc, ch) => (ch + (TEX_ACC[acc] || "")).normalize("NFC"))
    .replace(/\\i\b/g, "i").replace(/\\ss\b/g, "ß").replace(/\\ae\b/g, "æ").replace(/\\o\b/g, "ø").replace(/\\l\b/g, "ł");
  return s.replace(/[{}]/g, "");
}

// the seven instrument fields, their short keys in a compact record, and how they read
const FIELD_KEYS = {
  detection_method: "det", spectral: "sp", spectral_range_um: "sr", direction: "d",
  temperature_measurement_method: "tm", temperature_control_method: "tc", temperature_range_K: "tr",
};
const FIELD_LBL = {
  detection_method: "detection", spectral: "spectral", spectral_range_um: "λ range, µm", direction: "geometry",
  temperature_measurement_method: "T measurement", temperature_control_method: "T control (heating)", temperature_range_K: "T range, K",
};
function normVal(k, v) {
  if (k === "det" || k === "tm" || k === "tc") return Array.isArray(v) ? v.map(String) : v == null ? [] : [String(v)];
  if (k === "sr" || k === "tr") return Array.isArray(v) ? [v[0] ?? null, v[1] ?? null] : [null, null];
  return v ?? null;
}
const valsFrom = i => Object.fromEntries(Object.entries(FIELD_KEYS).map(([f, k]) => [k, normVal(k, i[f])]));
function fmtVal(field, v) {
  const k = FIELD_KEYS[field] || field;
  if (k === "sr" || k === "tr") { const [a, b] = normVal(k, v); return a == null && b == null ? "—" : `${a ?? "?"}–${b ?? "?"}`; }
  if (Array.isArray(v)) return v.length ? v.join("; ") : "—";
  if (v === true) return "yes"; if (v === false) return "no";
  return v == null || v === "" ? "—" : String(v);
}
function setVals(p, v) {
  p.det = v.det; p.sp = v.sp; p.d = v.d; p.tm = v.tm; p.tc = v.tc;
  p.l0 = v.sr[0]; p.l1 = v.sr[1]; p.t0 = v.tr[0]; p.t1 = v.tr[1];
  p.fam = V2 ? famV2(p.det) : famOf(p.det);
}

function compact(rec) {
  const b = rec.bibliographic || {}, i = rec.instrument || {}, c = rec.citations || {}, loc = rec.location || {};
  const auRaw = b.authors || [];
  const nameDamage = auRaw.some(a => /\S\?|\?\S/.test(a) || /\{\\/.test(a) || /\\$/.test(a));
  const au = auRaw.map(deTex);
  const first = au[0] ? (au[0].includes(",") ? au[0].split(",")[0].trim() : au[0].trim().split(/\s+/).pop()) : "?";
  const affs = loc.affiliations || [];
  let city = null;
  for (const af of affs) if (af.author_position === "corresponding" && af.city) { city = af.city; break; }
  if (!city && affs[0]) city = affs[0].city || null;
  const p = {
    id: rec.id, doi: b.doi || null, t: deTex(b.title) || "(untitled)", y: b.year ?? null, v: deTex(b.venue) || "",
    a: au, lbl: `${first} ${b.year ?? ""}`.trim(), cc: loc.corresponding_country || null, city,
    cit: c.total ?? null, citU: c.total_updated || null,
    cin: c.cites || [], cout: c.cited_by || [],
    chg: rec.meta?.changelog || [], metaU: rec.meta?.updated || null,
    dmg: nameDamage,
    // v2 blocks (absent in v1)
    ik: rec.instrument_key || null, scope: rec.scope?.value || null, scopeWhy: rec.scope?.reason || "",
    dup: rec.duplicate_of || null, ext: rec.instrument_ext || null, coding: rec.coding || null, ev: rec.evidence || {},
    rep: [], nchg: 0,
  };
  p.V2 = valsFrom(i); p.V1 = p.V2;
  return p;
}

// ---------------- state ----------------
let DS = null;         // the dataset as loaded
let V2 = false;        // ds.version starts with "2"
let Q = null;          // verbatim passages, only when a private folder carries them
let P = [];            // compact papers
let byId = new Map();
let I = [];            // v2 instruments
let byKey = new Map();
let PLACES = [];       // v1: window.PLACES; v2: ds.places
let GRAPH = null;
let DEN = null;        // corpus density bins
const state = {
  q: "", sort: "year-desc", view: "library", sel: null, special: null, ccFilter: null,
  dirs: new Set(DIRS.map(d => d.k)), fams: new Set(FAMS),
  planeDirs: new Set(DIRS.map(d => d.k)),
  // 0.7
  vals: "v2",                                   // v2 repaired | v1 as released
  scopes: new Set(["in scope", "marginal"]),    // out of scope hidden but countable
  unit: { plane: "records", timeline: "records", atlas: "instruments" },
  inst: null, iq: "", isort: "year-asc", showQ: false,
  lf: { era: "all", cc: "", lab: "" }, lsel: null,
  rf: { field: "", verdict: "" },
};
const inScope = p => !V2 || !p.scope || state.scopes.has(p.scope);
const visible = () => P.filter(inScope);

// ---------------- settings ----------------
const DEFAULTS = {
  theme: "system",        // system | light | dark
  tempUnit: "K",          // K | C
  wavenumber: false,      // show cm⁻¹ alongside µm
  wien: true,             // Wien displacement check in tooltips
  shadow: true,           // corpus-coverage shadow in fingerprints
  verboseTips: true,      // technical detail in tooltips
  sidebarMode: "both",    // both | icons | labels
  defaultView: "library",
};
let stored = {};
try { stored = JSON.parse(localStorage.getItem("emissary.settings") || "{}"); } catch { stored = {}; }
const SETTINGS = { ...DEFAULTS, ...stored };
function saveSettings() { try { localStorage.setItem("emissary.settings", JSON.stringify(SETTINGS)); } catch { /* private window */ } }
function applyTheme() {
  const r = document.documentElement;
  if (SETTINGS.theme === "system") r.removeAttribute("data-theme");
  else r.setAttribute("data-theme", SETTINGS.theme);
  const sb = document.querySelector(".sidebar");
  if (sb) sb.className = "sidebar" + (SETTINGS.sidebarMode === "icons" ? " m-icons" : SETTINGS.sidebarMode === "labels" ? " m-labels" : "");
}
const isDark = () =>
  (document.documentElement.getAttribute("data-theme") || (matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light")) === "dark";

// ---------------- physics helpers ----------------
const IR_BANDS = [[0.001, 0.38, "UV"], [0.38, 0.7, "VIS"], [0.7, 1.4, "NIR"], [1.4, 3, "SWIR"], [3, 8, "MWIR"], [8, 15, "LWIR"], [15, 1e6, "FIR"]];
function bandName(l0, l1) {
  const hit = IR_BANDS.filter(([a, b]) => l1 > a && l0 < b).map(([, , n]) => n);
  return hit.length ? (hit.length > 1 ? hit[0] + "–" + hit[hit.length - 1] : hit[0]) : "";
}
const kToC = k => k - 273.15;
function fmtT1(k) {
  return SETTINGS.tempUnit === "C" ? `${Math.round(kToC(k))} °C` : `${k} K`;
}
function fmtTRange(t0, t1) {
  return SETTINGS.tempUnit === "C"
    ? `${Math.round(kToC(t0))}–${Math.round(kToC(t1))} °C`
    : `${t0}–${t1} K`;
}
const wienPeak = tK => 2897.77 / tK; // µm — Wien displacement law λ_max = b/T
function wienNote(p) {
  if (p.t0 == null || p.t1 == null) return "";
  const pk1 = wienPeak(p.t1), pk2 = wienPeak(p.t0); // hotter → shorter λ
  const s = `Wien peak ${pk1.toFixed(1)}–${pk2.toFixed(1)} µm`;
  if (p.l0 == null || p.l1 == null) return s;
  const inBand = pk1 <= p.l1 && pk2 >= p.l0;
  return s + (inBand ? " · in band ✓" : " · outside band ✗");
}
const wn = um => Math.round(10000 / um); // wavenumber cm⁻¹
function fmtLambda(p) {
  if (p.l0 == null || p.l1 == null) return p.sp === false ? "total (non-spectral)" : "λ not reported";
  let s = `λ ${p.l0}–${p.l1} µm`;
  const b = bandName(p.l0, p.l1);
  if (b) s += ` (${b})`;
  if (SETTINGS.wavenumber) s += ` · ${wn(p.l1)}–${wn(p.l0)} cm⁻¹`;
  return s;
}
function fmtTemp(p) {
  if (p.t0 == null && p.t1 != null) return `T up to ${fmtT1(p.t1)}`;
  if (p.t0 != null && p.t1 == null) return `T from ${fmtT1(p.t0)}`;
  if (p.t0 == null || p.t1 == null) return "T not reported";
  return `T ${fmtTRange(p.t0, p.t1)}`;
}

function matches(p) {
  if (!inScope(p)) return false;
  if (!state.dirs.has(p.d)) return false;
  if (!state.fams.has(p.fam)) return false;
  if (state.special === "nogeom" && p.d !== null) return false;
  if (state.special === "incomplete" && p.l0 != null && p.t0 != null) return false;
  if (state.special === "mojibake" && !p.dmg) return false;
  if (state.special === "update" && !((p.upd || []).length || (p.updBy || []).length)) return false;
  if (state.special === "noplace" && p.placed) return false;
  if (state.special === "repaired" && !p.rep.length) return false;
  if (state.ccFilter && p.cc !== state.ccFilter) return false;
  if (state.q) {
    const h = (p.t + " " + p.lbl + " " + p.v + " " + p.a.join(" ") + " " + p.det.join(" ") + " " + (p.cc || "") + " " + (p.city || "")).toLowerCase();
    if (!h.includes(state.q)) return false;
  }
  return true;
}
const sorted = list => list.slice().sort((a, b) =>
  state.sort === "year-desc" ? (b.y || 0) - (a.y || 0) :
  state.sort === "year-asc"  ? (a.y || 0) - (b.y || 0) :
  state.sort === "cit-desc"  ? (b.cit || 0) - (a.cit || 0) :
  a.lbl.localeCompare(b.lbl));

// ---------------- instrument lineage (v1 only) ----------------
// Records are PUBLICATIONS, not instruments (per the dataset README: new
// instruments OR substantial modifications). Conservative same-instrument
// signal: cites an earlier in-corpus record from the same affiliation city.
// v2 retires this guess: the instrument of a record is its instrument_key.
let LINEAGE = { clusters: 0, members: 0, instruments: 0, groups: 0 };
function ufFind(par, x) { while (par.get(x) !== x) { par.set(x, par.get(par.get(x))); x = par.get(x); } return x; }
function computeLineage() {
  P.forEach(p => {
    p.upd = []; p.updBy = [];
    p.sn = new Set(p.a.map(a => a.trim().split(/\s+/).pop().toLowerCase()).filter(Boolean));
  });
  P.forEach(p => {
    if (!p.city || !p.y) return;
    p.cin.forEach(id => {
      const q = byId.get(id);
      if (q && q.city === p.city && q.y && q.y < p.y) { p.upd.push(id); q.updBy.push(p.id); }
    });
  });
  // Tier 1 — confirmed lineage: same city + in-corpus citation (collapse to instruments)
  const parL = new Map(); P.forEach(p => parL.set(p.id, p.id));
  P.forEach(p => p.upd.forEach(id => parL.set(ufFind(parL, p.id), ufFind(parL, id))));
  // Tier 2 — research group: lineage edges + same city with ≥2 shared author surnames
  const parG = new Map(); P.forEach(p => parG.set(p.id, p.id));
  P.forEach(p => p.upd.forEach(id => parG.set(ufFind(parG, p.id), ufFind(parG, id))));
  const byCity = new Map();
  P.forEach(p => { if (p.city) { if (!byCity.has(p.city)) byCity.set(p.city, []); byCity.get(p.city).push(p); } });
  byCity.forEach(list => {
    for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) {
      let shared = 0;
      list[i].sn.forEach(n => { if (list[j].sn.has(n)) shared++; });
      if (shared >= 2) parG.set(ufFind(parG, list[i].id), ufFind(parG, list[j].id));
    }
  });
  P.forEach(p => { p.lin = ufFind(parL, p.id); p.grp = ufFind(parG, p.id); });
  const members = P.filter(p => p.upd.length || p.updBy.length);
  LINEAGE = {
    clusters: new Set(members.map(p => p.lin)).size, members: members.length,
    instruments: new Set(P.map(p => p.lin)).size,
    groups: new Set(P.map(p => p.grp)).size,
  };
}
const nInstruments = list => new Set(list.map(p => p.lin)).size;
const nGroups = list => new Set(list.map(p => p.grp)).size;

// ---------------- v2: instruments, repairs, places ----------------
const SCOPE_RANK = s => { const i = SCOPES.indexOf(s); return i < 0 ? SCOPES.length : i; };
const scopeCls = s => s === "in scope" ? "sc-in" : s === "marginal" ? "sc-marginal" : "sc-out";
const shortName = n => { const s = String(n || "").split(/\s[(—]|,\s/)[0].trim(); return s.length > 48 ? s.slice(0, 46) + "…" : s; };
const isCoded = x => Object.keys(x.layers || {}).length > 0;
function computeInstruments() {
  I = (DS.instruments || []).map(o => {
    const recs = (o.records || []).filter(r => byId.has(r.id)).slice().sort((a, b) => (a.year || 0) - (b.year || 0));
    const years = recs.map(r => r.year ?? byId.get(r.id)?.y).filter(Number.isFinite);
    const scopes = Object.values(o.scope || {}).length ? Object.values(o.scope) : recs.map(r => byId.get(r.id)?.scope).filter(Boolean);
    return {
      key: o.instrument_key, name: o.name || o.instrument_key, inst: o.institution || "", city: o.city || "", cc: o.country || "",
      lab: o.lab_type || "", recs, y0: years.length ? Math.min(...years) : null, y1: years.length ? Math.max(...years) : null,
      lin: o.lineage?.state || (recs.length > 1 ? "probable" : "single"), lineage: o.lineage || {},
      hw: o.hardware || {}, layers: o.layers || {}, coding: o.coding || {},
      scope: scopes.length ? scopes.slice().sort((a, b) => SCOPE_RANK(a) - SCOPE_RANK(b))[0] : null,
    };
  }).filter(x => x.key);
  byKey = new Map(I.map(x => [x.key, x]));
  P.forEach(p => { p.upd = []; p.updBy = []; p.lin = p.ik || p.id; p.grp = p.lin; });
  I.forEach(x => {
    const rs = x.recs.map(r => byId.get(r.id));
    rs.forEach(p => rs.forEach(q => {
      if (q === p || !p.y || !q.y) return;
      if (q.y < p.y) p.upd.push(q.id); else if (q.y > p.y) p.updBy.push(q.id);
    }));
  });
  const members = P.filter(p => p.upd.length || p.updBy.length);
  LINEAGE = { clusters: I.filter(x => x.recs.length > 1).length, members: members.length, instruments: I.length, groups: I.length };
}
function attachRepairs() {
  P.forEach(p => { p.rep = []; p.V1 = { ...p.V2 }; });
  const same = (k, a, b) => JSON.stringify(normVal(k, a)) === JSON.stringify(normVal(k, b));
  (DS.repairs?.fields || []).forEach(r => {
    const p = byId.get(r.record), k = FIELD_KEYS[r.field];
    if (!p || !k) return;
    p.V1[k] = normVal(k, r.v1);
    p.rep.push({ ...r, changed: !same(k, r.v1, r.v2) });
  });
  // a field with evidence.v1 but no entry in repairs.json still switches
  P.forEach(p => Object.entries(p.ev).forEach(([f, e]) => {
    const fld = f.replace(/^instrument\./, ""), k = FIELD_KEYS[fld];
    if (!f.startsWith("instrument.") || !k || !e || !("v1" in e) || p.rep.some(r => r.field === fld)) return;
    p.V1[k] = normVal(k, e.v1);
    p.rep.push({ record: p.id, field: fld, verdict: e.verdict, page: e.page ?? null, v1: e.v1, v2: p.V2[k], changed: !same(k, e.v1, p.V2[k]) });
  }));
  P.forEach(p => { p.nchg = p.rep.filter(r => r.changed).length; });
}
function applyVals() { P.forEach(p => setVals(p, V2 && state.vals === "v1" ? p.V1 : p.V2)); }
function computePlaces() {
  if (V2 && Array.isArray(DS.places?.places)) {
    PLACES = DS.places.places.map(pl => {
      const ids = (pl.records || []).filter(id => byId.has(id));
      return { c: pl.city, i: pl.country, la: pl.lat, lo: pl.lon, ids, n: ids.length };
    }).filter(pl => pl.n && Number.isFinite(pl.la) && Number.isFinite(pl.lo));
  } else PLACES = window.PLACES || [];
  const placed = new Set(PLACES.flatMap(pl => pl.ids));
  P.forEach(p => { p.placed = placed.has(p.id); });
}
function computeAxes() {
  if (!V2) { [LMIN, LMAX, TMIN, TMAX] = V1_AXES; return; }
  const ls = [], ts = [];
  P.forEach(p => [p.V1, p.V2].forEach(v => {
    v.sr.forEach(x => { if (x != null && x > 0) ls.push(x); });
    v.tr.forEach(x => { if (x != null) ts.push(x); });
  }));
  if (ls.length) {
    const a = Math.log10(Math.min(...ls)), b = Math.log10(Math.max(...ls)), m = Math.max(0.06 * (b - a), 0.05);
    LMIN = 10 ** (a - m); LMAX = 10 ** (b + m);
  }
  if (ts.length) {
    const a = Math.min(...ts), b = Math.max(...ts), m = 0.04 * ((b - a) || 100);
    TMIN = Math.max(0, Math.floor((a - m) / 100) * 100); TMAX = Math.ceil((b + m) / 100) * 100;
  }
}
const quote = key => (Q && typeof Q[key] === "string" && Q[key].trim()) ? Q[key] : null;
const passage = key => { const s = quote(key); return s ? `<blockquote class="passage">${esc(s)}</blockquote>` : ""; };
const pageTxt = pg => pg == null || pg === "" ? "p. —" : `p. ${esc(pg)}`;
const yearSpan = list => { const ys = list.map(p => p.y).filter(Boolean); return ys.length ? `${Math.min(...ys)}–${Math.max(...ys)}` : "—"; };

// ---------------- densities / fingerprint ----------------
function computeDensities() {
  const NB = 60, lb = new Array(NB).fill(0), tb = new Array(NB).fill(0);
  P.forEach(p => {
    if (p.l0 != null && p.l1 != null) for (let i = 0; i < NB; i++) {
      const v = Math.pow(10, Math.log10(LMIN) + (i + .5) / NB * (Math.log10(LMAX) - Math.log10(LMIN)));
      if (v >= p.l0 && v <= p.l1) lb[i]++;
    }
    if (p.t0 != null && p.t1 != null) for (let i = 0; i < NB; i++) {
      const v = TMIN + (i + .5) / NB * (TMAX - TMIN);
      if (v >= p.t0 && v <= p.t1) tb[i]++;
    }
  });
  DEN = { lb, tb, max: Math.max(...lb, ...tb, 1) };
}

function dirGlyph(d, x, y, s, c) {
  if (d === "normal") return `<g transform="translate(${x},${y})"><line x1="0" y1="${s}" x2="0" y2="${-s * .2}" stroke="${c}" stroke-width="2"/><path d="M-3.5 ${-s * .2 + 4} L0 ${-s * .2} L3.5 ${-s * .2 + 4}" fill="none" stroke="${c}" stroke-width="2"/><line x1="${-s}" y1="${s}" x2="${s}" y2="${s}" stroke="${c}" stroke-width="2" opacity=".45"/></g>`;
  if (d === "directional") return `<g transform="translate(${x},${y})">${[-40, -20, 0, 20, 40].map(a => `<line x1="0" y1="${s}" x2="${(Math.sin(a * Math.PI / 180) * s * 1.15).toFixed(1)}" y2="${(s - Math.cos(a * Math.PI / 180) * s * 1.15).toFixed(1)}" stroke="${c}" stroke-width="1.6"/>`).join("")}<line x1="${-s}" y1="${s}" x2="${s}" y2="${s}" stroke="${c}" stroke-width="2" opacity=".45"/></g>`;
  if (d === "hemispherical") return `<g transform="translate(${x},${y})"><path d="M${-s} ${s} A ${s} ${s} 0 0 1 ${s} ${s}" fill="${c}" opacity=".25" stroke="${c}" stroke-width="1.6"/><line x1="${-s}" y1="${s}" x2="${s}" y2="${s}" stroke="${c}" stroke-width="2" opacity=".45"/></g>`;
  return `<g transform="translate(${x},${y})"><circle r="${(s * .55).toFixed(1)}" cy="${(s * .4).toFixed(1)}" fill="none" stroke="${c}" stroke-width="1.6" stroke-dasharray="3 3"/></g>`;
}

// the two end labels of a span, merged into one when they would collide, kept inside the axis
function spanLabels(a, b, va, vb, y, c, lo, hi) {
  const st = `style="fill:${c};font-weight:600"`;
  const one = (x, t) => {
    const w = String(t).length * 5.6;
    const anchor = x + w / 2 > hi + 8 ? "end" : x - w / 2 < lo - 8 ? "start" : "middle";
    return `<text x="${x.toFixed(1)}" y="${y}" text-anchor="${anchor}" ${st}>${esc(t)}</text>`;
  };
  if (va == null) return one(b, vb);
  const need = (String(va).length + String(vb).length) * 2.8 + 8;
  if (b - a < need) return one((a + b) / 2, `${va}–${vb}`);
  return one(a, va) + one(b, vb);
}
function fingerprintSVG(p, W) {
  const AX = W - 160, X0 = 96, rowL = 34, rowT = 78, H = 112;
  const den = (bins, y) => !SETTINGS.shadow ? "" : bins.map((n, i) => {
    const x0 = i / bins.length * AX, x1 = (i + 1) / bins.length * AX;
    return `<rect class="ctx" x="${(X0 + x0).toFixed(1)}" y="${y - 9}" width="${Math.max(x1 - x0, .5).toFixed(1)}" height="18" opacity="${(.05 + .25 * n / DEN.max).toFixed(2)}"/>`;
  }).join("");
  const c = dirColor(p.d);
  const tx = v => X0 + (v - TMIN) / (TMAX - TMIN) * AX;
  let s = `<svg class="fp" viewBox="0 0 ${W} ${H}" role="img" aria-label="Instrument fingerprint">`;
  s += `<text x="0" y="${rowL + 3}">λ  µm</text>` + den(DEN.lb, rowL);
  s += `<line class="axline" x1="${X0}" y1="${rowL + 11}" x2="${X0 + AX}" y2="${rowL + 11}"/>`;
  [0.2, 1, 5, 20, 100, 1000].filter(inL).forEach(v => { const x = X0 + lx(v, AX); s += `<line class="axline" x1="${x.toFixed(1)}" y1="${rowL + 11}" x2="${x.toFixed(1)}" y2="${rowL + 14}"/><text x="${x.toFixed(1)}" y="${rowL + 25}" text-anchor="middle">${v}</text>`; });
  if (p.l0 != null && p.l1 != null) {
    const a = X0 + lx(Math.max(p.l0, LMIN), AX), b = X0 + lx(Math.min(p.l1, LMAX), AX);
    s += `<rect x="${a.toFixed(1)}" y="${rowL - 7}" width="${Math.max(b - a, 3).toFixed(1)}" height="14" rx="4" fill="${c}" opacity=".85"/>`;
    s += spanLabels(a, b, p.l0, p.l1, rowL - 12, c, X0, X0 + AX);
  } else s += `<text x="${X0 + 4}" y="${rowL + 3}" style="font-style:italic">not reported${p.sp === false ? " — total (non-spectral)" : ""}</text>`;
  const tval = k => SETTINGS.tempUnit === "C" ? Math.round(kToC(k)) : k;
  s += `<text x="0" y="${rowT + 3}">T  ${SETTINGS.tempUnit === "C" ? "°C" : "K"}</text>` + den(DEN.tb, rowT);
  s += `<line class="axline" x1="${X0}" y1="${rowT + 11}" x2="${X0 + AX}" y2="${rowT + 11}"/>`;
  [300, 1000, 2000, 3000].filter(inT).forEach(v => { const x = tx(v); s += `<line class="axline" x1="${x.toFixed(1)}" y1="${rowT + 11}" x2="${x.toFixed(1)}" y2="${rowT + 14}"/><text x="${x.toFixed(1)}" y="${rowT + 25}" text-anchor="middle">${tval(v)}</text>`; });
  if (p.t0 != null && p.t1 != null) {
    const a = tx(p.t0), b = tx(p.t1);
    s += `<rect x="${a.toFixed(1)}" y="${rowT - 7}" width="${Math.max(b - a, 3).toFixed(1)}" height="14" rx="4" fill="${c}" opacity=".55"/>`;
    s += spanLabels(a, b, tval(p.t0), tval(p.t1), rowT - 12, c, X0, X0 + AX);
  } else if (p.t0 != null || p.t1 != null) {
    const v = p.t0 ?? p.t1, x = tx(v);
    s += `<circle cx="${x.toFixed(1)}" cy="${rowT}" r="5" fill="${c}" opacity=".55"/>` + spanLabels(x, x, null, `${p.t0 == null ? "≤ " : "≥ "}${tval(v)}`, rowT - 12, c, X0, X0 + AX);
  } else s += `<text x="${X0 + 4}" y="${rowT + 3}" style="font-style:italic">not reported</text>`;
  s += dirGlyph(p.d, W - 42, 24, 18, c);
  s += `<text x="${W - 42}" y="72" text-anchor="middle" style="fill:${c};font-weight:600">${p.d || "unspec."}</text>`;
  return s + `</svg>`;
}

// ---------------- chips + facets ----------------
function chipEl(label, color, pressed, extra, tip) {
  const b = document.createElement("button");
  b.className = "chip"; b.setAttribute("aria-pressed", pressed);
  b.title = tip || `Toggle ${label} (${extra ?? 0} records)`;
  b.innerHTML = (color ? `<span class="dot" style="background:${color}"></span>` : "") + esc(label) +
    (extra != null ? ` <span style="font-family:var(--mono);font-size:10px">${extra}</span>` : "");
  return b;
}
function segEl(options, current, onPick, cls) {
  const s = document.createElement("div"); s.className = "seg" + (cls ? " " + cls : "");
  options.forEach(([v, lbl, tip]) => {
    const b = document.createElement("button");
    b.textContent = lbl; b.dataset.v = v; b.setAttribute("aria-pressed", v === current);
    if (tip) b.title = tip;
    b.onclick = () => onPick(v);
    s.appendChild(b);
  });
  return s;
}
function renderChips() {
  const vis = visible();
  const dc = $("dirChips"); dc.innerHTML = "";
  DIRS.forEach(d => {
    const n = vis.filter(p => p.d === d.k).length;
    const b = chipEl(d.lbl, css(d.v), state.dirs.has(d.k), n);
    b.onclick = () => { state.dirs.has(d.k) ? state.dirs.delete(d.k) : state.dirs.add(d.k); renderAll(); };
    dc.appendChild(b);
  });
  const fc = $("famChips"); fc.innerHTML = "";
  FAMS.forEach(f => {
    const n = vis.filter(p => p.fam === f).length;
    const b = chipEl(f, null, state.fams.has(f), n);
    b.onclick = () => { state.fams.has(f) ? state.fams.delete(f) : state.fams.add(f); renderAll(); };
    fc.appendChild(b);
  });
  // v2 only: scope chips and the v1 / v2 values switch
  $("v2facets").hidden = !V2;
  if (V2) {
    const sc = $("scopeChips"); sc.innerHTML = "";
    SCOPES.forEach(s => {
      const n = P.filter(p => p.scope === s).length;
      const b = chipEl(s, null, state.scopes.has(s), n, `Show or hide records judged «${s}» (${n} records)`);
      b.onclick = () => { state.scopes.has(s) ? state.scopes.delete(s) : state.scopes.add(s); renderData(); };
      sc.appendChild(b);
    });
    const vs = $("valSeg"); vs.innerHTML = "";
    vs.appendChild(segEl([["v2", "v2 repaired", "Values as repaired in the dataset v2"], ["v1", "v1 as released", "Values as released in v1.0.0, before the repairs"]],
      state.vals, v => { if (v === state.vals) return; state.vals = v; applyVals(); computeDensities(); renderData(); }, "sbseg"));
  }
  const sp = $("specialChip"); sp.innerHTML = "";
  if (state.ccFilter) {
    const b = chipEl(`✕ country: ${state.ccFilter}`, null, "true");
    b.classList.add("dismiss");
    b.onclick = () => { recordNav(); state.ccFilter = null; renderAll(); };
    sp.appendChild(b);
  }
  if (state.special) {
    const names = { nogeom: "missing geometry", incomplete: "incomplete ranges", mojibake: "encoding damage", update: V2 ? "instruments with several records" : "likely instrument updates", noplace: "without a place", repaired: "repaired in v2" };
    const b = chipEl(`✕ ${names[state.special]}`, null, "true");
    b.classList.add("dismiss");
    b.onclick = () => { recordNav(); state.special = null; renderAll(); };
    sp.appendChild(b);
  }
}

// ---------------- list ----------------
function sparkPair(p) {
  const l = p.l0 != null && p.l1 != null
    ? `<div class="spark"><i style="left:${lx(Math.max(p.l0, LMIN), 100).toFixed(1)}%;right:${(100 - lx(Math.min(p.l1, LMAX), 100)).toFixed(1)}%;background:${dirColor(p.d)}"></i></div>`
    : `<div class="spark"></div>`;
  const t = p.t0 != null && p.t1 != null
    ? `<div class="spark"><i style="left:${(100 - ty(p.t0, 100)).toFixed(1)}%;right:${ty(p.t1, 100).toFixed(1)}%;background:${dirColor(p.d)};opacity:.55"></i></div>`
    : `<div class="spark"></div>`;
  return `<div class="rspark">${l}${t}</div>`;
}
const markTitle = p => `${plural(p.nchg, "value")} repaired in v2 — showing ${state.vals === "v1" ? "the v1 values as released" : "the v2 repaired values"}`;
let LIBTXT = "";
function renderList() {
  const list = sorted(P.filter(matches));
  const rows = $("view-library"); rows.innerHTML = "";
  const frag = document.createDocumentFragment();
  list.forEach(p => {
    const r = document.createElement("button");
    r.className = "row" + (state.sel && state.sel.id === p.id ? " sel" : "");
    r.setAttribute("role", "option"); r.setAttribute("aria-selected", !!(state.sel && state.sel.id === p.id));
    const unc = p.d == null;
    r.title = `${p.t}\n${fmtLambda(p)} · ${fmtTemp(p)} · ${p.d || "geometry unspecified"}` +
      (SETTINGS.wien && SETTINGS.verboseTips ? `\n${wienNote(p)}` : "") + (p.nchg ? `\n${markTitle(p)}` : "");
    const mark = p.nchg ? `<span class="rmark${state.vals === "v1" ? " v1" : ""}" aria-label="${esc(markTitle(p))}"></span>` : "";
    const sc = V2 && p.scope && p.scope !== "in scope" ? `<span class="rscope">${esc(p.scope)}</span>` : "";
    r.innerHTML = `<span class="gdot${unc ? " uns" : ""}" style="${unc ? "" : `background:${dirColor(p.d)}`}"></span>
      <span class="rlbl">${mark}${esc(p.lbl)}${sc} <span class="rv">· ${esc(p.v)}</span></span>
      ${sparkPair(p)}
      <span class="rttl">${esc(p.t)}</span>`;
    r.onclick = () => goSelect(p);
    frag.appendChild(r);
  });
  rows.appendChild(frag);
  const hidden = V2 ? P.filter(p => !inScope(p)).length : 0;
  LIBTXT = `${list.length} of ${P.length} records — ${list.filter(p => p.l0 != null && p.t0 != null).length} with full λ+T coverage` +
    (hidden ? ` · ${hidden} hidden by the scope filter` : "") + (V2 ? ` · values: ${state.vals === "v1" ? "v1 as released" : "v2 repaired"}` : "");
  $("cntLibrary").textContent = String(list.length);
  renderCountLine();
}
function renderCountLine() {
  const v = state.view;
  let s = LIBTXT;
  if (V2 && v === "instruments") {
    const multi = I.filter(x => x.recs.length > 1).length;
    const c = k => I.filter(x => x.lin === k).length;
    s = `${INSTSHOWN} of ${I.length} instruments — ${multi} with several records · lineage: ${c("confirmed")} confirmed, ${c("probable")} probable, ${c("single")} single`;
  } else if (V2 && v === "layers") s = LAYERTXT;
  else if (V2 && v === "repairs") {
    const f = DS.repairs?.fields || [];
    s = `${f.length} field repairs on ${new Set(f.map(r => r.record)).size} records · ${(DS.repairs?.location_and_records || []).length} location and record repairs`;
  }
  $("countLine").textContent = s;
}

// ---------------- inspector ----------------
const linkTags = (ids, max = 6) => ids.slice(0, max).map(id => {
  const q = byId.get(id);
  return `<button class="tag link" data-goto="${esc(id)}">${esc(q ? q.lbl : id)}</button>`;
}).join("") + (ids.length > max ? `<span class="tag">+${ids.length - max}</span>` : "");
function wireInspectorLinks(el) {
  el.querySelectorAll("[data-goto]").forEach(b => b.onclick = () => {
    const q = byId.get(b.dataset.goto);
    if (q) goSelect(q, "library");
  });
  el.querySelectorAll("[data-inst]").forEach(b => b.onclick = () => goInst(b.dataset.inst));
}
function repairBlock(p) {
  if (!p.rep.length) return "";
  return `<div class="divider"></div>
    <div class="ins-eyebrow">Repaired in v2 — v1 → v2 · showing ${state.vals === "v1" ? "v1" : "v2"}</div>` +
    p.rep.map(r => `<div class="rep">
      <div class="reph"><b>${esc(FIELD_LBL[r.field] || r.field)}</b><span class="tag v-${esc(r.verdict)}">${esc(r.verdict || "—")}</span><span class="pg">${pageTxt(r.page)}</span></div>
      <div class="repv${state.vals === "v1" ? " on" : ""}"><span class="k">v1</span>${esc(fmtVal(r.field, r.v1))}</div>
      <div class="repv${state.vals === "v1" ? "" : " on"}"><span class="k">v2</span>${esc(fmtVal(r.field, r.v2))}</div>
      ${passage(`${p.id}|instrument.${r.field}`)}</div>`).join("") +
    `<div class="firstpass">First pass, not yet verified by a second reader.</div>`;
}
const HW_FIELDS = [["detectors", "Detectors"], ["reference_type", "Reference"], ["signal_recovery", "Signal recovery"], ["materials_measured", "Materials"], ["domain", "Domain"]];
const hwVal = o => o == null ? "—" : Array.isArray(o.value) ? (o.value.length ? o.value.join(", ") : "—") : (o.value ?? "—");
function renderInspector() {
  if (!DS) return;
  if (state.view === "instruments" && V2) return renderInstInspector();
  const p = state.sel, el = $("inspector");
  if (!p) { el.innerHTML = ""; return; }
  const famMap = DS.families?.detection || {};
  const tags = (arr, cls, title) => (arr.length ? arr : ["—"]).map(x => `<span class="tag ${cls}"${title && title(x) ? ` title="${esc(title(x))}"` : ""}>${esc(x)}</span>`).join("");
  const stale = p.citU && p.metaU && p.citU < p.metaU;
  const inst = V2 ? byKey.get(p.ik) : null;
  const role = inst ? inst.recs.find(r => r.id === p.id)?.role : null;
  const others = inst ? inst.recs.filter(r => r.id !== p.id).map(r => r.id) : [];
  const mark = p.nchg ? `<span class="rmark${state.vals === "v1" ? " v1" : ""}" title="${esc(markTitle(p))}"></span>` : "";
  el.innerHTML = `
    <div class="ins-eyebrow">${mark}${esc(p.fam)} · ${esc(p.cc || "—")} · ${p.y ?? "—"}</div>
    <div class="ins-title">${esc(p.t)}</div>
    <div class="ins-doi">${esc(p.id)}</div>
    ${V2 && p.scope ? `<div class="ins-scope"><span class="tag ${scopeCls(p.scope)}">${esc(p.scope)}</span> ${esc(p.scopeWhy)}</div>` : ""}
    ${p.dup ? `<div class="ins-scope">Duplicate of ${linkTags([p.dup])}</div>` : ""}
    ${fingerprintSVG(p, 304)}
    <dl class="ins-kv">
      <dt>Ranges</dt><dd id="insRanges">${esc(fmtLambda(p))}<br>${esc(fmtTemp(p))}</dd>
      <dt>Authors</dt><dd>${esc(p.a.slice(0, 3).join(", "))}${p.a.length > 3 ? ` +${p.a.length - 3}` : ""}</dd>
      <dt>Venue</dt><dd>${esc(p.v || "—")}</dd>
      <dt>Citations</dt><dd>${p.cit ?? "—"} total <span class="tag ${stale ? "stale" : "fresh"}" style="margin-left:4px">${stale ? "stale" : "fresh"}${p.citU ? " · " + esc(p.citU) : ""}</span></dd>
      <dt>Spectral</dt><dd>${p.sp === true ? "yes" : p.sp === false ? "no — total measurement" : "not stated"}</dd>
    </dl>
    ${p.doi ? `<button class="tbtn openbtn" id="openDoi">Open paper ↗</button>` : ""}
    ${inst ? `<div class="divider"></div>
    <div class="ins-eyebrow">Instrument</div>
    <button class="instlink" data-inst="${esc(inst.key)}" title="Open the instrument card">${esc(inst.name)}</button>
    <dl class="ins-kv" style="margin-top:6px">
      <dt>This record</dt><dd>${esc(role || "—")}</dd>
      <dt>Lineage</dt><dd><span class="tag lin-${esc(inst.lin)}">${esc(inst.lin)}</span> ${plural(inst.recs.length, "record")}</dd>
    </dl>
    ${others.length ? `<div class="tagrow">${linkTags(others)}</div>` : ""}` : ""}
    ${repairBlock(p)}
    <div class="divider"></div>
    <div class="ins-eyebrow">Detection — raw → ${V2 ? "family" : "normalized"}</div>
    <div class="tagrow">${tags(p.det, "raw", V2 ? x => famMap[x] ? `→ ${famMap[x]}` : "" : null)}<span class="tag norm">${esc(p.fam)}</span></div>
    <div class="ins-eyebrow" style="margin-top:10px">Temperature — measurement · control</div>
    <div class="tagrow">${tags(p.tm, "raw")}${tags(p.tc, "raw")}</div>
    ${V2 && p.ext ? `<div class="ins-eyebrow" style="margin-top:10px">Hardware (this paper)</div>
    <dl class="ins-kv" style="margin-top:4px">${HW_FIELDS.map(([f, l]) => p.ext[f] ? `<dt>${l}</dt><dd>${esc(hwVal(p.ext[f]))} <span class="pg">${pageTxt(p.ext[f].page)}</span></dd>` : "").join("")}</dl>` : ""}
    ${V2 ? `<div class="codingline">Coding: ${esc(p.coding?.state || "not coded")} · verified by: ${esc(p.coding?.verified_by || "not yet")}</div>` : ""}
    <div class="divider"></div>
    <div class="ins-eyebrow">In-corpus citations</div>
    <div class="ins-kv"><dt>Cites</dt><dd>${p.cin.length ? "" : "none"}</dd></div>
    <div class="tagrow">${linkTags(p.cin)}</div>
    <div class="ins-kv"><dt>Cited by</dt><dd>${p.cout.length ? "" : "none"}</dd></div>
    <div class="tagrow">${linkTags(p.cout)}</div>
    ${!V2 && ((p.upd || []).length || (p.updBy || []).length) ? `<div class="divider"></div>
    <div class="ins-eyebrow">Instrument lineage</div>
    ${(p.upd || []).length ? `<div class="ins-kv"><dt>Updates</dt><dd>likely the same instrument as:</dd></div><div class="tagrow">${linkTags(p.upd)}</div>` : ""}
    ${(p.updBy || []).length ? `<div class="ins-kv"><dt>Updated by</dt><dd>later records, same city:</dd></div><div class="tagrow">${linkTags(p.updBy)}</div>` : ""}
    <div class="fignote" style="font-size:11px;margin:6px 0 0">Same affiliation city + in-corpus citation — a candidate update, not necessarily a new instrument.</div>` : ""}
    <div class="divider"></div>
    <div class="ins-eyebrow">History — append-only</div>
    <ul class="changelog">${p.chg.map(c => `<li><b>${esc(c.date || "")}</b> ${esc(c.change || "")}</li>`).join("") || "<li>no changelog</li>"}</ul>`;
  wireInspectorLinks(el);
  const ob = $("openDoi");
  if (ob) ob.onclick = () => T?.opener?.openUrl ? T.opener.openUrl("https://doi.org/" + p.doi) : window.open("https://doi.org/" + p.doi, "_blank", "noopener");
}

// ---------------- instrument inspector (v2) ----------------
const ROLE_COLOR = r => css(r === "first description" ? "--c-nor" : r === "upgrade" ? "--c-dir" : r === "application" ? "--c-hem" : "--c-uns");
function yearLineSVG(x, W) {
  const rs = x.recs.filter(r => Number.isFinite(r.year ?? byId.get(r.id)?.y));
  if (!rs.length) return "";
  const yr = r => r.year ?? byId.get(r.id).y;
  let a = Math.min(...rs.map(yr)), b = Math.max(...rs.map(yr));
  const pad = Math.max(2, (12 - (b - a)) / 2); a -= pad; b += pad;
  const X = y => 18 + (y - a) / (b - a) * (W - 36);
  let s = `<svg class="yl" viewBox="0 0 ${W} 46" role="img" aria-label="Records of this instrument by year"><line class="axline" x1="10" y1="30" x2="${W - 10}" y2="30"/>`;
  let lastX = -99, row = 0, lastY = null;
  rs.forEach(r => {
    const xx = X(yr(r)), dupYear = yr(r) === lastY;
    lastY = yr(r);
    if (!dupYear) { row = xx - lastX < 30 ? 1 - row : 0; lastX = xx; }
    s += `<circle cx="${xx.toFixed(1)}" cy="30" r="5.5" fill="${ROLE_COLOR(r.role)}" data-goto="${esc(r.id)}" style="cursor:pointer"><title>${esc(yr(r) + " · " + (r.role || "record"))}</title></circle>`;
    if (!dupYear) s += `<text x="${xx.toFixed(1)}" y="${row ? 44 : 18}" text-anchor="middle">${yr(r)}</text>`;
  });
  return s + `</svg>`;
}
function fmtV06(o) {
  if (!o || o.stated === "no" || o.U == null) return o?.stated === "no" ? "not stated" : "—";
  const unit = o.relative === true ? " % (relative)" : o.relative === false ? " (absolute, emissivity units)" : " (relative or absolute not stated)";
  const lam = o.wavelength_um == null ? "λ not given" : typeof o.wavelength_um === "number" ? `λ ${o.wavelength_um} µm` : `λ ${o.wavelength_um} µm`;
  const tt = o.temperature_K == null ? "T not given" : typeof o.temperature_K === "number" ? fmtT1(o.temperature_K) : `${o.temperature_K} K`;
  return `U = ${o.U}${unit} · k = ${o.k ?? "not given"} · ${lam} · ${tt}`;
}
function fmtLayer(V, o) {
  if (!o) return "not coded";
  if (V === "V06") return fmtV06(o);
  if (V === "V11") {
    const bits = [];
    if (o.largest_mm != null) bits.push(`largest ${o.largest_mm} mm`);
    if (o.spot_mm != null) bits.push(`spot ${o.spot_mm} mm`);
    if (o.shape) bits.push(o.shape);
    return bits.join(" · ") || "—";
  }
  let s = o.value ?? "—";
  if (V === "V07") s += ` · traceability stated: ${o.traceability_stated ?? "—"} · reference emissivity stated: ${o.reference_emissivity_stated ?? "—"}`;
  if (V === "V08" && o.compared_against) s += ` · compared against: ${o.compared_against}`;
  return s;
}
const varName = v => String(v?.name || "").replace(/_/g, " ");
function renderInstInspector() {
  const el = $("inspector"), x = byKey.get(state.inst);
  if (!x) { el.innerHTML = `<div class="fignote">Select an instrument in the list.</div>`; return; }
  const vars = DS.codebook?.variables || [];
  const showQ = state.showQ && !!Q;
  const coded = isCoded(x);
  el.innerHTML = `
    <div class="ins-eyebrow">${esc(x.lab || "lab type —")} · ${esc(x.cc || "—")} · ${x.y0 ?? "—"}${x.y1 && x.y1 !== x.y0 ? "–" + x.y1 : ""}</div>
    <div class="ins-title">${esc(x.name)}</div>
    <div class="ins-doi">${esc(x.key)}</div>
    <dl class="ins-kv">
      <dt>Institution</dt><dd>${esc(x.inst || "—")}</dd>
      <dt>City</dt><dd>${esc(x.city || "—")}${x.cc ? ", " + esc(x.cc) : ""}</dd>
      <dt>Lineage</dt><dd><span class="tag lin-${esc(x.lin)}">${esc(x.lin)}</span> ${plural(x.recs.length, "record")}</dd>
      <dt>Scope</dt><dd>${x.scope ? `<span class="tag ${scopeCls(x.scope)}">${esc(x.scope)}</span>` : "—"}</dd>
    </dl>
    <div class="divider"></div>
    <div class="ins-eyebrow">Records</div>
    ${yearLineSVG(x, 304)}
    <div class="recrows">${x.recs.map(r => { const p = byId.get(r.id); return `<button class="recrow" data-goto="${esc(r.id)}" title="${esc(p?.t || r.id)}"><span class="rdot" style="background:${ROLE_COLOR(r.role)}"></span><span class="ry">${r.year ?? p?.y ?? "—"}</span><span class="rr">${esc(r.role || "record")}</span><span class="rl">${esc(p?.lbl || r.id)}</span></button>`; }).join("")}</div>
    ${x.lineage?.refs?.length || (showQ && quote(`${x.key}|lineage.evidence`)) ? `<div class="vnote" style="margin-top:6px">${(x.lineage.refs || []).map(esc).join("<br>")}</div>${showQ ? passage(`${x.key}|lineage.evidence`) : ""}` : ""}
    <div class="divider"></div>
    <div class="qbar"><div class="ins-eyebrow">Hardware</div>
      ${Q ? `<button class="tbtn qtoggle" id="qToggle" aria-pressed="${showQ}">${showQ ? "Hide passages" : "Show passages"}</button>`
          : `<span class="pg" title="The verbatim passages are kept out of the public dataset; open a private folder that carries evidence-quotes.json to read them.">passages not in this dataset</span>`}</div>
    <dl class="ins-kv" style="margin-top:4px">${HW_FIELDS.map(([f, l]) => `<dt>${l}</dt><dd>${esc(hwVal(x.hw[f]))} <span class="pg">${pageTxt(x.hw[f]?.page)}</span>${showQ ? passage(`${x.key}|hardware.${f}.quote`) : ""}</dd>`).join("")}</dl>
    <div class="divider"></div>
    <div class="ins-eyebrow">The fifteen variables</div>
    ${coded ? vars.map(v => {
      const o = x.layers[v.id];
      return `<div class="var"><div class="varh"><span class="vid">${esc(v.id)}</span><span class="vn" title="${esc(v.question || "")}">${esc(varName(v))}</span><span class="pg">${o ? pageTxt(o.page) : ""}</span></div>
        <div class="vv">${esc(fmtLayer(v.id, o))}</div>
        ${o?.note ? `<div class="vnote">${esc(o.note)}</div>` : ""}
        ${showQ ? passage(`${x.key}|layers.${v.id}.quote`) + passage(`${x.key}|layers.${v.id}.as_written`) : ""}</div>`;
    }).join("") : `<div class="fignote">${esc(x.coding?.state || "not coded")}.</div>`}
    <div class="codingline">Coded on: ${x.coding?.coded_on ? linkTags([x.coding.coded_on]) : "—"} · coder: ${esc(x.coding?.coder || "—")}</div>
    <div class="codingline">Verified by: ${esc(x.coding?.verified_by || "not yet")}</div>
    <div class="firstpass">First pass, not yet verified by a second reader.</div>`;
  wireInspectorLinks(el);
  const qt = $("qToggle");
  if (qt) qt.onclick = () => { state.showQ = !state.showQ; renderInstInspector(); };
}

// ---------------- tooltip ----------------
const tip = () => $("tip");
function showTipAt(e, html) {
  const t = tip(); t.style.display = "block"; t.innerHTML = html;
  t.style.left = Math.min(e.clientX + 14, innerWidth - 330) + "px";
  t.style.top = Math.min(e.clientY + 14, innerHeight - 96) + "px";
}
const hideTip = () => { tip().style.display = "none"; };
function paperTip(p) {
  let tech = `${fmtLambda(p)} · ${fmtTemp(p)}`;
  if (SETTINGS.verboseTips) {
    const bits = [];
    if (SETTINGS.wien) { const w = wienNote(p); if (w) bits.push(w); }
    if (p.det.length) bits.push(esc(p.det.join(", ")));
    if (p.tm.length || p.tc.length) bits.push(`T-metrology: ${esc([...p.tm, ...p.tc].join(", "))}`);
    tech += bits.length ? "<br>" + bits.join("<br>") : "";
  }
  return `<b>${esc(p.lbl)} — ${esc(p.d || "geometry unspecified")}, ${esc(p.fam)}</b>${esc(p.t)}<br>
    <span class="tmono">${tech}<br>${p.cit ?? 0} citations · ${esc(p.cc || "country n/r")}</span>`;
}

// ---------------- records | instruments ----------------
const unitOf = view => state.unit[view] || "records";
const countUnit = (list, view) => unitOf(view) === "instruments" ? nInstruments(list) : list.length;
// One item per record, or one per instrument (v2: instrument_key; v1: the 0.6 lineage guess) with the envelope of its ranges.
function unitItems(list, view) {
  if (unitOf(view) !== "instruments") return list.map(p => ({ p, key: p.id, members: [p], d: p.d, l0: p.l0, l1: p.l1, t0: p.t0, t1: p.t1, y: p.y, sp: p.sp }));
  const m = new Map();
  list.forEach(p => { if (!m.has(p.lin)) m.set(p.lin, []); m.get(p.lin).push(p); });
  return [...m.entries()].map(([k, ms]) => {
    ms.sort((a, b) => (a.y || 0) - (b.y || 0));
    const fl = ms.filter(p => p.l0 != null && p.l1 != null), ft = ms.filter(p => p.t0 != null && p.t1 != null);
    const ds = ms.map(p => p.d).filter(d => d != null);
    return {
      p: null, key: k, members: ms, d: ds.length ? ds[ds.length - 1] : null, sp: ms[ms.length - 1].sp,
      l0: fl.length ? Math.min(...fl.map(p => p.l0)) : null, l1: fl.length ? Math.max(...fl.map(p => p.l1)) : null,
      t0: ft.length ? Math.min(...ft.map(p => p.t0)) : null, t1: ft.length ? Math.max(...ft.map(p => p.t1)) : null,
      y: ms.find(p => p.y)?.y ?? null,
    };
  });
}
const itemLabel = g => g.p ? g.p.lbl : V2 ? shortName(byKey.get(g.key)?.name || g.key) : g.members[0].lbl + (g.members.length > 1 ? ` +${g.members.length - 1}` : "");
function itemTip(g) {
  if (g.p) return paperTip(g.p);
  const n = g.members.length;
  return `<b>${esc(itemLabel(g))} — ${esc(g.d || "geometry unspecified")}</b>${plural(n, "record")}: ${g.members.slice(0, 6).map(p => esc(p.lbl)).join(" · ")}${n > 6 ? " · +" + (n - 6) : ""}<br>
    <span class="tmono">${fmtLambda(g)} · ${fmtTemp(g)} (envelope of its records)<br>click to open${V2 ? " the instrument" : ""}</span>`;
}
function openItem(g) {
  if (g.p) goSelect(g.p);
  else if (V2) goInst(g.key);
  else goSelect(g.members[0]);
}
const itemSelected = g => g.p ? state.sel?.id === g.p.id : V2 ? g.key === state.inst : g.members.some(p => p.id === state.sel?.id);
function unitSeg(view, rerender) {
  return segEl([["records", "records"], ["instruments", "instruments"]], unitOf(view), v => { state.unit[view] = v; rerender(); hideTip(); }, "unitseg");
}
function legendTail(host, view, rerender, totalId, total) {
  const wrap = document.createElement("div"); wrap.className = "legtail";
  const l = document.createElement("span"); l.className = "seglbl"; l.textContent = "Count:";
  const t = document.createElement("span"); t.className = "figtotal"; t.id = totalId; t.textContent = total;
  wrap.append(l, unitSeg(view, rerender), t);
  host.appendChild(wrap);
}

// ---------------- capability plane ----------------
function renderPlane() {
  const svg = $("plane"); const W = 1000, H = 560, M = { l: 64, r: 16, t: 24, b: 44 };
  const iw = W - M.l - M.r, ih = H - M.t - M.b;
  const X = v => M.l + lx(v, iw), Y = v => M.t + ty(v, ih);
  const vis = visible();
  const items = unitItems(vis, "plane");
  const unit = unitOf("plane");
  let g = `<g class="axis">`;
  (V2 ? LTICKS.filter(inL) : [0.2, 0.5, 1, 2, 5, 10, 20, 50, 100, 500, 1000]).forEach(v => { g += `<line x1="${X(v).toFixed(1)}" y1="${M.t}" x2="${X(v).toFixed(1)}" y2="${H - M.b}"/><text x="${X(v).toFixed(1)}" y="${H - M.b + 16}" text-anchor="middle">${v}</text>`; });
  (V2 ? tSteps(500) : [500, 1000, 1500, 2000, 2500, 3000]).forEach(v => { g += `<line x1="${M.l}" y1="${Y(v).toFixed(1)}" x2="${W - M.r}" y2="${Y(v).toFixed(1)}"/><text x="${M.l - 8}" y="${(Y(v) + 3).toFixed(1)}" text-anchor="end">${v}</text>`; });
  g += `<text x="${M.l + iw / 2}" y="${H - 6}" text-anchor="middle">wavelength λ (µm, log)</text>`;
  g += `<text x="14" y="${M.t + ih / 2}" text-anchor="middle" transform="rotate(-90 14 ${M.t + ih / 2})">temperature (K)</text></g>`;
  let full = 0, lonly = 0, tonly = 0, none = 0, marks = "";
  items.forEach((it, i) => {
    const on = state.planeDirs.has(it.d);
    const c = dirColor(it.d);
    const selW = itemSelected(it) ? 3 : 1.4;
    if (it.l0 != null && it.l1 != null && it.t0 != null && it.t1 != null) {
      full++;
      const x0 = X(Math.max(it.l0, LMIN)), x1 = X(Math.min(it.l1, LMAX));
      const y1 = Y(Math.max(it.t0, TMIN + 1)), y0 = Y(Math.min(it.t1, TMAX));
      marks += `<rect class="pm" data-i="${i}" x="${x0.toFixed(1)}" y="${y0.toFixed(1)}" width="${Math.max(x1 - x0, 2.5).toFixed(1)}" height="${Math.max(y1 - y0, 2.5).toFixed(1)}" rx="3" fill="${c}" fill-opacity="${on ? .13 : .02}" stroke="${c}" stroke-opacity="${on ? .9 : .12}" stroke-width="${selW}" ${it.d == null ? 'stroke-dasharray="4 3"' : ""} style="cursor:pointer"/>`;
    } else if (it.l0 != null && it.l1 != null) {
      lonly++;
      marks += `<line class="pm" data-i="${i}" x1="${X(Math.max(it.l0, LMIN)).toFixed(1)}" y1="${H - M.b + 23}" x2="${X(Math.min(it.l1, LMAX)).toFixed(1)}" y2="${H - M.b + 23}" stroke="${c}" stroke-opacity="${on ? .75 : .1}" stroke-width="3" stroke-linecap="round" style="cursor:pointer"/>`;
    } else if (it.t0 != null && it.t1 != null) {
      tonly++;
      marks += `<line class="pm" data-i="${i}" x1="${M.l - 34}" y1="${Y(it.t0).toFixed(1)}" x2="${M.l - 34}" y2="${Y(it.t1).toFixed(1)}" stroke="${c}" stroke-opacity="${on ? .75 : .1}" stroke-width="3" stroke-linecap="round" style="cursor:pointer"/>`;
    } else none++;
  });
  svg.innerHTML = g + marks +
    `<text x="${W - M.r - 6}" y="${M.t - 8}" text-anchor="end" class="axis" style="font-size:10px;fill:var(--ink3);font-family:var(--mono)">${full} full · ${lonly} λ-only (strip below axis) · ${tonly} T-only (strip left) · ${none} with neither</text>`;
  svg.querySelectorAll(".pm").forEach(el => {
    const it = items[+el.dataset.i];
    el.addEventListener("mousemove", e => showTipAt(e, itemTip(it)));
    el.addEventListener("mouseleave", hideTip);
    el.addEventListener("click", () => openItem(it));
  });
  const lg = $("planeLegend"); lg.innerHTML = "";
  DIRS.forEach(d => {
    const n = items.filter(it => it.d === d.k).length;
    const b = chipEl(d.lbl, css(d.v), state.planeDirs.has(d.k), n, `Toggle ${d.lbl} (${n} ${unit})`);
    b.onclick = () => { state.planeDirs.has(d.k) ? state.planeDirs.delete(d.k) : state.planeDirs.add(d.k); renderPlane(); };
    lg.appendChild(b);
  });
  legendTail(lg, "plane", renderPlane, "planeTotal", `${items.length} ${unit}`);
}

// ---------------- timeline ----------------
function renderTimeline() {
  const svg = $("timeline"); const W = 1000, H = 300, M = { l: 34, r: 10, t: 12, b: 30 };
  const unit = unitOf("timeline");
  const items = unitItems(visible(), "timeline").filter(it => it.y);
  const lg = $("timeLegend"); lg.innerHTML = "";
  DIRS.forEach(d => { const b = chipEl(d.lbl, css(d.v), "true", null, d.lbl); b.style.cursor = "default"; lg.appendChild(b); });
  if (!items.length) { svg.innerHTML = ""; legendTail(lg, "timeline", renderTimeline, "timeTotal", `0 ${unit}`); return; }
  const years = items.map(it => it.y);
  const y0 = Math.min(...years), y1 = Math.max(...years);
  const iw = W - M.l - M.r, ih = H - M.t - M.b, bw = iw / (y1 - y0 + 1);
  const by = {}; items.forEach(it => { (by[it.y] = by[it.y] || []).push(it); });
  const maxN = Math.max(...Object.values(by).map(v => v.length));
  let g = `<g class="axis">`;
  for (let v = Math.ceil(y0 / 20) * 20; v <= y1; v += 20) {
    const x = M.l + (v - y0 + .5) * bw;
    g += `<line x1="${x.toFixed(1)}" y1="${M.t}" x2="${x.toFixed(1)}" y2="${H - M.b}"/><text x="${x.toFixed(1)}" y="${H - M.b + 16}" text-anchor="middle">${v}</text>`;
  }
  for (let v = 2; v <= maxN; v += 2) {
    const y = M.t + ih - v / maxN * ih;
    g += `<text x="${M.l - 6}" y="${(y + 3).toFixed(1)}" text-anchor="end">${v}</text>`;
  }
  g += `</g>`;
  let marks = "";
  const order = ["normal", "directional", "hemispherical", null];
  for (let yy = y0; yy <= y1; yy++) {
    const list = by[yy] || []; if (!list.length) continue;
    let acc = 0;
    order.forEach(k => {
      const sub = list.filter(it => it.d === k); if (!sub.length) return;
      const h = sub.length / maxN * ih;
      const x = M.l + (yy - y0) * bw + .7, y = M.t + ih - acc - h;
      marks += `<rect data-y="${yy}" x="${x.toFixed(1)}" y="${(y + 1).toFixed(1)}" width="${(bw - 1.4).toFixed(1)}" height="${Math.max(h - 2, 1.2).toFixed(1)}" rx="1.5" fill="${dirColor(k)}" style="cursor:pointer"/>`;
      acc += h;
    });
  }
  svg.innerHTML = g + marks;
  const word = unit === "instruments" ? "instrument" : "record";
  svg.querySelectorAll("rect[data-y]").forEach(el => {
    const yy = +el.dataset.y, list = by[yy];
    el.addEventListener("mousemove", e => showTipAt(e, `<b>${yy} — ${plural(list.length, word)}${unit === "instruments" ? " first described" : ""}</b>` + list.map(it => esc(itemLabel(it))).join(" · ")));
    el.addEventListener("mouseleave", hideTip);
    el.addEventListener("click", () => openItem(list[0]));
  });
  legendTail(lg, "timeline", renderTimeline, "timeTotal", `${items.length} ${unit} · ${y0}–${y1}`);
}

// ---------------- atlas ----------------
// Equirectangular projection, Antarctica dropped: lon −180…180 → x, lat 84…−60 → y.
const MAPW = 1000, MAPH = 480;
const prj = (lon, lat) => [(lon + 180) / 360 * MAPW, (84 - lat) / 144 * MAPH];
// Sequential ramp (violet — deliberately outside the categorical geometry trio).
const RAMP = { light: [[237, 233, 246], [74, 46, 134]], dark: [[46, 38, 64], [185, 165, 232]] };
function rampColor(t) {
  const [a, b] = RAMP[isDark() ? "dark" : "light"];
  return `rgb(${a.map((v, i) => Math.round(v + (b[i] - v) * t)).join(",")})`;
}
// map zoom/pan state — viewBox in map coordinates
const MZ = { k: 1, x: 0, y: 0 };
let ATL = [];          // places with their visible records, rebuilt by renderAtlas
function mapApplyView() {
  $("worldmap").setAttribute("viewBox", `${MZ.x.toFixed(1)} ${MZ.y.toFixed(1)} ${(MAPW / MZ.k).toFixed(1)} ${(MAPH / MZ.k).toFixed(1)}`);
  // keep dot size constant on screen
  const maxPn = Math.max(...ATL.map(pl => pl.n), 1);
  $("worldmap").querySelectorAll("circle.place").forEach(el => {
    const pl = ATL[+el.dataset.pi];
    el.setAttribute("r", ((2.2 + 3.2 * Math.sqrt(pl.n / maxPn)) / MZ.k).toFixed(2));
    el.setAttribute("stroke-width", (1.2 / MZ.k).toFixed(2));
  });
  // city labels appear once zoomed in; greedy collision culling, biggest first
  const labels = [...$("worldmap").querySelectorAll("text.placelbl")];
  if (MZ.k < 5) { labels.forEach(el => el.style.display = "none"); return; }
  const fs = 11 / MZ.k, vw = MAPW / MZ.k, vh = MAPH / MZ.k;
  const kept = [];
  labels
    .map(el => ({ el, pl: ATL[+el.dataset.pi] }))
    .sort((a, b) => b.pl.n - a.pl.n)
    .forEach(({ el, pl }) => {
      const [x, y] = prj(pl.lo, pl.la);
      if (x < MZ.x || x > MZ.x + vw || y < MZ.y || y > MZ.y + vh) { el.style.display = "none"; return; }
      const text = el.textContent, w = text.length * fs * 0.62, h = fs * 1.2;
      // flip anchor when the label would run off the right edge
      const flip = x + w > MZ.x + vw * 0.98;
      el.setAttribute("text-anchor", flip ? "end" : "start");
      el.setAttribute("x", (flip ? x - 3 / MZ.k : x + 3 / MZ.k).toFixed(2));
      const box = { x0: flip ? x - w : x, x1: flip ? x : x + w, y0: y - h / 2, y1: y + h / 2 };
      const hit = kept.some(b => box.x0 < b.x1 && box.x1 > b.x0 && box.y0 < b.y1 && box.y1 > b.y0);
      el.style.display = hit ? "none" : "block";
      el.setAttribute("font-size", fs.toFixed(2));
      if (!hit) kept.push(box);
    });
}
function mapZoom(factor, cx, cy) {
  // cx,cy = zoom center in map coords; defaults to current view center
  const w = MAPW / MZ.k, h = MAPH / MZ.k;
  cx = cx ?? MZ.x + w / 2; cy = cy ?? MZ.y + h / 2;
  const k2 = Math.min(120, Math.max(1, MZ.k * factor));
  const w2 = MAPW / k2, h2 = MAPH / k2;
  MZ.x = cx - (cx - MZ.x) * (w2 / w);
  MZ.y = cy - (cy - MZ.y) * (h2 / h);
  MZ.k = k2;
  if (MZ.k === 1) { MZ.x = 0; MZ.y = 0; }
  MZ.x = Math.max(0, Math.min(MAPW - MAPW / MZ.k, MZ.x));
  MZ.y = Math.max(0, Math.min(MAPH - MAPH / MZ.k, MZ.y));
  mapApplyView();
}
function mapPoint(e) {
  const svg = $("worldmap"), rect = svg.getBoundingClientRect();
  return [MZ.x + (e.clientX - rect.left) / rect.width * MAPW / MZ.k,
          MZ.y + (e.clientY - rect.top) / rect.height * MAPH / MZ.k];
}
let mapWired = false, mapDidPan = false;
function wireMap() {
  if (mapWired) return; mapWired = true;
  const svg = $("worldmap");
  svg.addEventListener("wheel", e => {
    e.preventDefault();
    const [cx, cy] = mapPoint(e);
    mapZoom(e.deltaY < 0 ? 1.25 : 0.8, cx, cy);
  }, { passive: false });
  svg.addEventListener("dblclick", () => { MZ.k = 1; MZ.x = 0; MZ.y = 0; mapApplyView(); });
  let drag = null;
  svg.addEventListener("click", e => { if (mapDidPan) { e.stopPropagation(); mapDidPan = false; } }, true);
  svg.addEventListener("pointerdown", e => {
    mapDidPan = false;
    drag = { x: e.clientX, y: e.clientY, vx: MZ.x, vy: MZ.y };
    svg.classList.add("panning"); svg.setPointerCapture(e.pointerId);
  });
  svg.addEventListener("pointermove", e => {
    if (!drag) return;
    if (Math.abs(e.clientX - drag.x) + Math.abs(e.clientY - drag.y) > 4) mapDidPan = true;
    const rect = svg.getBoundingClientRect();
    MZ.x = drag.vx - (e.clientX - drag.x) / rect.width * MAPW / MZ.k;
    MZ.y = drag.vy - (e.clientY - drag.y) / rect.height * MAPH / MZ.k;
    MZ.x = Math.max(0, Math.min(MAPW - MAPW / MZ.k, MZ.x));
    MZ.y = Math.max(0, Math.min(MAPH - MAPH / MZ.k, MZ.y));
    mapApplyView();
  });
  const endDrag = () => { drag = null; svg.classList.remove("panning"); };
  svg.addEventListener("pointerup", endDrag);
  svg.addEventListener("pointercancel", endDrag);
  $("zin").onclick = () => mapZoom(1.5);
  $("zout").onclick = () => mapZoom(1 / 1.5);
  $("zreset").onclick = () => { MZ.k = 1; MZ.x = 0; MZ.y = 0; mapApplyView(); };
}

function renderAtlas() {
  wireMap();
  const unit = unitOf("atlas"), inst = unit === "instruments";
  const vis = visible();
  const byCC = {}; let unresolved = 0;
  vis.forEach(p => { if (p.cc) (byCC[p.cc] = byCC[p.cc] || []).push(p); else unresolved++; });
  const cc = {}; Object.entries(byCC).forEach(([k, v]) => cc[k] = countUnit(v, "atlas"));
  const all = Object.entries(cc).sort((a, b) => b[1] - a[1]);
  const max = all.length ? all[0][1] : 1;
  const tiers = rs => {
    const ni = nInstruments(rs), nr = rs.length;
    return `${plural(nr, "record")} · ${plural(ni, "instrument")}` + (V2 ? "" : ` · ${plural(nGroups(rs), "research group")}`);
  };
  // map
  const famsIn = iso => {
    const f = {}; vis.filter(p => p.cc === iso).forEach(p => f[p.fam] = (f[p.fam] || 0) + 1);
    return Object.entries(f).sort((a, b) => b[1] - a[1]).map(([k, n]) => `${k} ${n}`).join(" · ");
  };
  const paths = (window.WORLD || []).map((cty, ci) => {
    const n = cc[cty.i] || 0;
    const t = n ? Math.sqrt(n / max) : 0; // sqrt scale — CN would otherwise crush Europe
    const d = cty.r.map(ring => "M" + ring.map(([lo, la]) => prj(lo, la).map(v => v.toFixed(1)).join(",")).join("L") + "Z").join("");
    const fill = n ? rampColor(0.15 + 0.85 * t) : "var(--panel2)";
    return `<path class="country${n ? " hit" : ""}" data-ci="${ci}" d="${d}" fill="${fill}"/>`;
  }).join("");
  // instrument locations — one dot per affiliation city, sized by record count
  ATL = PLACES.map(pl => {
    const rs = pl.ids.map(id => byId.get(id)).filter(Boolean).filter(inScope);
    return { ...pl, rs, n: rs.length };
  }).filter(pl => pl.n);
  const maxPn = Math.max(...ATL.map(pl => pl.n), 1);
  const dots = ATL.map((pl, pi) => {
    const [x, y] = prj(pl.lo, pl.la);
    const r = (2.2 + 3.2 * Math.sqrt(pl.n / maxPn)) / MZ.k;
    return `<circle class="place" data-pi="${pi}" cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${r.toFixed(2)}" stroke-width="${(1.2 / MZ.k).toFixed(2)}"/>` +
      `<text class="placelbl" data-pi="${pi}" x="${(x + r + 2 / MZ.k).toFixed(1)}" y="${(y + 1).toFixed(1)}">${esc(pl.c)} · ${countUnit(pl.rs, "atlas")}</text>`;
  }).join("");
  $("worldmap").innerHTML = paths + dots;
  mapApplyView();
  $("worldmap").querySelectorAll("circle.place").forEach(el => {
    const pl = ATL[+el.dataset.pi];
    el.addEventListener("mousemove", e => {
      const rs = pl.rs, n = countUnit(rs, "atlas");
      showTipAt(e,
        `<b>${esc(pl.c)}, ${esc(pl.i)} — ${plural(n, inst ? "instrument" : "record")}</b>` +
        `<span class="tmono">${tiers(rs)}<br>${rs.slice(0, 5).map(p => esc(p.lbl)).join(" · ")}${rs.length > 5 ? " · +" + (rs.length - 5) : ""}<br>click to open</span>`);
    });
    el.addEventListener("mouseleave", hideTip);
    el.addEventListener("click", e => {
      e.stopPropagation();
      const first = pl.rs[0];
      if (pl.n > 1) { state.q = pl.c.toLowerCase(); $("q").value = pl.c; }
      if (first) goSelect(first, "library"); else goView("library");
      renderAll();
    });
  });
  $("worldmap").querySelectorAll("path.country").forEach(el => {
    const cty = window.WORLD[+el.dataset.ci];
    const n = cc[cty.i] || 0;
    el.addEventListener("mousemove", e => {
      const rs = sorted(vis.filter(p => p.cc === cty.i));
      const nr = rs.length;
      showTipAt(e,
        `<b>${esc(cty.n)}${n ? ` — ${plural(n, inst ? "instrument" : "record")}` : ""}</b>` +
        (n ? `<span class="tmono">${tiers(rs)}<br>${esc(famsIn(cty.i))}<br>${rs.slice(0, 8).map(p => esc(p.lbl)).join(" · ")}${nr > 8 ? " · +" + (nr - 8) : ""}</span>`
           : `<span class="tmono">no records in corpus</span>`));
    });
    el.addEventListener("mouseleave", hideTip);
    if (n) el.addEventListener("click", () => {
      state.q = ""; $("q").value = "";
      state.sel = sorted(vis.filter(p => p.cc === cty.i))[0];
      switchView("library"); renderAll();
    });
  });
  const lg = $("mapLegend");
  lg.innerHTML = `<span>1</span><div class="ramp" style="background:linear-gradient(90deg,${rampColor(0.15)},${rampColor(1)})"></div><span>${max}</span><span class="maptext">${inst ? (V2 ? "instruments (reviewed instrument cards)" : "instruments (lineage-collapsed)") : "records"} per corresponding country · √ scale · ● locations (affiliation cities) · scroll to zoom, drag to pan · ${unresolved} unresolved</span>`;
  legendTail(lg, "atlas", renderAtlas, "atlasTotal", `${countUnit(vis, "atlas")} ${unit}`);
  // bars (kept below the map)
  const other = rs => inst ? rs.length : nInstruments(rs);
  const note = inst
    ? (V2 ? "instruments / records — hover for the list, click to open them in the Library · an instrument is counted once however many papers describe it (from the reviewed instrument cards)"
          : "instruments / records — hover for the list, click to open them in the Library · records collapse when a later same-city paper cites the earlier one (the HAIRL in Leioa: 2 records, 1 instrument)")
    : "records / instruments — hover for the list, click to open them in the Library";
  $("countries").innerHTML = all.map(([k, n]) =>
    `<button class="countrybar cbrow" data-cc="${esc(k)}"><span style="font-family:var(--mono);color:var(--ink2)">${esc(k)}</span><div class="cb" style="width:${(n / max * 100).toFixed(0)}%"></div><span style="text-align:right;color:var(--ink2);white-space:nowrap">${n} <span style="color:var(--ink3)">/ ${other(byCC[k])}</span></span></button>`).join("") +
    `<div class="countrybar" style="color:var(--ink3)"><span></span><span style="font-size:11px">${note}</span><span></span></div>`;
  $("countries").querySelectorAll(".cbrow").forEach(el => {
    const iso = el.dataset.cc, rs = sorted(vis.filter(p => p.cc === iso));
    el.addEventListener("mousemove", e => showTipAt(e,
      `<b>${esc(iso)} — ${tiers(rs)}</b>` +
      `<span class="tmono">${rs.slice(0, 12).map(p => esc(p.lbl) + (p.upd.length ? "↩" : "")).join(" · ")}${rs.length > 12 ? " · +" + (rs.length - 12) : ""}<br>↩ = ${V2 ? "a later record of an instrument already listed" : "update of an earlier record"} · click to open in Library</span>`));
    el.addEventListener("mouseleave", hideTip);
    el.addEventListener("click", () => {
      recordNav();
      state.ccFilter = iso; state.q = ""; $("q").value = "";
      state.sel = rs[0] || state.sel;
      switchView("library"); renderAll(); hideTip();
    });
  });
}

// ---------------- v2-only views: the note shown with a v1 dataset ----------------
const needV2 = what => `<div class="needv2"><b>This view needs a v2 dataset.</b> ${what} The loaded dataset is version ${esc(DS?.version || "—")}; open a v2.0.0 folder (with <code>instruments/</code>, <code>vocab/</code> and <code>repairs.json</code>) to use it.</div>`;

// ---------------- instruments (v2) ----------------
let INSTSHOWN = 0;
function renderInstruments() {
  const host = $("instList");
  if (!V2) { $("instHead").hidden = true; host.innerHTML = needV2("It lists the instrument cards, one per apparatus, with the records that describe it."); INSTSHOWN = 0; return; }
  $("instHead").hidden = false;
  const q = state.iq;
  let list = I.filter(x => !q || [x.name, x.inst, x.city, x.cc, x.key, x.lab].join(" ").toLowerCase().includes(q));
  const s = state.isort;
  list.sort((a, b) => s === "year-desc" ? (b.y0 || 0) - (a.y0 || 0) : s === "name" ? a.name.localeCompare(b.name) :
    s === "recs" ? b.recs.length - a.recs.length || (a.y0 || 0) - (b.y0 || 0) : (a.y0 || 0) - (b.y0 || 0) || a.name.localeCompare(b.name));
  INSTSHOWN = list.length;
  host.innerHTML = list.map(x => `<button class="irow${x.key === state.inst ? " sel" : ""}${x.scope === "out of scope" ? " out" : ""}" data-k="${esc(x.key)}" title="${esc(x.name)}">
      <span class="iname">${esc(x.name)}</span><span class="iyrs">${x.y0 ?? "—"}${x.y1 && x.y1 !== x.y0 ? "–" + x.y1 : ""}</span>
      <span class="isub">${esc([x.inst, [x.city, x.cc].filter(Boolean).join(", "), x.lab].filter(Boolean).join(" · "))}</span>
      <span class="itags"><span class="tag">${plural(x.recs.length, "record")}</span><span class="tag lin-${esc(x.lin)}">${esc(x.lin)}</span>${x.scope && x.scope !== "in scope" ? `<span class="tag ${scopeCls(x.scope)}">${esc(x.scope)}</span>` : ""}</span>
    </button>`).join("") || `<div class="fignote" style="padding:12px">No instrument matches «${esc(q)}».</div>`;
  host.querySelectorAll(".irow").forEach(b => b.onclick = () => { if (b.dataset.k !== state.inst) recordNav(); state.inst = b.dataset.k; openInsp(); renderInstruments(); renderInspector(); });
  $("instCount").textContent = `${list.length} of ${I.length}`;
  if (state.view === "instruments") renderCountLine();
}

// ---------------- layers (v2) ----------------
const LAYER_VARS = ["V01", "V02", "V03", "V04", "V05", "V07", "V08", "V09", "V10", "V12", "V13", "V14", "V15"];
const NONE_VALUES = /^(none|not stated|not mentioned|not named|not described|unclear|nothing)$/;
function eras() {
  const ymax = Math.max(...P.map(p => p.y || 0));
  return [["all", "all years", -Infinity, Infinity], ["pre1990", "before 1990", -Infinity, 1989], ["1990s", "1990–1999", 1990, 1999],
    ["2000s", "2000–2009", 2000, 2009], ["2010s", "2010–2019", 2010, 2019], ["2020s", `2020–${ymax}`, 2020, Infinity]];
}
let LAYERTXT = "";
function renderLayers() {
  const host = $("layersHost");
  if (!V2) { host.innerHTML = needV2("It shows, for each coded variable, the share of instruments in each value."); LAYERTXT = ""; return; }
  const vars = Object.fromEntries((DS.codebook?.variables || []).map(v => [v.id, v]));
  const era = eras().find(e => e[0] === state.lf.era) || eras()[0];
  const scoped = I.filter(x => state.scopes.has(x.scope));
  const pool = scoped.filter(x => isCoded(x) && (x.y0 == null ? era[0] === "all" : x.y0 >= era[2] && x.y0 <= era[3]) &&
    (!state.lf.cc || x.cc === state.lf.cc) && (!state.lf.lab || x.lab === state.lf.lab));
  const notCoded = scoped.filter(x => !isCoded(x)).length;
  const ccs = [...new Set(I.map(x => x.cc).filter(Boolean))].sort();
  const labs = [...new Set(I.map(x => x.lab).filter(Boolean))].sort();
  let html = `<div class="lfilters"><span class="seglbl">Era</span><span id="eraSeg"></span>
    <label class="seglbl">Country <select id="lfCC" class="sortsel"><option value="">all</option>${ccs.map(c => `<option${c === state.lf.cc ? " selected" : ""}>${esc(c)}</option>`).join("")}</select></label>
    <label class="seglbl">Lab type <select id="lfLab" class="sortsel"><option value="">all</option>${labs.map(c => `<option${c === state.lf.lab ? " selected" : ""}>${esc(c)}</option>`).join("")}</select></label></div>
    <p class="fignote lcap">Shares of instruments (one instrument counted once, coded on its most complete paper) over <b>${plural(pool.length, "coded instrument")}</b> whose scope is shown (${[...state.scopes].join(", ") || "none"})${notCoded ? `; ${notCoded} not coded` : ""}. <span class="firstpass">First pass, not yet verified by a second reader.</span></p>`;
  LAYER_VARS.forEach(V => {
    const def = vars[V] || { id: V, values: [] };
    const values = (def.values || []).slice();
    const cnt = new Map(values.map(v => [v, []]));
    pool.forEach(x => {
      const v = x.layers[V]?.value;
      if (v == null) return;
      if (!cnt.has(v)) { values.push(v); cnt.set(v, []); }
      cnt.get(v).push(x);
    });
    const tot = [...cnt.values()].reduce((a, l) => a + l.length, 0);
    let ci = 0;
    const col = values.map(v => NONE_VALUES.test(v) ? "var(--qn)" : `var(--q${ci++ % 10})`);
    const segs = values.map((v, i) => {
      const n = cnt.get(v).length; if (!n) return "";
      const pc = n / tot * 100;
      return `<button class="lseg${state.lsel && state.lsel.v === V && state.lsel.val === v ? " on" : ""}" data-v="${V}" data-val="${esc(v)}" data-n="${n}" style="width:${pc.toFixed(2)}%;background:${col[i]}" title="${esc(v)} — ${n} (${pc.toFixed(0)} %)">${pc >= 6 ? n : ""}</button>`;
    }).join("");
    const leg = values.map((v, i) => {
      const n = cnt.get(v).length;
      return `<button class="lkey${n ? "" : " zero"}" data-v="${V}" data-val="${esc(v)}"${n ? "" : " disabled"}><span class="sw" style="background:${col[i]}"></span>${esc(v)} <span class="ln">${n} · ${tot ? Math.round(n / tot * 100) : 0} %</span></button>`;
    }).join("");
    const sel = state.lsel && state.lsel.v === V ? cnt.get(state.lsel.val) || [] : null;
    html += `<div class="lyr"><div class="lyrh"><span class="vid">${V}</span><b>${esc(varName(def))}</b><span class="lq" title="${esc(def.question || "")}">${esc(def.question || "")}</span><span class="ln">n = ${tot}</span></div>
      <div class="lbar" data-v="${V}" data-sum="${tot}">${segs}</div><div class="lleg">${leg}</div>
      ${sel ? `<div class="linst"><span class="seglbl">${esc(state.lsel.val)} — ${plural(sel.length, "instrument")}:</span> ${sel.map(x => `<button class="tag link" data-inst="${esc(x.key)}" title="${esc(x.name)}">${esc(shortName(x.name))}</button>`).join("")}</div>` : ""}</div>`;
  });
  host.innerHTML = html;
  $("eraSeg").appendChild(segEl(eras().map(e => [e[0], e[1]]), state.lf.era, v => { state.lf.era = v; state.lsel = null; renderLayers(); }));
  $("lfCC").onchange = e => { state.lf.cc = e.target.value; state.lsel = null; renderLayers(); };
  $("lfLab").onchange = e => { state.lf.lab = e.target.value; state.lsel = null; renderLayers(); };
  host.querySelectorAll(".lseg,.lkey").forEach(b => b.onclick = () => {
    const same = state.lsel && state.lsel.v === b.dataset.v && state.lsel.val === b.dataset.val;
    state.lsel = same ? null : { v: b.dataset.v, val: b.dataset.val };
    renderLayers();
  });
  host.querySelectorAll("[data-inst]").forEach(b => b.onclick = () => goInst(b.dataset.inst));
  LAYERTXT = `${plural(pool.length, "coded instrument")} in the filter — first pass, not yet verified by a second reader`;
  if (state.view === "layers") renderCountLine();
}

// ---------------- repairs (v2) ----------------
function renderRepairs() {
  const host = $("repairsHost");
  if (!V2) { host.innerHTML = needV2("It lists the repairs of the instrument fields from v1 to v2, each with its page."); return; }
  const all = DS.repairs?.fields || [];
  const fields = Object.keys(FIELD_KEYS).filter(f => all.some(r => r.field === f));
  all.forEach(r => { if (!fields.includes(r.field)) fields.push(r.field); });
  const verdicts = [...new Set(all.map(r => r.verdict || "—"))].sort();
  const n = (f, v) => all.filter(r => (!f || r.field === f) && (!v || (r.verdict || "—") === v)).length;
  const cell = (f, v) => { const k = n(f, v); const on = state.rf.field === f && state.rf.verdict === v; return `<button class="rcell${on ? " on" : ""}" data-f="${esc(f)}" data-vd="${esc(v)}"${k ? "" : " disabled"}>${k}</button>`; };
  const list = all.filter(r => (!state.rf.field || r.field === state.rf.field) && (!state.rf.verdict || (r.verdict || "—") === state.rf.verdict));
  const lab = id => byId.get(id)?.lbl || id;
  host.innerHTML = `
    <p class="fignote" style="margin-top:0">The difference from v1.0.0 to ${esc(DS.version)}: <b id="repTotal">${all.length} field repairs</b> on ${new Set(all.map(r => r.record)).size} records, each with the verdict and the page of the paper that justifies it. Click a count to filter. <span class="firstpass">First pass, not yet verified by a second reader.</span></p>
    <div class="rgrid" style="grid-template-columns:minmax(0,1fr) repeat(${verdicts.length + 1},minmax(64px,auto))">
      <span class="rh">field</span>${verdicts.map(v => `<span class="rh">${esc(v)}</span>`).join("")}<span class="rh">all</span>
      ${fields.map(f => `<span class="rf">${esc(FIELD_LBL[f] || f)}</span>${verdicts.map(v => cell(f, v)).join("")}${cell(f, "")}`).join("")}
      <span class="rf"><b>all fields</b></span>${verdicts.map(v => cell("", v)).join("")}${cell("", "")}
    </div>
    <div class="rfilter"><label class="seglbl">Field <select id="rfField" class="sortsel"><option value="">all</option>${fields.map(f => `<option value="${esc(f)}"${f === state.rf.field ? " selected" : ""}>${esc(FIELD_LBL[f] || f)}</option>`).join("")}</select></label>
      <label class="seglbl">Verdict <select id="rfVerdict" class="sortsel"><option value="">all</option>${verdicts.map(v => `<option${v === state.rf.verdict ? " selected" : ""}>${esc(v)}</option>`).join("")}</select></label>
      <span class="figtotal">${list.length} shown</span></div>
    <div class="replist" id="repFields">${list.map(r => `<div class="reprow">
      <div class="reph"><button class="tag link" data-goto="${esc(r.record)}" title="${esc(byId.get(r.record)?.t || r.record)}">${esc(lab(r.record))}</button><b>${esc(FIELD_LBL[r.field] || r.field)}</b><span class="tag v-${esc(r.verdict)}">${esc(r.verdict || "—")}</span><span class="pg">${pageTxt(r.page)}</span></div>
      <div class="repv"><span class="k">v1</span>${esc(fmtVal(r.field, r.v1))}</div>
      <div class="repv on"><span class="k">v2</span>${esc(fmtVal(r.field, r.v2))}</div>
      ${passage(`${r.record}|instrument.${r.field}`)}</div>`).join("")}</div>
    <h3 class="vh3">Location and record repairs</h3>
    <div class="replist" id="repLoc">${(DS.repairs?.location_and_records || []).map(r => `<div class="reprow">
      <div class="reph"><button class="tag link" data-goto="${esc(r.record)}">${esc(lab(r.record))}</button><b>${esc(r.field)}</b><span class="tag">${esc(r.status || "")}</span></div>
      <div class="repv"><span class="k">v1</span>${esc(r.database ?? "—")}</div>
      <div class="repv on"><span class="k">v2</span>${esc(r.text ?? "—")}</div></div>`).join("") || `<div class="fignote">none</div>`}</div>`;
  host.querySelectorAll(".rcell").forEach(b => b.onclick = () => {
    const same = state.rf.field === b.dataset.f && state.rf.verdict === b.dataset.vd;
    state.rf = same ? { field: "", verdict: "" } : { field: b.dataset.f, verdict: b.dataset.vd };
    renderRepairs();
  });
  $("rfField").onchange = e => { state.rf.field = e.target.value; renderRepairs(); };
  $("rfVerdict").onchange = e => { state.rf.verdict = e.target.value; renderRepairs(); };
  host.querySelectorAll("[data-goto]").forEach(b => b.onclick = () => { const p = byId.get(b.dataset.goto); if (p) goSelect(p, "library"); });
}

// ---------------- health ----------------
function healthTiles(tiles) {
  const host = $("healthTiles"); host.innerHTML = "";
  tiles.forEach(t => {
    const el = document.createElement(t.special || t.go ? "button" : "div");
    el.className = `tile ${t.cls}` + (t.special || t.go ? " click" : "");
    el.innerHTML = `<div class="n">${t.n}</div><div class="l">${esc(t.l)}</div>`;
    if (t.special) el.onclick = () => { recordNav(); state.special = t.special; switchView("library"); renderAll(); };
    else if (t.go) el.onclick = t.go;
    host.appendChild(el);
  });
}
function renderHealth() {
  if (V2) return renderHealthV2();
  $("healthMore").innerHTML = "";
  const years = P.map(p => p.y).filter(Boolean);
  const rawStrings = new Set(P.flatMap(p => p.det));
  const incomplete = P.filter(p => p.l0 == null || p.t0 == null).length;
  const nogeom = P.filter(p => p.d == null).length;
  const dmgN = P.filter(p => p.dmg).length;
  const edges = GRAPH?.links?.length ?? "—";
  healthTiles([
    { n: P.length, l: `records · ${Math.min(...years)}–${Math.max(...years)}`, cls: "good" },
    { n: edges, l: "citation edges in corpus", cls: "good" },
    { n: rawStrings.size, l: "raw detection strings to normalize", cls: "warn", go: () => goView("vocab") },
    { n: incomplete, l: "records missing λ- or T-range", cls: "warn", special: "incomplete" },
    { n: nogeom, l: "records without geometry", cls: "warn", special: "nogeom" },
    { n: dmgN, l: "author names with encoding or TeX damage", cls: dmgN ? "crit" : "good", special: "mojibake" },
    { n: "≤" + LINEAGE.instruments, l: `distinct instruments — ${LINEAGE.clusters} same-city citation lineages cover ${LINEAGE.members} records (e.g. one emissometer, several papers)`, cls: "warn", special: "update" },
    { n: LINEAGE.groups, l: "research-group clusters (same city + shared authors) — the true instrument count lies between these two numbers; resolving it is curation work", cls: "warn" },
  ]);
  $("cntHealth").textContent = String((incomplete ? 1 : 0) + (nogeom ? 1 : 0) + (dmgN ? 1 : 0) + 1);
}
function renderHealthV2() {
  const years = P.map(p => p.y).filter(Boolean);
  const reps = DS.repairs?.fields || [];
  const sc = s => P.filter(p => p.scope === s).length;
  const unplaced = P.filter(p => !p.placed);
  const warns = DS.warnings || [];
  const coded = I.filter(isCoded).length, verified = I.filter(x => x.coding?.verified_by).length;
  const recCoded = P.filter(p => p.coding?.state && !/^not/.test(p.coding.state)).length;
  const multi = I.filter(x => x.recs.length > 1).length;
  const c = k => I.filter(x => x.lin === k).length;
  healthTiles([
    { n: P.length, l: `records · ${Math.min(...years)}–${Math.max(...years)} · dataset ${DS.version}`, cls: "good" },
    { n: I.length, l: `instruments — ${multi} with several records (${c("confirmed")} confirmed, ${c("probable")} probable lineages)`, cls: "good", go: () => goView("instruments") },
    { n: GRAPH?.links?.length ?? "—", l: `citation links (v2, rebuilt from the reference lists) · v1 had ${DS.graph_v1?.links?.length ?? "—"}`, cls: "good" },
    { n: reps.length, l: `repaired fields on ${new Set(reps.map(r => r.record)).size} records, ${(DS.repairs?.location_and_records || []).length} location and record repairs — open the list`, cls: "warn", go: () => goView("repairs") },
    { n: sc("in scope"), l: `records in scope · ${sc("marginal")} marginal · ${sc("out of scope")} out of scope${state.scopes.has("out of scope") ? "" : " (hidden by the scope filter)"}`, cls: "good" },
    { n: unplaced.length, l: "records without a place on the map — listed below", cls: unplaced.length ? "warn" : "good", special: unplaced.length ? "noplace" : null },
    { n: `${coded}/${I.length}`, l: `instruments coded (${recCoded} records read), first pass · verified by a second reader: ${verified}`, cls: verified < I.length ? "warn" : "good" },
    { n: warns.length, l: warns.length ? "loader warnings — listed below" : "loader warnings", cls: warns.length ? "crit" : "good" },
  ]);
  const lab = p => `<button class="tag link" data-goto="${esc(p.id)}" title="${esc(p.t)}">${esc(p.lbl)}</button>`;
  $("healthMore").innerHTML =
    (unplaced.length ? `<h3 class="vh3">Records without a place</h3><div class="tagrow">${unplaced.map(lab).join("")}</div>` : "") +
    (warns.length ? `<h3 class="vh3">Loader warnings</h3><ul class="warnlist">${warns.map(w => `<li>${esc(w)}</li>`).join("")}</ul>` : "");
  $("healthMore").querySelectorAll("[data-goto]").forEach(b => b.onclick = () => { const p = byId.get(b.dataset.goto); if (p) goSelect(p, "library"); });
  $("cntHealth").textContent = String([reps.length, unplaced.length, warns.length, I.length - verified].filter(Boolean).length);
}

// ---------------- vocabulary ----------------
function renderVocab() {
  if (V2 && DS.families) return renderVocabV2();
  $("vocabNote").textContent = "Raw method strings as published, grouped by collapsed key — case variants and typos surface together. Mapping raw → controlled terms lands in Phase 2; this view is the queue.";
  const collect = (field, name) => {
    const m = new Map();
    P.forEach(p => p[field].forEach(s => {
      const key = s.toLowerCase().replace(/[^a-z0-9]+/g, "");
      if (!m.has(key)) m.set(key, { name, variants: new Map() });
      const g = m.get(key);
      g.variants.set(s, (g.variants.get(s) || 0) + 1);
    }));
    return [...m.values()];
  };
  const groups = [...collect("det", "detection"), ...collect("tm", "temp-meas"), ...collect("tc", "temp-ctrl")]
    .sort((a, b) => [...b.variants.values()].reduce((x, y) => x + y, 0) - [...a.variants.values()].reduce((x, y) => x + y, 0));
  $("vocabList").innerHTML = groups.map(g => {
    const total = [...g.variants.values()].reduce((x, y) => x + y, 0);
    const vs = [...g.variants.entries()].sort((a, b) => b[1] - a[1])
      .map(([s, n], i) => `<span class="${i ? "variant" : ""}">"${esc(s)}" ×${n}</span>`).join(" · ");
    return `<div class="vocabrow"><span class="field">${g.name}</span><span class="raws">${vs}</span><span class="ct">${total}</span></div>`;
  }).join("");
  $("cntVocab").textContent = String(groups.length);
}
function renderVocabV2() {
  const F = DS.families;
  $("vocabNote").textContent = `Every raw word of the three free-text instrument fields mapped to a family (vocab/families.json, ${F.version || DS.version}). Counts are records using the word, with the ${state.vals === "v1" ? "v1 values as released" : "v2 repaired values"}; «artefact» marks a fragment of a comma-split string. Words marked ? are provisional.`;
  const prov = new Map((F.provisional || []).map(x => [x.token, x.note]));
  const SECTIONS = [["detection", "Detection → family", "det", F.precedence?.detection], ["heating", "Heating (temperature control) → family", "tc", F.precedence?.heating], ["thermometry_classes", "Thermometry (temperature measurement) → class", "tm", null]];
  let html = "", ntok = 0;
  SECTIONS.forEach(([key, title, fld, order]) => {
    const map = F[key]; if (!map) return;
    const use = new Map();
    P.forEach(p => new Set(p[fld]).forEach(t => use.set(t, (use.get(t) || 0) + 1)));
    const fams = new Map();
    Object.entries(map).forEach(([tok, fam]) => { if (!fams.has(fam)) fams.set(fam, []); fams.get(fam).push(tok); ntok++; });
    const unmapped = [...use.keys()].filter(t => !(t in map));
    if (unmapped.length) fams.set("unmapped", unmapped);
    const rank = f => { const i = (order || []).indexOf(f); return f === "unmapped" ? 1e4 : f === "artefact" ? 1e3 : i < 0 ? 500 : i; };
    const famList = [...fams.keys()].sort((a, b) => rank(a) - rank(b) || a.localeCompare(b));
    html += `<h3 class="vh3">${esc(title)}</h3>` + famList.map(fam => {
      const toks = fams.get(fam).slice().sort((a, b) => (use.get(b) || 0) - (use.get(a) || 0) || a.localeCompare(b));
      const nrec = P.filter(p => p[fld].some(t => (map[t] ?? "unmapped") === fam)).length;
      return `<div class="vocabrow"><span class="field vfam">${esc(fam)}</span><span class="raws">${toks.map(t => {
        const n = use.get(t) || 0, pv = prov.get(t);
        return `<span class="${n ? "" : "variant zero"}"${pv ? ` title="${esc(pv)}"` : ""}>"${esc(t)}"${pv ? "?" : ""} ×${n}</span>`;
      }).join(" · ")}</span><span class="ct">${nrec}</span></div>`;
    }).join("");
  });
  $("vocabList").innerHTML = html;
  $("cntVocab").textContent = String(ntok);
}

// ---------------- settings ----------------
const SETTING_DEFS = [
  { grp: "Appearance" },
  { key: "theme", label: "Theme", desc: "Follow macOS, or force light / dark", type: "seg", options: ["system", "light", "dark"] },
  { key: "sidebarMode", label: "Sidebar", desc: "Icons and labels, icons only, or labels only", type: "seg", options: ["both", "icons", "labels"] },
  { grp: "Units & physics" },
  { key: "tempUnit", label: "Temperature unit", desc: "Kelvin or Celsius, everywhere temperatures appear", type: "seg", options: ["K", "C"] },
  { key: "wavenumber", label: "Wavenumbers", desc: "Show spectral ranges also as cm⁻¹ (FTIR convention)", type: "bool" },
  { key: "wien", label: "Wien-peak check", desc: "Tooltips state whether the blackbody emission peak (λ = 2898 µm·K / T) falls inside the instrument's spectral band", type: "bool" },
  { grp: "Tooltips & plots" },
  { key: "verboseTips", label: "Technical tooltips", desc: "Include methods, metrology and physics in hover tooltips", type: "bool" },
  { key: "shadow", label: "Corpus-coverage shadow", desc: "Gray density strip behind fingerprint spans", type: "bool" },
  { grp: "Behavior" },
  { key: "defaultView", label: "View on launch", desc: "Which view opens when the app starts", type: "select", options: null },
];
function settingsChanged() {
  saveSettings(); applyTheme();
  renderData(); renderSettings();
}
function renderSettings() {
  const host = $("settingsHost");
  host.innerHTML = `<h2>Settings</h2><div class="shint">Stored locally; applied immediately.</div>`;
  SETTING_DEFS.forEach(def => {
    if (def.grp) {
      const g = document.createElement("div"); g.className = "setgrp"; g.textContent = def.grp;
      host.appendChild(g); return;
    }
    const row = document.createElement("div"); row.className = "setrow";
    row.innerHTML = `<div><div class="sl">${esc(def.label)}</div><div class="sd">${esc(def.desc)}</div></div>`;
    let ctl;
    if (def.type === "bool") {
      ctl = document.createElement("button");
      ctl.className = "switch"; ctl.setAttribute("role", "switch");
      ctl.setAttribute("aria-checked", SETTINGS[def.key]);
      ctl.title = def.label;
      ctl.onclick = () => { SETTINGS[def.key] = !SETTINGS[def.key]; settingsChanged(); };
    } else if (def.type === "seg") {
      ctl = document.createElement("div"); ctl.className = "seg";
      def.options.forEach(o => {
        const b = document.createElement("button");
        b.textContent = o === "C" ? "°C" : o;
        b.setAttribute("aria-pressed", SETTINGS[def.key] === o);
        b.onclick = () => { SETTINGS[def.key] = o; settingsChanged(); };
        ctl.appendChild(b);
      });
    } else {
      ctl = document.createElement("select");
      (def.options || VIEW_KEYS).forEach(o => {
        const op = document.createElement("option"); op.value = o; op.textContent = o;
        if (SETTINGS[def.key] === o) op.selected = true;
        ctl.appendChild(op);
      });
      ctl.onchange = () => { SETTINGS[def.key] = ctl.value; settingsChanged(); };
    }
    row.appendChild(ctl); host.appendChild(row);
  });
}

// ---------------- views ----------------
// ⌘1…⌘9 follow the sidebar order; keep Help's keyboard list in step.
const VIEW_KEYS = ["instruments", "library", "plane", "timeline", "atlas", "layers", "repairs", "health", "vocab"];
const V2_VIEWS = new Set(["instruments", "layers", "repairs"]);
function switchView(v) {
  if (!document.getElementById("view-" + v)) v = "library";
  state.view = v;
  document.querySelectorAll(".navitem[data-view]").forEach(b => b.classList.toggle("active", b.dataset.view === v));
  document.querySelectorAll(".view").forEach(el => { el.hidden = el.id !== "view-" + v; });
  hideTip();
  if (DS) { renderInspector(); renderCountLine(); }
}

// ---------------- navigation history ----------------
// "Go back to the previous place" — a snapshot is (view, selected record, instrument, special filter, country).
const HIST = { back: [], fwd: [] };
let navLock = false;
const snap = () => ({ view: state.view, sel: state.sel ? state.sel.id : null, inst: state.inst, special: state.special, cc: state.ccFilter });
const sameSnap = (a, b) => a.view === b.view && a.sel === b.sel && a.inst === b.inst && a.special === b.special && a.cc === b.cc;
function updateNavBtns() {
  $("navBack").disabled = !HIST.back.length;
  $("navFwd").disabled = !HIST.fwd.length;
}
// Call BEFORE mutating navigation state; clears the forward stack like a browser.
function recordNav() {
  if (navLock) return;
  const s = snap();
  const last = HIST.back[HIST.back.length - 1];
  if (last && sameSnap(last, s)) return;
  HIST.back.push(s);
  if (HIST.back.length > 200) HIST.back.shift();
  HIST.fwd.length = 0;
  updateNavBtns();
}
function restoreSnap(s) {
  navLock = true;
  if (s.sel && byId.has(s.sel)) state.sel = byId.get(s.sel);
  if (s.inst && byKey.has(s.inst)) state.inst = s.inst;
  state.special = s.special ?? null;
  state.ccFilter = s.cc ?? null;
  switchView(s.view);
  renderAll();
  navLock = false;
  updateNavBtns();
}
function navBack() {
  if (!HIST.back.length) return;
  HIST.fwd.push(snap());
  restoreSnap(HIST.back.pop());
}
function navFwd() {
  if (!HIST.fwd.length) return;
  HIST.back.push(snap());
  restoreSnap(HIST.fwd.pop());
}
// Narrow windows hide the inspector column; a selection then opens it as a slide-over (✕ or Esc closes it).
const narrow = () => matchMedia("(max-width:1020px)").matches;
const openInsp = () => { if (narrow()) document.body.classList.add("insp-open"); };
const closeInsp = () => document.body.classList.remove("insp-open");
// The navigation verbs the whole app routes through:
function goView(v) { if (v !== state.view) recordNav(); closeInsp(); switchView(v); }
function goSelect(p, view) {
  recordNav();
  openInsp();
  state.sel = p;
  if (view && view !== state.view) switchView(view);
  renderAll();
}
function goInst(key) {
  if (!byKey.has(key)) return;
  recordNav();
  openInsp();
  state.inst = key;
  switchView("instruments");
  renderInstruments(); renderInspector();
  $("instList").querySelector(".irow.sel")?.scrollIntoView({ block: "nearest" });
}

// ---------------- command palette ----------------
let palHot = 0;
function palItems(q) {
  const views = VIEW_KEYS.filter(v => V2 || !V2_VIEWS.has(v))
    .filter(v => !q || v.includes(q))
    .map(v => ({ kind: "view", v, txt: `View: ${v}` }));
  const recs = q ? P.filter(p => (p.lbl + " " + p.t).toLowerCase().includes(q)).slice(0, 12)
    : sorted(P).slice(0, 12);
  const insts = V2 && q ? I.filter(x => (x.name + " " + x.city + " " + x.key).toLowerCase().includes(q)).slice(0, 6) : [];
  return [...views.slice(0, 3), ...insts.map(x => ({ kind: "inst", x, txt: "Instrument: " + shortName(x.name), sub: x.city })), ...recs.map(p => ({ kind: "rec", p, txt: p.lbl, sub: p.t }))];
}
function renderPalette() {
  const q = $("palq").value.toLowerCase().trim();
  const items = palItems(q);
  palHot = Math.min(palHot, Math.max(items.length - 1, 0));
  $("palrows").innerHTML = items.map((it, i) =>
    `<div class="palrow${i === palHot ? " hot" : ""}" data-i="${i}"><span>${esc(it.txt)}</span>${it.sub ? `<span class="k">${esc(it.sub.slice(0, 60))}</span>` : ""}</div>`).join("");
  $("palrows").querySelectorAll(".palrow").forEach(el => el.onclick = () => { palHot = +el.dataset.i; palGo(items); });
  return items;
}
function palGo(items) {
  const it = items[palHot]; if (!it) return;
  if (it.kind === "view") goView(it.v);
  else if (it.kind === "inst") goInst(it.x.key);
  else goSelect(it.p, "library");
  $("palette").hidden = true;
}

// ---------------- render root ----------------
function renderAll() {
  renderChips(); renderList(); renderInspector(); renderPlane();
  if (state.view === "instruments") renderInstruments();
}
// everything that depends on the data, the values switch or the scope filter
function renderData() {
  renderAll(); renderTimeline(); renderAtlas(); renderHealth(); renderVocab();
  renderInstruments(); renderLayers(); renderRepairs();
}
function fillHelp() {
  const years = P.map(p => p.y).filter(Boolean);
  const ys = years.length ? `${Math.min(...years)}–${Math.max(...years)}` : "";
  const set = (k, s) => document.querySelectorAll(`[data-k="${k}"]`).forEach(el => { el.textContent = s; });
  set("summary", `${P.length} published emissometer designs, ${ys}` + (V2 ? `, describing ${I.length} instruments (dataset ${DS.version})` : ` (dataset ${DS.version})`));
  const fmtL = v => v >= 10 ? Math.round(v) : +v.toPrecision(2);
  set("laxis", `log ${fmtL(LMIN)}–${fmtL(LMAX)} µm`);
  set("taxis", `${TMIN}–${TMAX} K`);
  $("cntInst").textContent = V2 ? String(I.length) : "—";
  $("cntRepairs").textContent = V2 ? String((DS.repairs?.fields || []).length) : "—";
  document.querySelectorAll(".navitem.v2only").forEach(b => {
    b.classList.toggle("off", !V2);
    b.title = b.dataset.tip + (V2 ? "" : " — needs a v2 dataset");
  });
}

// ---------------- boot ----------------
async function fetchDataset(path) {
  if (invoke) return invoke("load_dataset", { path: path ?? null });
  // browser mode (website demo, headless tests): the same shape, from one JSON file next to the page
  const r = await fetch("data/bundle.json", { cache: "no-store" });
  if (!r.ok) throw new Error(`data/bundle.json: HTTP ${r.status}`);
  return r.json();
}
async function loadData(path) {
  const boot = $("boot");
  boot.classList.remove("err"); boot.style.display = "flex"; boot.textContent = "Loading dataset…";
  try {
    const ds = await fetchDataset(invoke ? path : null);
    DS = ds;
    V2 = String(ds.version || "").startsWith("2");
    Q = ds.quotes ? (ds.quotes.quotes ?? ds.quotes) : null;
    FAMS = V2 && Array.isArray(ds.families?.precedence?.detection) ? ds.families.precedence.detection.slice() : FAMS_V1.slice();
    state.fams = new Set(FAMS); state.vals = "v2"; state.special = null; state.ccFilter = null; state.lsel = null;
    P = ds.papers.map(compact);
    byId = new Map(P.map(p => [p.id, p]));
    if (V2) { attachRepairs(); computeInstruments(); }
    else { I = []; byKey = new Map(); computeLineage(); }
    applyVals();
    computePlaces();
    computeAxes();
    GRAPH = ds.graph;
    computeDensities();
    const byYear = P.slice().sort((a, b) => (a.y ?? 1e9) - (b.y ?? 1e9) || a.lbl.localeCompare(b.lbl));
    state.sel = V2 ? byYear[0] : (byId.get("10.1063/1.2393157") || P[0]);
    state.inst = V2 ? (state.sel?.ik && byKey.has(state.sel.ik) ? state.sel.ik : I[0]?.key ?? null) : null;
    $("dsPath").textContent = ds.bundled ? (invoke ? "bundled copy (read-only)" : "web copy (read-only)") : ds.path;
    $("dsPath").title = ds.path;
    if (path && invoke) { try { localStorage.setItem("emissary.dataset", path); } catch { /* */ } }
    fillHelp();
    renderData(); renderSettings();
    switchView(state.view);
    boot.style.display = "none";
  } catch (e) {
    if (path) { // stored path went stale — fall back to the bundled copy
      try { localStorage.removeItem("emissary.dataset"); } catch { /* */ }
      return loadData(null);
    }
    boot.classList.add("err");
    boot.textContent = "Could not load dataset: " + e + (invoke ? " — use “Open dataset…” to pick the radiometric-emissometers-db checkout." : "");
  }
}

$("q").addEventListener("input", e => { state.q = e.target.value.toLowerCase(); renderList(); });
$("sortSel").addEventListener("change", e => { state.sort = e.target.value; renderList(); });
$("instQ").addEventListener("input", e => { state.iq = e.target.value.toLowerCase().trim(); renderInstruments(); });
$("instSort").addEventListener("change", e => { state.isort = e.target.value; renderInstruments(); });
document.querySelectorAll(".navitem[data-view]").forEach(b => { b.dataset.tip = b.title; b.onclick = () => goView(b.dataset.view); });
if (invoke) {
  $("openDs").onclick = async () => {
    const dir = await T?.dialog?.open?.({ directory: true, title: "Pick the radiometric-emissometers-db folder" });
    if (dir) loadData(dir);
  };
} else $("openDs").hidden = true;
$("navBack").onclick = navBack;
$("navFwd").onclick = navFwd;
window.addEventListener("keydown", e => {
  const pal = $("palette");
  if ((e.metaKey || e.ctrlKey) && e.key >= "1" && e.key <= String(VIEW_KEYS.length)) {
    e.preventDefault(); goView(VIEW_KEYS[+e.key - 1]); return;
  }
  if ((e.metaKey || e.ctrlKey) && e.key === ",") {
    e.preventDefault(); goView("settings"); return;
  }
  if ((e.metaKey || e.ctrlKey) && e.key === "[") { e.preventDefault(); navBack(); return; }
  if ((e.metaKey || e.ctrlKey) && e.key === "]") { e.preventDefault(); navFwd(); return; }
  if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
    e.preventDefault(); pal.hidden = false; $("palq").value = ""; palHot = 0; renderPalette(); $("palq").focus();
  } else if (!pal.hidden) {
    if (e.key === "Escape") pal.hidden = true;
    else if (e.key === "ArrowDown") { e.preventDefault(); palHot++; renderPalette(); }
    else if (e.key === "ArrowUp") { e.preventDefault(); palHot = Math.max(0, palHot - 1); renderPalette(); }
    else if (e.key === "Enter") { e.preventDefault(); palGo(renderPalette()); }
  }
});
$("palq").addEventListener("input", () => { palHot = 0; renderPalette(); });
$("inspClose").onclick = closeInsp;
window.addEventListener("keydown", e => { if (e.key === "Escape" && $("palette").hidden) closeInsp(); });
$("palette").addEventListener("click", e => { if (e.target === $("palette")) $("palette").hidden = true; });
window.matchMedia?.("(prefers-color-scheme: dark)").addEventListener?.("change", () => { if (DS) { renderAll(); renderTimeline(); renderAtlas(); renderLayers(); } });

// version + copyright banner
(async () => {
  let v = null;
  try { v = await T?.app?.getVersion?.(); } catch { /* no bridge */ }
  v = v || APP_VERSION;
  $("appVer").textContent = "Emissary " + v;
  document.querySelectorAll('[data-k="appver"]').forEach(el => { el.textContent = v; });
})();
const COPY_TEXT = `<b>© 2026 Thermophysical Properties of Materials Research Group</b>University of the Basque Country UPV/EHU — owner of the compilation, this app, and the HAIRL emissometer.<br>
<span class="tmono">App: MIT license · Dataset: CC-BY-4.0 (Gabirondo-López, Arredondo &amp; Igartua — Zenodo DOI 10.5281/zenodo.21762418)<br>Conceived &amp; maintained by Jon Gabirondo-López and Josu M. Igartua · click for the full note in Help</span>`;
$("copyBtn").addEventListener("mousemove", e => showTipAt(e, COPY_TEXT));
$("copyBtn").addEventListener("mouseleave", hideTip);
$("copyBtn").addEventListener("click", () => { hideTip(); goView("help"); });

// a small hook for the headless self-test (tests/selftest.mjs) and for debugging in the console
window.emissary = {
  select: id => { const p = byId.get(id); if (p) goSelect(p, "library"); return !!p; },
  info: () => ({ version: DS?.version ?? null, v2: V2, records: P.length, instruments: I.length, vals: state.vals, view: state.view }),
};

applyTheme();
switchView(SETTINGS.defaultView);
let storedDs = null;
try { storedDs = localStorage.getItem("emissary.dataset"); } catch { /* */ }
loadData(storedDs || null);
