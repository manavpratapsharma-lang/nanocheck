// End-to-end test of the real Electron app.
//
// Starts NanoCheck, clicks through it like a person would, checks the
// important behaviour, runs axe-core accessibility checks on every page and
// saves a screenshot of each screen to e2e/screenshots/.
//
// Run with: npm run e2e   (on Linux without a display: xvfb-run -a npm run e2e)

import { _electron as electron } from "playwright";
import { createRequire } from "node:module";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import zlib from "node:zlib";
import path from "node:path";
import { fileURLToPath } from "node:url";

const AXE_SRC = fs.readFileSync(createRequire(import.meta.url).resolve("axe-core/axe.min.js"), "utf8");
const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const SHOTS = path.join(ROOT, "e2e", "screenshots");
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), "nanocheck-e2e-"));
fs.mkdirSync(SHOTS, { recursive: true });

const results = [];
const a11y = [];
async function step(name, fn) {
  const t = Date.now();
  try { await fn(); results.push({ name, ok: true, ms: Date.now() - t }); console.log("  ok    " + name); }
  catch (e) { results.push({ name, ok: false, error: e.message }); console.log("  FAIL  " + name + "\n        " + e.message.split("\n")[0]); }
}

const args = [ROOT];
if (process.getuid && process.getuid() === 0) args.push("--no-sandbox"); // CI containers run as root

const app = await electron.launch({
  args,
  env: { ...process.env, XDG_CONFIG_HOME: TMP, APPDATA: TMP, ELECTRON_DISABLE_SECURITY_WARNINGS: "1" }
});
const page = await app.firstWindow();
const errors = [];
page.on("pageerror", e => errors.push(e.message));
page.on("console", m => { if (m.type() === "error") errors.push(m.text()); });

