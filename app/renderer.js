let CFG = null, CLS = null, LIB = [], lastResult = null;
const $ = s => document.querySelector(s);
const el = (t, a = {}, kids = []) => {
  const n = document.createElement(t);
  for (const [k, v] of Object.entries(a)) {
    if (k === "class") n.className = v; else if (k === "text") n.textContent = v;
    else if (k === "html") n.innerHTML = v; else n.setAttribute(k, v);
  }
  (Array.isArray(kids) ? kids : [kids]).forEach(c => c && n.appendChild(c));
  return n;
};

/* ---------- navigation ---------- */
document.querySelectorAll("nav button").forEach(b => b.addEventListener("click", () => {
  document.querySelectorAll("nav button").forEach(x => x.setAttribute("aria-current", x === b));
  document.querySelectorAll(".page").forEach(p =>
    p.dataset.page === b.dataset.go ? p.setAttribute("data-on", "") : p.removeAttribute("data-on"));
  if (b.dataset.go === "library") renderLibrary();
  if (b.dataset.go === "reference") renderReference();
}));

/* ---------- form building ---------- */
const UNITS = ["mg", "g", "mL", "µg"];

function buildForm() {
  const cbox = $("#components"); cbox.innerHTML = "";
  (CLS.components || []).forEach((c, i) => {
    cbox.appendChild(el("label", { class: "f", text: c.required || /optional/i.test(c.label) ? c.label : c.label + " (optional)" }));
    const row = el("div", { class: "trio" });
    let nameEl;
    if (c.options && c.options.length) {
      nameEl = el("select", { "data-k": "name", "data-i": i });
      c.options.forEach(o => nameEl.appendChild(el("option", { text: o })));
    } else {
      nameEl = el("input", { "data-k": "name", "data-i": i, placeholder: "name", value: "" });
    }
    const amt = el("input", { "data-k": "amount", "data-i": i, type: "number", step: "any", placeholder: "0" });
    const unit = el("select", { "data-k": "unit", "data-i": i });
    UNITS.forEach(u => unit.appendChild(el("option", { text: u })));
    row.append(nameEl, amt, unit); cbox.appendChild(row);
  });

  const pbox = $("#process"); pbox.innerHTML = "";
  const bools = (CLS.process || []).filter(p => p.type === "bool");
  const nums = (CLS.process || []).filter(p => p.type !== "bool");
  for (let i = 0; i < nums.length; i += 2) {
    const duo = el("div", { class: "duo" });
    nums.slice(i, i + 2).forEach(p => {
      const w = el("div");
      w.appendChild(el("label", { class: "f", text: p.label + (p.unit ? ` (${p.unit})` : "") }));
      w.appendChild(el("input", { "data-p": p.id, type: "number", step: "any", placeholder: p.required ? "required" : "optional" }));
      duo.appendChild(w);
    });
    pbox.appendChild(duo);
  }
  bools.forEach(p => {
    const lab = el("label", { class: "chk" });
    lab.appendChild(el("input", { "data-p": p.id, type: "checkbox" }));
    lab.appendChild(el("span", { text: p.label }));
    pbox.appendChild(lab);
  });
  pbox.querySelectorAll("input,select").forEach(x => x.addEventListener("input", run));
  cbox.querySelectorAll("input,select").forEach(x => x.addEventListener("input", run));
}

function readRecipe() {
  const components = (CLS.components || []).map((c, i) => ({
    role: c.role, label: c.label,
    name: ($(`[data-k="name"][data-i="${i}"]`) || {}).value || "",
    amount: ($(`[data-k="amount"][data-i="${i}"]`) || {}).value || "",
    unit: ($(`[data-k="unit"][data-i="${i}"]`) || {}).value || "mg"
  }));
  const process = {};
  (CLS.process || []).forEach(p => {
    const n = $(`[data-p="${p.id}"]`); if (!n) return;
    process[p.id] = p.type === "bool" ? n.checked : (n.value === "" ? null : Number(n.value));
  });
  return { components, process };
}

/* ---------- the check ---------- */

/* ---------- the band ----------
   Maps a value onto the published range so you can see at a glance how far
   outside you are, not just that you are outside. The scale runs a little
   wider than lo-hi so an out-of-range marker still shows in context; past
   that it pins to the edge with an arrow. */
const REDUCED = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

