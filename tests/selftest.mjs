#!/usr/bin/env node
/* Emissary headless self-test (browser mode).
   Writes src/data/bundle.json with scripts/make_web_bundle.py, serves src/ with python's http.server and drives the
   page with Playwright: the bundled v2 dataset, the same with the private passages when they are on this Mac, and
   the v1 fixture. src/data/ is removed at the end, so a release build never carries it.

   NODE_PATH=/path/to/node_modules node tests/selftest.mjs
   env: CHROME_PATH (headless shell), EMISSARY_QUOTES (evidence-quotes.json; default: the T04 workspace's private copy)
   exit code 1 on any failure; screenshots of every view (v2, 1280×820) under tests/shots/ */

import { createRequire } from "node:module";
import { spawn, execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, rmSync } from "node:fs";
import net from "node:net";
import path from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
let chromium;
try { ({ chromium } = require("playwright")); }
catch { ({ chromium } = require("/Users/User/.npm/_npx/705bc6b22212b352/node_modules/playwright")); }

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const SRC = path.join(ROOT, "src");
const BUNDLE = path.join(SRC, "data", "bundle.json");
const SHOTS = path.join(ROOT, "tests", "shots");
const V2DATA = path.join(ROOT, "src-tauri", "resources", "data");
const V1DATA = path.join(ROOT, "src-tauri", "tests", "fixtures", "v1");
const QUOTES = process.env.EMISSARY_QUOTES || path.resolve(ROOT, "..", "..", "work", "v2", "out", "private", "evidence-quotes.json");
const CHROME = process.env.CHROME_PATH || "/Users/User/Library/Caches/ms-playwright/chromium_headless_shell-1243/chrome-headless-shell-mac-x64/chrome-headless-shell";
const SIZES = [[1280, 820], [980, 620]];
const DEFAULT_SCOPES = new Set(["in scope", "marginal"]);
const SCOPE_ORDER = ["in scope", "marginal", "out of scope"];

const results = [];
function check(run, name, ok, detail = "") {
  results.push({ run, name, ok: !!ok, detail });
  console.log(`${ok ? "  ok  " : "  FAIL"} [${run}] ${name}${detail ? " — " + detail : ""}`);
}

const freePort = () => new Promise((res, rej) => {
  const s = net.createServer(); s.unref(); s.on("error", rej);
  s.listen(0, "127.0.0.1", () => { const { port } = s.address(); s.close(() => res(port)); });
});
async function waitHttp(url, ms = 10000) {
  const t0 = Date.now();
  while (Date.now() - t0 < ms) {
    try { const r = await fetch(url); if (r.ok) return; } catch { /* not yet */ }
    await new Promise(r => setTimeout(r, 120));
  }
  throw new Error("server did not start: " + url);
}
function makeBundle(dataDir, quotes) {
  const args = [path.join(ROOT, "scripts", "make_web_bundle.py"), dataDir, BUNDLE];
  if (quotes) args.push("--with-quotes", quotes);
  execFileSync("python3", args, { stdio: "inherit" });
  return JSON.parse(readFileSync(BUNDLE, "utf8"));
}

async function openPage(browser, base, [w, h], run) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, colorScheme: "light" });
  const page = await ctx.newPage();
  const errors = [];
  page.on("console", m => { if (m.type() === "error") errors.push("console: " + m.text()); });
  page.on("pageerror", e => errors.push("pageerror: " + e.message));
  await page.goto(base + "/index.html");
  await page.waitForFunction(() => getComputedStyle(document.getElementById("boot")).display === "none", null, { timeout: 20000 })
    .catch(async () => errors.push("boot never finished: " + await page.textContent("#boot")));
  return { ctx, page, errors, run };
}
const views = page => page.$$eval(".navitem[data-view]", els => els.map(e => e.dataset.view));
async function goView(page, v) { await page.click(`.navitem[data-view="${v}"]`); await page.waitForTimeout(60); }
// a view is "rendered" when it is visible, has content, and nothing in it scrolls sideways
const viewState = (page, v) => page.evaluate(v => {
  const el = document.getElementById("view-" + v);
  if (!el || el.hidden) return { visible: false };
  const svgMarks = [...el.querySelectorAll("svg")].reduce((n, s) => n + s.childElementCount, 0);
  const wide = [...el.querySelectorAll("*")].filter(c => c.scrollWidth > c.clientWidth + 1 && getComputedStyle(c).overflowX !== "hidden" && getComputedStyle(c).overflowX !== "visible" && c.clientWidth > 0).length;
  return { visible: true, text: el.innerText.trim().length, svgMarks, sideways: el.scrollWidth > el.clientWidth + 1, wide, needv2: !!el.querySelector(".needv2") };
}, v);
const num = s => +(String(s).match(/\d+/) || [NaN])[0];