const go = async name => { await page.click(`nav button[data-go="${name}"]`); await page.waitForTimeout(250); };
const shot = name => page.screenshot({ path: path.join(SHOTS, name + ".png") });
async function axe(label) {
  // axe is injected through the debugger protocol, which the app's strict
  // content security policy does not block, so the policy stays as shipped.
  if (!(await page.evaluate(() => typeof window.axe))) await page.evaluate(AXE_SRC);
  if ((await page.evaluate(() => typeof window.axe)) !== "object") await page.evaluate(AXE_SRC);
  const r = await page.evaluate(() => window.axe.run(document, { runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21aa"] } }));
  for (const v of r.violations) a11y.push({ page: label, id: v.id, impact: v.impact, help: v.help, nodes: v.nodes.length,
    detail: v.nodes.slice(0, 40).map(n => (n.target || []).join(" ") + " :: " + String(n.failureSummary || "").replace(/\s+/g, " ").slice(0, 160)) });
}

// The class file the validation panel and the report both read their figures
// from, so the test asserts against the data rather than a second copy of it.
const spanlastic = JSON.parse(fs.readFileSync(path.join(ROOT, "classes", "spanlastic.json"), "utf8"));

// Pull the readable text back out of a saved PDF, so the test reads the
// artefact a user keeps rather than the page it was printed from. printToPDF
// compresses its content streams and embeds subset fonts, so each font's
// ToUnicode table is needed to turn the glyph codes it draws back into
// characters. Enough to find a sentence; not a general PDF parser.
//
// The words come back without their spaces, because the report's fonts draw no
// space glyph and position each run instead. Callers match on text with the
// whitespace removed, which is why DESPACE exists below.
function pdfText(buf) {
  const raw = buf.toString("latin1");
  const stats = { objects: 0, streams: 0, fonts: 0, cmaps: 0, draws: 0 };

  // Every "N 0 obj ... endobj", with its stream inflated where it has one.
  const objs = new Map();
  for (const m of raw.matchAll(/(\d+)\s+0\s+obj\b/g)) {
    const start = m.index + m[0].length;
    const end = raw.indexOf("endobj", start);
    if (end === -1) continue;
    const body = raw.slice(start, end);
    let data = null;
    const sm = /stream\r?\n/.exec(body);
    if (sm) {
      const from = start + sm.index + sm[0].length;
      try { data = zlib.inflateSync(buf.subarray(from, raw.indexOf("endstream", from))).toString("latin1"); }
      catch { data = null; }
      if (data) stats.streams++;
    }
    objs.set(m[1], { body, data });
  }

  // Dictionaries can also be packed inside an object stream, where the plain
  // scan above cannot see them. Unpack those too: the inflated stream starts
  // with /N pairs of object number and offset, then the objects themselves.
  for (const [, o] of [...objs]) {
    if (!o.data || !/\/Type\s*\/ObjStm/.test(o.body)) continue;
    const n = +(/\/N\s+(\d+)/.exec(o.body) || [])[1];
    const first = +(/\/First\s+(\d+)/.exec(o.body) || [])[1];
    if (!n || !Number.isFinite(first)) continue;
    const head = [...o.data.slice(0, first).matchAll(/(\d+)\s+(\d+)/g)].slice(0, n);
    head.forEach(([, num, off], i) => {
      const to = i + 1 < head.length ? first + +head[i + 1][2] : o.data.length;
      if (!objs.has(num)) objs.set(num, { body: o.data.slice(first + +off, to), data: null });
    });
  }
  stats.objects = objs.size;

  // The codes one font draws with, mapped to the characters they stand for.
  const cmapOf = n => {
    const o = objs.get(n);
    const ref = o && /\/ToUnicode\s+(\d+)\s+0\s+R/.exec(o.body);
    const src = ref && objs.get(ref[1]);
    if (!src || !src.data) return null;
    const map = new Map();
    for (const b of src.data.matchAll(/beginbfchar([\s\S]*?)endbfchar/g))
      for (const p of b[1].matchAll(/<([0-9A-Fa-f]+)>\s*<([0-9A-Fa-f]+)>/g))
        map.set(p[1].toUpperCase(), String.fromCharCode(parseInt(p[2].slice(0, 4), 16)));
    for (const b of src.data.matchAll(/beginbfrange([\s\S]*?)endbfrange/g))
      for (const p of b[1].matchAll(/<([0-9A-Fa-f]+)>\s*<([0-9A-Fa-f]+)>\s*<([0-9A-Fa-f]+)>/g)) {
        const lo = parseInt(p[1], 16), hi = parseInt(p[2], 16), to = parseInt(p[3].slice(0, 4), 16);
        for (let c = lo; c <= hi && c - lo < 256; c++)
          map.set(c.toString(16).toUpperCase().padStart(p[1].length, "0"), String.fromCharCode(to + c - lo));
      }
    stats.cmaps++;
    return map;
  };

  // A resource name like /F4 means whatever the page using it says it means,
  // and two pages can give the same name to different fonts. So the tables are
  // collected per page rather than into one map, which would decode the second
  // page's text with the first page's alphabet.
  const fontsIn = dict => {
    const m = new Map();
    const fd = /\/Font\s*(?:<<([^>]*)>>|(\d+)\s+0\s+R)/.exec(dict || "");
    const body = !fd ? null : fd[1] !== undefined ? fd[1] : (objs.get(fd[2]) || {}).body;
    for (const f of (body || "").matchAll(/\/([^\s/]+)\s+(\d+)\s+0\s+R/g)) {
      const c = cmapOf(f[2]);
      if (c) m.set(f[1], c);
    }
    return m;
  };

  const pages = [];
  for (const o of objs.values()) {
    if (!/\/Type\s*\/Page[^s]/.test(o.body)) continue;
    const res = /\/Resources\s*(?:<<([\s\S]*)|(\d+)\s+0\s+R)/.exec(o.body);
    const dict = !res ? "" : res[1] !== undefined ? res[1] : (objs.get(res[2]) || {}).body;
    const map = fontsIn(dict);
    for (const c of o.body.matchAll(/\/Contents\s+(?:(\d+)\s+0\s+R|\[([^\]]*)\])/g))
      for (const n of c[1] ? [c[1]] : [...c[2].matchAll(/(\d+)\s+0\s+R/g)].map(x => x[1])) {
        const data = (objs.get(n) || {}).data;
        if (data) pages.push({ data, map });
      }
    stats.fonts += map.size;
  }
  // Nothing recognisable as a page: fall back to every stream that draws text,
  // with every font table found, and say so rather than return silence.
  if (!pages.length) {
    const all = new Map();
    for (const o of objs.values()) for (const [k, v] of fontsIn(o.body)) if (!all.has(k)) all.set(k, v);
    for (const o of objs.values()) if (o.data && /T[jJ]/.test(o.data)) pages.push({ data: o.data, map: all });
    stats.fonts = all.size;
    stats.pagesFound = false;
  }
  stats.pages = pages.length;

  // Walk the page content, decoding what each show operator draws with the font
  // in force. A string may be hex or literal, and may be drawn one at a time
  // with Tj or batched into a TJ array; which of those a build of Chromium
  // emits is not fixed, so all of them are read.
  const decode = (s, hex, map) => {
    let t = "";
    if (hex) {
      const hx = s.replace(/[^0-9A-Fa-f]/g, "").toUpperCase();
      for (let i = 0; i < hx.length; i += 2) {
        const code = hx.slice(i, i + 2);
        t += map ? (map.get(code) || map.get(hx.slice(i, i + 4)) || "") : "";
      }
    } else {
      const lit = s.replace(/\\([nrtbf()\\])/g, (_, c) => ({ n: "\n", r: "", t: " ", b: "", f: "" }[c] ?? c))
        .replace(/\\([0-7]{1,3})/g, (_, o) => String.fromCharCode(parseInt(o, 8)));
      for (const ch of lit) {
        const code = ch.charCodeAt(0).toString(16).toUpperCase().padStart(2, "0");
        t += map && map.has(code) ? map.get(code) : (map ? "" : ch);
      }
    }
    return t;
  };

  let out = "";
  for (const { data, map: pageFonts } of pages) {
    let map = null;
    const op = /\/([^\s/]+)\s+[\d.-]+\s+Tf|<([0-9A-Fa-f\s]*)>\s*Tj|\(((?:\\.|[^\\()])*)\)\s*Tj|\[([^\]]*)\]\s*TJ|\bT[dD*]\b/g;
    for (const t of data.matchAll(op)) {
      if (t[1] !== undefined) map = pageFonts.get(t[1]) || null;
      else if (t[2] !== undefined) { out += decode(t[2], true, map); stats.draws++; }
      else if (t[3] !== undefined) { out += decode(t[3], false, map); stats.draws++; }
      else if (t[4] !== undefined) {
        for (const s of t[4].matchAll(/<([0-9A-Fa-f\s]*)>|\(((?:\\.|[^\\()])*)\)/g))
          out += s[1] !== undefined ? decode(s[1], true, map) : decode(s[2], false, map);
        stats.draws++;
      } else out += " ";
    }
    out += "\n";
  }
  return { text: out, stats };
}

// Spaces come back out of a PDF unreliably, and a font that has ligature
// glyphs draws "confidence" as con- followed by one ﬁ glyph, which its table
// honestly reports as U+FB01. Which fonts a machine has decides whether that
// happens, so a search for "specificity" finds nothing on one machine and the
// sentence on another. Both sides of a comparison go through this.
const LIGATURES = { "\uFB00": "ff", "\uFB01": "fi", "\uFB02": "fl", "\uFB03": "ffi", "\uFB04": "ffl", "\uFB05": "ft", "\uFB06": "st" };
const DESPACE = s => s.replace(/[\uFB00-\uFB06]/g, c => LIGATURES[c]).replace(/\s+/g, "");

// Native file dialogs cannot be clicked by a test, so answer them from here.
async function answerSaveDialog(filePath) {
  await app.evaluate(({ dialog }, fp) => { dialog.showSaveDialog = async () => ({ canceled: false, filePath: fp }); }, filePath);
}
async function answerOpenDialog(filePath) {
  await app.evaluate(({ dialog }, fp) => { dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [fp] }); }, filePath);
}