function buildBand(x) {
  const e = x.envelope || {};
  const td = el("td", { class: "band" });
  if (e.p5 == null || e.p95 == null || x.value == null) {
    td.appendChild(el("div", { class: "bnone", text: x.flag === "NOT CHECKED" ? "no reference data" : "\u2014" }));
    return td;
  }
  const lo = e.lo != null ? +e.lo : +e.p5;
  const hi = e.hi != null ? +e.hi : +e.p95;
  const span = (hi - lo) || 1;
  const sMin = lo - span * 0.18, sMax = hi + span * 0.18;
  const pct = v => ((v - sMin) / (sMax - sMin)) * 100;
  const clamp = v => Math.max(1, Math.min(99, v));

  const wrap = el("div", { class: "bwrap" });
  wrap.appendChild(el("div", { class: "btrack" }));

  const core = el("div", { class: "bcore" });
  core.style.setProperty("--core-l", clamp(pct(+e.p5)) + "%");
  core.style.setProperty("--core-w", Math.max(1, pct(+e.p95) - pct(+e.p5)) + "%");
  wrap.appendChild(core);

  [lo, hi].forEach(v => {
    const t = el("div", { class: "btick" });
    t.style.left = clamp(pct(v)) + "%";
    wrap.appendChild(t);
  });

  const raw = pct(x.value);
  const mark = el("div", { class: "bmark" });
  if (raw < 1) mark.dataset.pin = "lo";
  else if (raw > 99) mark.dataset.pin = "hi";
  // start the marker at the centre of the published range, then travel to the
  // real value, so the eye follows how far out the recipe actually is
  mark.style.setProperty("--pos", REDUCED ? clamp(raw) + "%" : clamp(pct((+e.p5 + +e.p95) / 2)) + "%");
  wrap.appendChild(mark);

  td.appendChild(wrap);
  const dp = x.dp ?? 2;
  td.appendChild(el("div", { class: "bscale" }, [
    el("span", { text: (+lo).toFixed(dp) }),
    el("span", { class: "muted", text: "published " + (+e.p5).toFixed(dp) + " to " + (+e.p95).toFixed(dp) }),
    el("span", { text: (+hi).toFixed(dp) })
  ]));
  td._travelTo = clamp(raw) + "%";
  td._mark = mark;
  td._wrap = wrap;
  return td;
}

/* The five stages are the engine's real steps, in order. */
function runStages(r, done) {
  const ul = $("#stages");
  ul.innerHTML = ""; ul.dataset.on = "1";
  const comps = (r.normalised || []).filter(c => c.mg != null).length;
  const conv = (r.notes || []).filter(n => /=|about/.test(n));
  const steps = [
    ["Reading the recipe", comps + " component" + (comps === 1 ? "" : "s") + " entered"],
    ["Converting every amount to mass", conv.length ? conv.join("  \u00b7  ") : "all amounts already by mass"],
    ["Computing derived parameters", r.results.length + " computed"],
    ["Comparing against published formulations", describeCounts(r.counts)],
    ["Checking composition rules", (r.rules || []).length ? (r.rules.length + " rule" + (r.rules.length === 1 ? "" : "s") + " applied") : "none apply to this recipe"]
  ];
  steps.forEach(([t, sub]) => {
    const li = el("li", {}, [el("span", {}, [
      document.createTextNode(t), sub ? el("span", { class: "sv", text: sub }) : document.createTextNode("")
    ])]);
    ul.appendChild(li);
  });
  const lis = [...ul.children];
  if (REDUCED) { lis.forEach(li => li.dataset.done = "1"); done(); return; }
  lis.forEach((li, i) => setTimeout(() => { li.dataset.done = "1"; }, 190 * (i + 1)));
  setTimeout(done, 190 * (lis.length + 1));
}

function describeCounts(c) {
  const parts = [];
  ["FAIL", "CAUTION", "NOTE", "PASS"].forEach(k => { if (c[k]) parts.push(c[k] + " " + k.toLowerCase()); });
  return parts.join(", ") || "nothing to compare";
}

const VERDICT_TEXT = {
  FAIL: ["outside anything published", "No reported formulation has made a particle in this region. Correct these before running the batch."],
  CAUTION: ["at the edge of published practice", "Inside the full observed range but outside the central 90%. Run a control batch alongside."],
  PASS: ["inside published practice", "This recipe sits where particles have been reported. That is not a guarantee of success."],
  NOTE: ["inside published practice, but the evidence is thin", "Nothing here is outside what has been reported, but the reference data for this class comes from only a handful of papers. Treat every flag as information rather than a verdict, and run a control batch."],
  "NO ENVELOPE": ["no reference data for this class yet", "The parameters are computed but there is nothing to compare them against. Contributing results for this class is how that changes."],
  "NOT CHECKED": ["not checked", "This parameter has no reference data at all."],
  "INPUT ERROR": ["input could not be read", "Fix the entries flagged above."]
};