async function everyView(browser, base, run, { v2, shots }) {
  for (const size of SIZES) {
    const { ctx, page, errors } = await openPage(browser, base, size, run);
    const tag = `${size[0]}×${size[1]}`;
    for (const v of await views(page)) {
      await goView(page, v);
      const s = await viewState(page, v);
      const content = s.visible && (s.text > 20 || s.svgMarks > 5);
      check(run, `view ${v} renders at ${tag}`, content && !s.sideways && !s.wide,
        !s.visible ? "not visible" : `text ${s.text}, svg ${s.svgMarks}${s.sideways ? ", scrolls sideways" : ""}${s.wide ? `, ${s.wide} inner sideways scrollers` : ""}`);
      if (!v2 && ["instruments", "layers", "repairs"].includes(v)) check(run, `view ${v} says it needs a v2 dataset (${tag})`, s.needv2);
      if (shots && size[0] === 1280) {
        mkdirSync(SHOTS, { recursive: true });
        await page.screenshot({ path: path.join(SHOTS, `${v}.png`) });
      }
    }
    check(run, `no console or page errors at ${tag}`, !errors.length, errors.slice(0, 3).join(" | "));
    await ctx.close();
  }
}

async function v2Checks(browser, base, ds, run, withQuotes) {
  const { ctx, page, errors } = await openPage(browser, base, SIZES[0], run);
  const shown = ds.papers.filter(p => DEFAULT_SCOPES.has(p.scope?.value));
  const keys = new Set(shown.map(p => p.instrument_key));

  // Library count = records shown with the default scope filter
  await goView(page, "library");
  const rows = await page.$$eval("#view-library .row", r => r.length);
  const line = await page.textContent("#countLine");
  check(run, "Library rows = records in scope + marginal", rows === shown.length, `${rows} rows, expected ${shown.length}`);
  check(run, "Library count line agrees with the rows", num(line) === rows, line);
  check(run, "repaired records carry a mark in the Library", (await page.$$eval("#view-library .row .rmark", r => r.length)) > 0);

  // Instruments view lists every instrument of the data
  await goView(page, "instruments");
  const nInst = await page.$$eval("#instList .irow", r => r.length);
  check(run, "Instruments lists every instrument", nInst === ds.instruments.length, `${nInst} listed, ${ds.instruments.length} in the data`);
  await page.click("#instList .irow:nth-child(2)");
  const insp = await page.textContent("#inspector");
  check(run, "instrument inspector shows the variables and «verified by: not yet»", /V05/.test(insp) && /V15/.test(insp) && /verified by: not yet/i.test(insp));
  await page.fill("#instQ", "leioa");
  const nLeioa = await page.$$eval("#instList .irow", r => r.length);
  check(run, "instrument search narrows the list", nLeioa >= 1 && nLeioa < nInst, `${nLeioa} for «leioa»`);
  await page.fill("#instQ", "");

  // unit switch in the plane and the timeline
  for (const [view, id, host] of [["plane", "planeTotal", "planeLegend"], ["timeline", "timeTotal", "timeLegend"]]) {
    await goView(page, view);
    const a = await page.textContent("#" + id);
    await page.click(`#${host} .unitseg button[data-v="instruments"]`);
    const b = await page.textContent("#" + id);
    await page.click(`#${host} .unitseg button[data-v="records"]`);
    check(run, `${view}: unit switch records → instruments`, num(a) === shown.length && /records/.test(a) && num(b) === keys.size && /instruments/.test(b),
      `«${a}» → «${b}», expected ${shown.length} records → ${keys.size} instruments`);
  }

  // v1 / v2 switch changes a repaired temperature range
  const rep = ds.repairs.fields.find(r => r.field === "temperature_range_K" && Array.isArray(r.v1) && Array.isArray(r.v2) &&
    r.v1.every(x => x != null) && r.v2.every(x => x != null) && JSON.stringify(r.v1) !== JSON.stringify(r.v2));
  await page.evaluate(id => window.emissary.select(id), rep.record);
  const t2 = await page.textContent("#insRanges");
  await page.click('#valSeg button[data-v="v1"]');
  const t1 = await page.textContent("#insRanges");
  const both = await page.$$eval("#inspector .rep", els => els.map(e => e.innerText).join(" | "));
  await page.click('#valSeg button[data-v="v2"]');
  check(run, `v1/v2 switch changes the T range of ${rep.record}`, t1 !== t2 && t1.includes(String(rep.v1[1])) && t2.includes(String(rep.v2[1])), `v2 «${t2.trim()}» → v1 «${t1.trim()}»`);
  check(run, "inspector shows both values and the verdict of the repair", /v1/.test(both) && /v2/.test(both) && /(corrected|incomplete)/.test(both));

  // Repairs view
  await goView(page, "repairs");
  const repTotal = await page.textContent("#repTotal");
  const repRows = await page.$$eval("#repFields .reprow", r => r.length);
  check(run, "Repairs shows the number of field repairs", num(repTotal) === ds.repairs.fields.length && repRows === ds.repairs.fields.length, `«${repTotal}», ${repRows} rows, ${ds.repairs.fields.length} in the data`);
  const locRows = await page.$$eval("#repLoc .reprow", r => r.length);
  check(run, "Repairs lists the location and record repairs", locRows === ds.repairs.location_and_records.length, `${locRows}`);

  // Layers view: the V05 bar sums to the coded instruments in scope
  const best = i => Object.values(i.scope || {}).sort((a, b) => SCOPE_ORDER.indexOf(a) - SCOPE_ORDER.indexOf(b))[0];
  const coded = ds.instruments.filter(i => Object.keys(i.layers || {}).length && DEFAULT_SCOPES.has(best(i))).length;
  await goView(page, "layers");
  const v05 = await page.$$eval('.lbar[data-v="V05"] .lseg', s => s.reduce((a, e) => a + +e.dataset.n, 0));
  check(run, "Layers: the V05 bar sums to the coded instruments in scope", v05 === coded, `${v05}, expected ${coded}`);
  await page.click('.lbar[data-v="V05"] .lseg');
  const listed = await page.$$eval(".linst [data-inst]", b => b.length);
  check(run, "Layers: clicking a segment lists its instruments", listed > 0, `${listed}`);

  if (withQuotes) {
    await goView(page, "repairs");
    const pq = await page.$$eval("#repairsHost .passage", b => b.length);
    check(run, "passages appear in Repairs when the folder carries them", pq > 0, `${pq}`);
    await goView(page, "instruments");
    await page.click("#qToggle");
    const iq = await page.$$eval("#inspector .passage", b => b.length);
    check(run, "«show passages» opens the instrument's quotes", iq > 0, `${iq}`);
  } else {
    await goView(page, "instruments");
    check(run, "no passages toggle without the private quotes", !(await page.$("#qToggle")));
  }
  check(run, "no console or page errors during the checks", !errors.length, errors.slice(0, 3).join(" | "));
  await ctx.close();
}