console.log("NanoCheck end-to-end");

await step("starts and shows the check screen", async () => {
  await page.waitForSelector("#classSel option", { state: "attached", timeout: 20000 });
  await page.waitForFunction(() => document.querySelector("#splash")?.dataset.done === "1", null, { timeout: 10000 });
  assert.match(await page.textContent("#ver"), /^v\d+\.\d+\.\d+/);
});

await step("uses the bundled fonts, not a system fallback", async () => {
  const ok = await page.evaluate(async () => { await document.fonts.ready; return document.fonts.check('16px "Atkinson Next"'); });
  assert.equal(ok, true);
});

await step("the worked example (the real failed protocol) fails", async () => {
  await page.click("#demoBtn");
  await page.waitForFunction(() => /FAIL/.test(document.querySelector("#verdict").className), null, { timeout: 10000 });
  await page.waitForTimeout(1500);
  await shot("01-check-fail");
});

await step("shows what to change so it forms", async () => {
  const txt = await page.textContent("#fixes");
  assert.match(txt, /What to change so it forms/);
});

await step("material fields search instead of dropping down", async () => {
  const field = page.locator('[data-k="name"][data-i="1"]');
  assert.equal(await field.evaluate(n => n.tagName), "INPUT");
  await field.fill("");
  await field.click();
  await page.waitForSelector(".ta[data-on] .ta-row.sug", { timeout: 5000 });
  const suggested = await page.locator(".ta[data-on] .ta-row").count();
  assert.ok(suggested > 0, "an empty field offers the class's usual materials");
  await field.fill("sorbitan mono");
  await page.waitForSelector(".ta[data-on] .ta-row", { timeout: 5000 });
  const txt = await page.locator(".ta[data-on]").first().textContent();
  assert.match(txt, /Span/, "an alias finds the material");
  assert.match(txt, /HLB/, "the suggestion shows the numbers the engine will use");
  await shot("05-material-search");
});