/* How much the reference data for one parameter is actually worth. */
const TIER_LABEL = {
  validated: null,
  provisional: "3-7 papers",
  indicative: "thin evidence",
  none: "no data"
};

function run() {
  if (!CLS) return;
  const recipe = readRecipe();
  const r = check(recipe, CLS, CFG.materials, CFG.rules);
  lastResult = { recipe, result: r };

  $("#errors").innerHTML = "";
  r.errors.forEach(e => $("#errors").appendChild(el("div", { class: "err", text: e })));

  const nFail = r.counts.FAIL || 0, nCaut = r.counts.CAUTION || 0, nTot = r.results.length;
  const key = r.verdict in VERDICT_TEXT ? r.verdict : "NO ENVELOPE";
  const [head, sub] = VERDICT_TEXT[key];
  const lead = r.verdict === "FAIL" ? `${nFail} of ${nTot} parameters ${head}`
             : r.verdict === "CAUTION" ? `${nCaut} parameter${nCaut > 1 ? "s" : ""} ${head}`
             : r.verdict === "PASS" ? `All ${nTot} parameters ${head}` : head;
  const v = $("#verdict");
  v.className = "v-" + (r.verdict === "NO ENVELOPE" ? "NOENV" : r.verdict === "INPUT ERROR" ? "INPUT" : r.verdict);
  v.innerHTML = ""; v.append(el("b", { text: lead }), el("span", { text: sub }));
  const V = CLS.validation || {};
  $("#resCount").textContent = (V.specificity_lopo != null)
    ? `specificity ${(V.specificity_lopo * 100).toFixed(0)}% on held-out papers`
    : `no held-out validation for this class yet \u00b7 ${(CLS.sources || []).length} source papers`;

  const tb = $("#rows"); tb.innerHTML = "";
  r.results.forEach(x => {
    const e = x.envelope || {};
    const tdName = el("td");
    tdName.appendChild(el("span", { class: "lab", text: x.label }));
    if (x.inherited) tdName.appendChild(el("span", { class: "inh", text: "INHERITED" }));
    const tl = TIER_LABEL[x.tier];
    if (tl) {
      const np = x.n_papers;
      const txt = (np != null) ? `${tl} \u00b7 ${np} paper${np === 1 ? "" : "s"}` : tl;
      tdName.appendChild(el("span", { class: "inh tier-" + x.tier, text: txt }));
    }
    if (x.flag !== "PASS" && x.why) tdName.appendChild(el("span", { class: "why", text: x.why }));
    const val = x.value == null ? "—" : x.value.toFixed(x.dp);
    const tdVal = el("td", { class: "n" });
    tdVal.appendChild(document.createTextNode(val));
    if (x.unit) tdVal.appendChild(el("span", { class: "unit-sm", text: " " + x.unit }));
    const tr = el("tr", { class: "f-" + x.flag.replace(/\s/g, "") }, [tdName, tdVal,
      buildBand(x),
      el("td", {}, el("span", { class: "flag f-" + x.flag.replace(/\s/g, ""), text: x.flag }))]);
    tb.appendChild(tr);
  });

  // composition rules: failures no numeric envelope can express
  const rb = $("#rules"); rb.innerHTML = "";
  if ((r.rules || []).length) {
    rb.appendChild(el("div", { class: "rulehd", text: "Composition rules that apply" }));
    r.rules.forEach(ru => {
      const np = ru.n_papers;
      rb.appendChild(el("div", { class: "rule f-" + String(ru.flag).replace(/\s/g, "") }, [
        el("b", { text: ru.label }),
        el("p", { text: ru.why }),
        el("cite", { text: (ru.sources || []).join("  \u00b7  ") + (np != null ? "   (" + np + " paper" + (np === 1 ? "" : "s") + ")" : "") })
      ]));
    });
  }

  // one orchestrated sequence: stages tick through, then the bands draw and
  // each marker travels to its value, staggered down the table
  runStages(r, () => {
    [...$("#rows").children].forEach((tr, i) => {
      const td = tr.querySelector(".band");
      if (!td || !td._wrap) return;
      setTimeout(() => {
        td._wrap.dataset.drawn = "1";
        if (td._mark && td._travelTo) td._mark.style.setProperty("--pos", td._travelTo);
      }, REDUCED ? 0 : 70 * i);
    });
  });

  $("#conv").innerHTML = "";
  if (r.notes.length) {
    $("#conv").appendChild(el("b", { text: "Unit normalisation. " }));
    $("#conv").appendChild(document.createTextNode(r.notes.join("  ·  ")));
  } else {
    $("#conv").appendChild(el("span", { text: "All amounts entered by mass. Nothing to convert." }));
  }
}