async function v1Checks(browser, base, ds, run) {
  const { ctx, page, errors } = await openPage(browser, base, SIZES[0], run);
  await goView(page, "library");
  const rows = await page.$$eval("#view-library .row", r => r.length);
  check(run, "v1 Library lists every record", rows === ds.papers.length, `${rows}`);
  check(run, "v1 has no scope or values switch", await page.$eval("#v2facets", e => e.hidden));
  const fams = await page.$$eval("#famChips .chip", c => c.length);
  check(run, "v1 keeps the six detection families", fams === 6, `${fams}`);
  await goView(page, "health");
  const health = await page.textContent("#healthTiles");
  check(run, "v1 Health keeps its tiles (distinct-instrument bound)", /distinct instruments/.test(health));
  await goView(page, "atlas");
  const a = await page.textContent("#atlasTotal");
  check(run, "v1 Atlas counts lineage instruments by default", /instruments/.test(a), a);
  check(run, "no console or page errors (v1)", !errors.length, errors.slice(0, 3).join(" | "));
  await ctx.close();
}

async function main() {
  const browser = await chromium.launch({ executablePath: CHROME, headless: true });
  const port = await freePort();
  const base = `http://127.0.0.1:${port}`;
  const server = spawn("python3", ["-m", "http.server", String(port), "--bind", "127.0.0.1", "--directory", SRC], { stdio: "ignore" });
  try {
    await waitHttp(base + "/index.html");
    let ds = makeBundle(V2DATA);
    await everyView(browser, base, "v2", { v2: true, shots: true });
    await v2Checks(browser, base, ds, "v2", false);
    if (existsSync(QUOTES)) {
      ds = makeBundle(V2DATA, QUOTES);
      await v2Checks(browser, base, ds, "v2+passages", true);
    } else console.log(`  (no private passages at ${QUOTES}; that run is skipped)`);
    ds = makeBundle(V1DATA);
    await everyView(browser, base, "v1", { v2: false, shots: false });
    await v1Checks(browser, base, ds, "v1");
  } catch (e) {
    check("run", "self-test completed", false, String(e && e.stack || e));
  } finally {
    server.kill();
    await browser.close();
    rmSync(path.join(SRC, "data"), { recursive: true, force: true });
  }
  const failed = results.filter(r => !r.ok);
  console.log(`\nEmissary self-test: ${results.length - failed.length}/${results.length} checks passed` +
    (failed.length ? `; FAILED: ${failed.map(f => `[${f.run}] ${f.name}`).join("; ")}` : "") + `; screenshots in ${path.relative(ROOT, SHOTS)}/`);
  process.exit(failed.length ? 1 : 0);
}
main();