await step("a material not on the list can be added and is then used", async () => {
  const field = page.locator('[data-k="name"][data-i="2"]');
  await field.fill("Kolliphor P 188 lab stock");
  await page.waitForSelector(".addmat:not([hidden]) .linkbtn", { timeout: 5000 });
  await page.click(".addmat:not([hidden]) .linkbtn");
  await page.waitForSelector("#matDlg[open]");
  await page.fill("#matHlb", "29");
  await page.fill("#matDens", "1.06");
  await page.selectOption("#matState", "solid");
  await page.fill("#matSrc", "supplier data sheet");
  await shot("06-add-material");
  await page.click('#matDlg button[value="ok"]');
  await page.waitForFunction(() => !document.querySelector("#matDlg").open, null, { timeout: 10000 });
  const stored = JSON.parse(fs.readFileSync(path.join(TMP, "NanoCheck", "materials.json"), "utf8"));
  assert.equal(stored["Kolliphor P 188 lab stock"].hlb, 29);
  await field.fill("");
  await field.fill("Kolliphor P 188");
  await page.waitForSelector(".ta[data-on] .ta-row", { timeout: 5000 });
  assert.match(await page.locator(".ta[data-on]").first().textContent(), /HLB 29/);
});

await step("accessibility: check screen", () => axe("check"));

await step("downloads a PDF report", async () => {
  const fp = path.join(TMP, "report.pdf");
  await answerSaveDialog(fp);
  await page.click("#pdfBtn");
  await page.waitForFunction(() => document.querySelector("#pdfBtn").textContent.includes("Saved"), null, { timeout: 20000 });
  const head = fs.readFileSync(fp).subarray(0, 5).toString();
  assert.equal(head, "%PDF-");
});