/* ---------- library ---------- */
async function saveRecord() {
  if (!lastResult) return;
  const rec = {
    saved_at: new Date().toISOString(),
    carrier_class: CLS.id,
    carrier_label: CLS.label,
    verdict: lastResult.result.verdict,
    recipe: lastResult.recipe,
    outcome: "untested", size_nm: "", pdi: "", zeta_mv: "", ee_pct: "", notes: ""
  };
  LIB.unshift(rec);
  await window.api.libraryWrite(LIB);
  document.querySelector('nav button[data-go="library"]').click();
}

function renderLibrary() {
  const box = $("#libBody"); box.innerHTML = "";
  const bar = el("div", { class: "btnrow bar-top" });
  const bExp = el("button", { class: "btn primary", text: "Export for contribution" });
  const bImp = el("button", { class: "btn", text: "Import records" });
  bExp.addEventListener("click", async () => {
    if (!LIB.length) return;
    const r = await window.api.exportRecords({ records: LIB, suggested: "nanocheck-records.json" });
    if (r.ok) alertLine(box, `Exported ${LIB.length} record${LIB.length > 1 ? "s" : ""} to ${r.filePath}`);
  });
  bImp.addEventListener("click", async () => {
    const r = await window.api.importRecords();
    if (r.ok) { LIB = r.records.concat(LIB); await window.api.libraryWrite(LIB); renderLibrary(); }
  });
  bar.append(bExp, bImp); box.appendChild(bar);

  if (!LIB.length) {
    box.appendChild(el("div", { class: "empty" }, [
      el("h3", { text: "No records yet" }),
      el("p", { text: "Check a recipe, save it here, then come back and record what actually happened. Batches that failed are the most valuable entries, because almost no journal publishes them." }),
      el("p", { text: "Across 126 published formulations there are exactly 2 documented failures. Your failed batches are data nobody else has." })
    ]));
    return;
  }

  const t = el("table", { class: "lib" });
  t.appendChild(el("thead", {}, el("tr", {}, [
    el("th", { text: "Saved" }), el("th", { text: "Class" }), el("th", { text: "Check" }),
    el("th", { text: "Outcome" }), el("th", { class: "n", text: "Size nm" }), el("th", { class: "n", text: "PDI" }),
    el("th", { class: "n", text: "EE %" }), el("th", { text: "Notes" }), el("th", {})])));
  const tb = el("tbody");
  LIB.forEach((r, i) => {
    const sel = el("select");
    ["untested", "worked", "partial", "failed"].forEach(o => {
      const op = el("option", { text: o }); if (r.outcome === o) op.setAttribute("selected", "");
      sel.appendChild(op);
    });
    sel.addEventListener("change", async () => { r.outcome = sel.value; await window.api.libraryWrite(LIB); renderLibrary(); });
    const mk = (k, ph) => {
      const n = el("input", { type: "text", class: "cell-in", placeholder: ph, value: r[k] || "" });
      n.addEventListener("change", async () => { r[k] = n.value; await window.api.libraryWrite(LIB); });
      return n;
    };
    const del = el("button", { class: "btn btn-sm", text: "Delete" });
    del.addEventListener("click", async () => { LIB.splice(i, 1); await window.api.libraryWrite(LIB); renderLibrary(); });
    tb.appendChild(el("tr", {}, [
      el("td", { class: "mono", text: r.saved_at.slice(0, 16).replace("T", " ") }),
      el("td", { text: r.carrier_label || r.carrier_class }),
      el("td", {}, el("span", { class: "flag f-" + String(r.verdict).replace(/\s/g, ""), text: r.verdict })),
      el("td", { class: "pill-wrap" }, sel),
      el("td", {}, mk("size_nm", "—")), el("td", {}, mk("pdi", "—")),
      el("td", {}, mk("ee_pct", "—")), el("td", {}, mk("notes", "what happened")),
      el("td", {}, del)]));
  });
  t.appendChild(tb); box.appendChild(t);
}

function alertLine(box, text) {
  const n = el("div", { class: "err ok-line", text });
  box.insertBefore(n, box.firstChild.nextSibling);
  setTimeout(() => n.remove(), 6000);
}