// The report is not a screenshot of the window. buildReportHtml in renderer.js
// writes its own document and main.js prints that offscreen, so the figures in
// the PDF are a separate copy of the text and can drift away from the screen.
// This reads them back out of the saved file, which is the artefact people keep.
await step("the PDF report carries the held-out specificity figure", async () => {
  // Saved beside the screenshots, not in the temporary directory, because the
  // report is as much a thing to look at before calling a change done as the
  // screens are, and CI keeps that folder.
  const fp = path.join(SHOTS, "report.pdf");
  await answerSaveDialog(fp);
  await page.click("#pdfBtn");
  await page.waitForFunction(() => document.querySelector("#pdfBtn").textContent.includes("Saved"), null, { timeout: 20000 });
  const { text: raw, stats } = pdfText(fs.readFileSync(fp));
  const text = DESPACE(raw);
  const spec = Math.round(spanlastic.validation.specificity_lopo * 100);
  // On a failure, say what the file looked like. A PDF this test cannot read is
  // a problem with the reader, not with the report, and the two need telling
  // apart from a log.
  // On a failure, say what the file looked like. A PDF this test cannot read is
  // a problem with the reader, not with the report, and the two need telling
  // apart from a log.
  const near = text.indexOf("Confidence");
  const seen = `read ${text.length} characters from ${JSON.stringify(stats)}` +
    `; text ${JSON.stringify(near === -1 ? text.slice(0, 240) : text.slice(near, near + 240))}`;
  assert.ok(text.length > 500, `no text could be read back out of the PDF: ${seen}`);
  assert.ok(text.includes(DESPACE(`validated at ${spec} percent specificity on held-out papers`)),
    `the saved report should state ${spec} percent specificity, the figure in classes/spanlastic.json: ${seen}`);
  assert.ok(!text.includes(DESPACE("has had no held-out validation")),
    "spanlastic has been validated, so the report must not say otherwise");
  assert.ok(!text.includes(DESPACE("has not been re-run")),
    "the stale 'leave one paper out has not been re-run' line must not reach the PDF");
});

await step("saves a password-protected project", async () => {
  const fp = path.join(TMP, "locked.nanocheck");
  await answerSaveDialog(fp);
  await page.click("#projSaveBtn");
  await page.waitForSelector("#pwDlg[open]");
  await page.fill("#pw1", "short");
  await page.fill("#pw2", "short");
  await page.click("#pwOk");
  assert.match(await page.textContent("#pwErr"), /at least 8/);
  await page.fill("#pw1", "lab-secret-42");
  await page.fill("#pw2", "lab-secret-42");
  await shot("02-password-dialog");
  await page.click("#pwOk");
  await page.waitForFunction(() => document.querySelector("#projSaveBtn").textContent.includes("password"), null, { timeout: 15000 });
  const raw = fs.readFileSync(fp, "utf8");
  assert.ok(raw.includes('"encrypted": true'));
  assert.ok(!raw.includes("Span 60"), "recipe must not be readable in the file");
});

await step("refuses the wrong password, opens with the right one", async () => {
  await page.click("#clearBtn");
  await answerOpenDialog(path.join(TMP, "locked.nanocheck"));
  await page.click("#projOpenBtn");
  await page.waitForSelector("#pwDlg[open]");
  await page.fill("#pw1", "not-the-password");
  await page.click("#pwOk");
  await page.waitForSelector("#pwDlg[open]", { timeout: 15000 });
  assert.match(await page.textContent("#errors"), /password does not open/);
  await page.fill("#pw1", "lab-secret-42");
  await page.click("#pwOk");
  await page.waitForFunction(() => /FAIL/.test(document.querySelector("#verdict").className), null, { timeout: 15000 });
  const span = await page.inputValue('[data-k="amount"][data-i="1"]');
  assert.equal(span, "8");
});

await step("Ask Claude is hidden until turned on", async () => {
  assert.equal(await page.isVisible("#ask"), false);
});

await step("settings page saves a key without showing it again", async () => {
  await go("settings");
  await page.check("#clEnabled");
  await page.fill("#clKey", "sk-ant-api03-" + "x".repeat(40));
  await page.click("#clSave");
  await page.waitForSelector("#clMsg .okline");
  assert.equal(await page.inputValue("#clKey"), "");
  await shot("03-settings");
  await axe("settings");
  const stored = fs.readFileSync(path.join(TMP, "NanoCheck", "claude.json"), "utf8");
  assert.ok(!stored.includes("sk-ant-api03"), "key must not be stored in plain text");
});

await step("Ask Claude explains the result (network answered by the test)", async () => {
  await app.evaluate(() => {
    globalThis.fetch = async (url, init) => {
      const body = JSON.parse(init.body);
      globalThis.__lastClaude = body;
      return { ok: true, status: 200, json: async () => ({ model: body.model,
        content: [{ type: "text", text: "Your edge activator is far above the range that formed.\n\nCut the Tween 80 first." }] }) };
    };
  });
  await go("check");
  await page.waitForSelector("#ask:not([hidden])");
  await page.fill("#askQ", "Why did it fail?");
  await page.click("#askBtn");
  await page.waitForSelector("#askOut p");
  assert.match(await page.textContent("#askOut"), /edge activator/);
  const sent = await app.evaluate(() => globalThis.__lastClaude);
  assert.match(sent.messages[0].content, /NanoCheck verdict: FAIL/);
  assert.ok(!JSON.stringify(sent).includes("sk-ant"), "the key belongs in a header, never the body");
  await page.locator("#ask").scrollIntoViewIfNeeded();
  await shot("04-ask-claude");
});

// The validation panel is where the held-out figures are read, and it had no
// assertion of its own. Every number here comes from classes/spanlastic.json,
// so the test compares the screen against that file rather than a literal.
await step("the validation panel states the held-out specificity and the honest sensitivity", async () => {
  await go("reference");
  await page.waitForSelector("#refBody .stat");
  const text = await page.textContent("#refBody");
  const V = spanlastic.validation;
  assert.ok(text.includes(Math.round(V.specificity_lopo * 100) + "%"),
    `the panel should show ${Math.round(V.specificity_lopo * 100)}% specificity`);
  assert.ok(text.includes(`${V.passed} / ${V.total}`),
    `the panel should show ${V.passed} / ${V.total} formulations correctly passed`);
  assert.ok(text.includes(`${V.failures_tested}, none flagged by the composition band`),
    "the panel must not restate the documented failures as a ratio that looks better than 0 of 2");
  assert.ok(!/not tested/.test(text), "every figure in the panel should be present, not 'not tested'");
  assert.ok(!/has not been re-run/.test(text), "the stale 'leave one paper out has not been re-run' line must not survive");
  assert.ok(/Span 40/.test(text) && /Span 80/.test(text),
    "both missed failures are named, one Span 40 and one Span 80");
  await page.locator("#refBody .stat").scrollIntoViewIfNeeded();
  await shot("07-validation-panel");
});

for (const name of ["materials", "chemistry", "methods", "data", "library", "reference"]) {
  await step(`page: ${name}`, async () => {
    await go(name);
    await page.waitForTimeout(400);
    await shot("10-" + name);
    await axe(name);
  });
}

await step("security: cannot navigate away from the app", async () => {
  await go("check");
  const before = page.url();
  await page.evaluate(() => { window.location.href = "https://example.com/"; });
  await page.waitForTimeout(800);
  assert.equal(page.url(), before);
});

await step("security: cannot open new windows", async () => {
  await page.evaluate(() => window.open("https://example.com/"));
  await page.waitForTimeout(600);
  assert.equal((await app.windows()).length, 1);
});

await step("security: renderer has no Node access", async () => {
  const t = await page.evaluate(() => [typeof require, typeof module, typeof (globalThis.process && globalThis.process.versions && globalThis.process.versions.node)].join("/"));
  assert.equal(t, "undefined/undefined/undefined");
});

await step("no JavaScript errors were thrown", async () => {
  assert.deepEqual(errors, []);
});

await app.close();

const serious = a11y.filter(v => v.impact === "serious" || v.impact === "critical");
console.log(`\naccessibility: ${a11y.length} issue types found, ${serious.length} serious or critical`);
for (const v of a11y) console.log(`  [${v.impact}] ${v.page}: ${v.id} (${v.nodes}) ${v.help}`);

const failed = results.filter(r => !r.ok);
console.log(`\n${results.length - failed.length} of ${results.length} steps passed. Screenshots in e2e/screenshots/`);
fs.writeFileSync(path.join(SHOTS, "report.json"), JSON.stringify({ results, a11y }, null, 1));
process.exit(failed.length || serious.length ? 1 : 0);