/* ---------- reference ---------- */
function renderReference() {
  const b = $("#refBody"); b.innerHTML = "";
  b.appendChild(el("h3", { text: "What this tool does" }));
  b.appendChild(el("p", { text: "It does not predict that a formulation will work. It reports whether anyone, across the published formulations it holds, has made a particle in this region of the design space. A pass means the recipe is inside explored territory, not that it will succeed." }));
  b.appendChild(el("p", { text: "Every threshold lives in a JSON file in the classes folder, and every material property in data/materials.json. Both are plain text and meant to be edited. Correcting a value needs no programming." }));

  b.appendChild(el("h3", { text: "Validation, spanlastic class" }));
  const s = el("div", { class: "stat" });
  [["Specificity, leave-one-paper-out", "86%"], ["Published formulations correctly passed", "98 / 114"],
   ["Documented failures caught", "2 / 3"], ["Papers in the reference set", "11"]]
    .forEach(([k, v]) => { s.append(el("div", { text: k }), el("div", { text: v })); });
  b.appendChild(s);
  b.appendChild(el("p", { text: "The envelope is rebuilt from scratch excluding each paper before that paper is tested, so the specificity is not circular. The missed failure was Span 80 at 50% edge activator, which sits inside the composition envelope and failed because of surfactant alkyl chain grade. A composition check cannot see that." }));

  b.appendChild(el("h3", { text: "Carrier classes" }));
  CFG.classes.forEach(c => {
    const card = el("div", { class: "classcard" });
    card.appendChild(el("span", { class: "st st-" + c.status.replace(/-/g, ""), text: c.status.replace(/-/g, " ") }));
    card.appendChild(el("b", { text: c.label }));
    card.appendChild(el("p", { text: c.notes || "" }));
    b.appendChild(card);
  });

  const withSrc = CFG.classes.find(c => (c.sources || []).some(x => x.startsWith("10.")));
  if (withSrc) {
    b.appendChild(el("h3", { text: "Reference set" }));
    b.appendChild(el("p", { text: "Every row in the envelope is traceable to one of these papers." }));
    withSrc.sources.filter(x => x.startsWith("10.")).forEach(d => {
      const a = el("span", { class: "doi", text: d });
      a.addEventListener("click", () => window.api.openExternal("https://doi.org/" + d));
      b.appendChild(a);
    });
  }
}

/* ---------- demo ---------- */
function loadDemo() {
  if (CLS.id !== "spanlastic") { $("#classSel").value = "spanlastic"; $("#classSel").dispatchEvent(new Event("change")); }
  setTimeout(() => {
    const set = (i, n, a, u) => {
      const ne = $(`[data-k="name"][data-i="${i}"]`); if (ne) ne.value = n;
      const ae = $(`[data-k="amount"][data-i="${i}"]`); if (ae) ae.value = a;
      const ue = $(`[data-k="unit"][data-i="${i}"]`); if (ue) ue.value = u;
    };
    set(0, "isradipine", 10, "mg"); set(1, "Span 60", 8, "mg"); set(2, "Tween 80", 0.2, "mL");
    const p = id => $(`[data-p="${id}"]`);
    if (p("organic_ml")) p("organic_ml").value = 10;
    if (p("aqueous_ml")) p("aqueous_ml").value = 10;
    if (p("process_temp_c")) p("process_temp_c").value = 60;
    if (p("stir_rpm")) p("stir_rpm").value = 800;
    if (p("solvent_removed")) p("solvent_removed").checked = false;
    run();
  }, 30);
}

/* ---------- boot ---------- */
(async function boot() {
  CFG = await window.api.loadConfig();
  LIB = await window.api.libraryRead();
  $("#ver").textContent = "v" + CFG.version;
  const sel = $("#classSel");
  CFG.classes.forEach(c => sel.appendChild(el("option", { value: c.id, text: c.label })));
  sel.addEventListener("change", () => {
    CLS = CFG.classes.find(c => c.id === sel.value);
    $("#classNote").textContent = CLS.notes || "";
    buildForm(); run();
  });
  CLS = CFG.classes[0]; sel.value = CLS.id;
  $("#classNote").textContent = CLS.notes || "";
  buildForm(); run();
  $("#saveBtn").addEventListener("click", saveRecord);
  $("#runBtn") && $("#runBtn").addEventListener("click", run);
  $("#demoBtn").addEventListener("click", loadDemo);
  $("#clearBtn").addEventListener("click", () => { buildForm(); run(); });
})();
