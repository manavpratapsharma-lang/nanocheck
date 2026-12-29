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
  const go = b.dataset.go;
  if (go === "library") renderLibrary();
  if (go === "reference") renderReference();
  if (go === "materials") renderMaterials();
  if (go === "chemistry") renderChemistry();
  if (go === "methods") renderMethods();
  if (go === "data") renderData();
  if (go === "settings") renderSettings();
}));

/* ---------- form building ---------- */
const UNITS = ["mg", "g", "mL", "µg"];

function buildForm() {
  const cbox = $("#components"); cbox.innerHTML = "";
  cbox.appendChild(el("div", { class: "triohead" }, [
    el("span", { text: "Material" }), el("span", { text: "Amount" }), el("span", { text: "Unit" })]));
  (CLS.components || []).forEach((c, i) => {
    cbox.appendChild(el("label", { class: "f", text: c.required || /optional/i.test(c.label) ? c.label : c.label + " (optional)" }));
    const row = el("div", { class: "trio" });
    // Every material field searches. A dropdown of the class's own options hid
    // the other 70-odd materials and could not offer anything the user added.
    const nameEl = el("input", { "data-k": "name", "data-i": i, type: "text",
      "aria-label": c.label + (c.role === "drug" ? " name" : " material"),
      placeholder: c.role === "drug" ? "start typing a drug name" : "start typing a material",
      value: "", autocomplete: "off" });
    if (c.options && c.options.length) nameEl.dataset.suggest = c.options.join(" | ");
    const amt = el("input", { "data-k": "amount", "data-i": i, type: "number", step: "any", placeholder: "0", "aria-label": c.label + " amount" });
    const unit = el("select", { "data-k": "unit", "data-i": i, "aria-label": c.label + " unit" });
    UNITS.forEach(u => unit.appendChild(el("option", { text: u })));
    // The suggestion list and the "add it" line are positioned against this
    // wrapper, so they sit under the field instead of landing in the grid as
    // columns of their own.
    const nameWrap = el("div", { class: "namewrap" }, nameEl);
    row.append(nameWrap, amt, unit); cbox.appendChild(row);
    // Attach only once the field is in the page. The suggestion list is
    // inserted next to the field with insertAdjacentElement, which silently
    // does nothing while the field still has no parent, so attaching earlier
    // left the drug field with no suggestions at all.
    if (c.role === "drug") attachDrugSearch(nameEl);
    else attachMaterialSearch(nameEl);
  });

  const pbox = $("#process"); pbox.innerHTML = "";
  // method of preparation. It changes which checks apply, so it comes first.
  const pbox0 = $("#process");
  const mdef = (CLS.process || []).find(p => p.type === "method");
  if (mdef && (CLS.methods || []).length) {
    pbox0.appendChild(el("label", { class: "f", text: mdef.label }));
    const msel = el("select", { "data-p": "method", class: "methodbox", "aria-label": "Method of preparation" });
    CLS.methods.forEach(m => msel.appendChild(el("option", { value: m.id, text: m.label })));
    pbox0.appendChild(msel);
    const mnote = el("div", { class: "methodnote" });
    const paint = () => {
      const m = CLS.methods.find(x => x.id === msel.value) || CLS.methods[0];
      mnote.textContent = m ? m.note || "" : "";
      const skipped = (m && m.skip_checks) || [];
      if (skipped.length) {
        const names = skipped.map(id => {
          const d = (CLS.derived || []).find(y => y.id === id);
          return d ? d.label : id;
        });
        mnote.textContent += "  This method does not use the checks for: " + names.join(", ") + ".";
      }
    };
    msel.addEventListener("change", () => { paint(); run(); });
    paint();
    pbox0.appendChild(mnote);
  }

  const bools = (CLS.process || []).filter(p => p.type === "bool");
  const nums = (CLS.process || []).filter(p => p.type !== "bool" && p.type !== "method");
  for (let i = 0; i < nums.length; i += 2) {
    const duo = el("div", { class: "duo" });
    nums.slice(i, i + 2).forEach(p => {
      const w = el("div");
      w.appendChild(el("label", { class: "f", text: p.label + (p.unit ? ` (${p.unit})` : "") }));
      w.appendChild(el("input", { "data-p": p.id, type: "number", step: "any", placeholder: p.required ? "required" : "optional", "aria-label": p.label + (p.unit ? " (" + p.unit + ")" : "") }));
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
    process[p.id] = p.type === "bool" ? n.checked
                  : p.type === "method" ? n.value
                  : (n.value === "" ? null : Number(n.value));
  });
  return { components, process };
}




/* ---------- typeahead ----------
   Thousands of options are far too many for a dropdown, so match as the person
   types and show only the closest few. Names that begin with what was typed
   come first, because that is almost always what was meant. The same widget
   serves drugs and materials; only the matching and the second line differ. */
function rankMatches(names, synonyms, q, limit) {
  const s = String(q || "").toLowerCase().trim();
  if (s.length < 2) return [];
  const starts = [], contains = [];
  for (const [alias, target] of Object.entries(synonyms || {})) {
    const l = alias.toLowerCase();
    if (l.startsWith(s) || l.includes(s)) starts.push({ key: target, via: alias });
  }
  for (const k of names) {
    const l = k.toLowerCase();
    if (l.startsWith(s)) starts.push({ key: k });
    else if (l.includes(s)) contains.push({ key: k });
    if (starts.length >= limit) break;
  }
  const seen = new Set();
  return [...starts, ...contains]
    .filter(h => !seen.has(h.key + (h.via || "")) && seen.add(h.key + (h.via || "")))
    .slice(0, limit);
}

function drugMatches(q, limit) {
  const D = (CFG.drugs && CFG.drugs.drugs) || {};
  return rankMatches(Object.keys(D), (CFG.drugs && CFG.drugs.synonyms) || {}, q, limit);
}

function materialMatches(q, limit) {
  const M = CFG.materials || {};
  const syn = {};
  for (const [name, m] of Object.entries(M)) for (const a of m.aliases || []) syn[a] = name;
  return rankMatches(Object.keys(M), syn, q, limit);
}

// What the second line of a suggestion says. For a material it is the numbers
// the engine will actually use, so a wrong pick is visible before running.
function materialLine(m) {
  const bits = [];
  bits.push(m.hlb == null ? "HLB not on file" : "HLB " + m.hlb);
  bits.push(m.density == null ? "no density" : m.density + " g/mL");
  if (m.tc_c != null) bits.push("Tc " + m.tc_c + " °C");
  else if (m.mp_c != null) bits.push("mp " + m.mp_c + " °C");
  if (m.state) bits.push(m.state);
  if (m.user) bits.push("yours");
  return bits.join("  ·  ");
}

function attachSearch(input, opts) {
  const box = el("div", { class: "ta" });
  input.insertAdjacentElement("afterend", box);
  let active = -1;
  const close = () => { box.innerHTML = ""; box.removeAttribute("data-on"); active = -1; };
  const pick = name => { input.value = name; close(); if (opts.onPick) opts.onPick(name); run(); };
  const paint = () => {
    const hits = opts.matches(input.value, 10);
    box.innerHTML = "";
    if (!hits.length) { close(); if (opts.onMiss) opts.onMiss(input.value, 0); return; }
    box.dataset.on = "1";
    hits.forEach((h, i) => {
      const line = opts.line(h.key);
      if (line == null) return;
      const row = el("div", { class: "ta-row" + (i === active ? " on" : "") + (h.suggested ? " sug" : "") }, [
        el("span", { class: "ta-n", text: h.via ? h.via + "  →  " + h.key : h.key }),
        el("span", { class: "ta-p", text: line })]);
      row.dataset.key = h.key;
      row.addEventListener("mousedown", e => { e.preventDefault(); pick(h.key); });
      box.appendChild(row);
    });
    if (opts.onMiss) opts.onMiss(input.value, hits.length);
  };
  input.addEventListener("input", paint);
  input.addEventListener("focus", paint);
  input.addEventListener("blur", () => setTimeout(close, 130));
  input.addEventListener("keydown", e => {
    const rows = [...box.children];
    if (!rows.length) return;
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      active = (active + (e.key === "ArrowDown" ? 1 : -1) + rows.length) % rows.length;
      rows.forEach((r, i) => r.classList.toggle("on", i === active));
    } else if (e.key === "Enter" && active >= 0) {
      e.preventDefault(); pick(rows[active].dataset.key);
    } else if (e.key === "Escape") close();
  });
  return { paint, close };
}

function attachDrugSearch(input) {
  const D = () => CFG.drugs.drugs;
  return attachSearch(input, {
    matches: drugMatches,
    line: k => {
      const d = D()[k];
      return d ? "logP " + d.alogp + "  ·  " + Math.round(d.mw) + " g/mol  ·  " + drugStatus(d) : null;
    }
  });
}

/* A material the app has never heard of must not stop the work. When what has
   been typed matches nothing, an "add it" line appears under the field; the
   person enters the HLB and density from the supplier's data sheet and the
   check runs on their numbers. */
function attachMaterialSearch(input) {
  const miss = el("div", { class: "addmat", hidden: true });
  input.insertAdjacentElement("afterend", miss);
  const api = attachSearch(input, {
    // With nothing typed yet, offer the materials this carrier class is
    // normally built from. They used to be the whole dropdown; now they are a
    // starting point rather than a limit.
    matches: (q, limit) => {
      const typed = String(q || "").trim();
      if (typed.length < 2 && input.dataset.suggest) {
        return input.dataset.suggest.split(" | ").filter(n => lookupMaterialName(n))
          .slice(0, limit).map(n => ({ key: lookupMaterialName(n), suggested: true }));
      }
      return materialMatches(q, limit);
    },
    line: k => materialLine((CFG.materials || {})[k] || {}),
    onPick: () => { miss.hidden = true; },
    // Offer to add a material only when nothing at all matches. While there
    // are suggestions on screen the right move is to pick one, and an "add it"
    // line beside them invites a duplicate under a slightly different name.
    onMiss: (q, hitCount) => {
      const name = String(q || "").trim();
      miss.hidden = !name || name.length < 2 || hitCount > 0 || !!lookupMaterialName(name);
      if (miss.hidden) { miss.innerHTML = ""; return; }
      if (miss.dataset.for === name) return;
      miss.dataset.for = name;
      miss.innerHTML = "";
      miss.appendChild(el("span", { text: "“" + name + "” is not on the list. " }));
      const b = el("button", { type: "button", class: "linkbtn", text: "Add it" });
      b.addEventListener("mousedown", e => { e.preventDefault(); openAddMaterial(name, input); });
      miss.appendChild(b);
    }
  });
  return api;
}

// Same matching the engine uses, so the form agrees with the check.
function lookupMaterialName(name) {
  const M = CFG.materials || {};
  if (M[name]) return name;
  const want = String(name).trim().toLowerCase();
  for (const [k, v] of Object.entries(M)) {
    if (k.toLowerCase() === want) return k;
    if ((v.aliases || []).some(a => a.toLowerCase() === want)) return k;
  }
  return null;
}

async function openAddMaterial(name, input) {
  const dlg = $("#matDlg");
  $("#matName").textContent = name;
  ["matHlb", "matDens", "matTc", "matMp", "matSrc"].forEach(id => { $("#" + id).value = ""; });
  $("#matState").value = "solid";
  $("#matErr").hidden = true;
  dlg.returnValue = "";
  dlg.showModal();
  $("#matHlb").focus();
  const num = id => { const v = $("#" + id).value.trim(); return v === "" ? null : Number(v); };

  // The dialog must not dismiss until the material is on disk. It used to close on
  // submit and save afterwards, so a failure was reported over a dialog that had
  // already gone, taking the typed values with it, and for a moment the app showed a
  // material that was not saved yet.
  const res = await new Promise(resolve => {
    const form = $("#matForm");
    const onSubmit = async ev => {
      if (ev.submitter && ev.submitter.value !== "ok") return;   // Cancel closes as usual
      ev.preventDefault();
      const btn = ev.submitter;
      if (btn) btn.disabled = true;
      $("#matErr").hidden = true;
      const saving = await window.api.materialsSave({ name, material: {
        hlb: num("matHlb"), density: num("matDens"), tc_c: num("matTc"), mp_c: num("matMp"),
        state: $("#matState").value, source: $("#matSrc").value.trim(), aliases: []
      } });
      if (btn) btn.disabled = false;
      if (!saving.ok) {
        $("#matErr").textContent = saving.error;
        $("#matErr").hidden = false;
        $("#matHlb").focus();
        return;                                                   // stay open, keep their values
      }
      form.removeEventListener("submit", onSubmit);
      dlg.returnValue = "ok";
      dlg.close("ok");
      resolve(saving);
    };
    form.addEventListener("submit", onSubmit);
    dlg.addEventListener("close", () => {
      form.removeEventListener("submit", onSubmit);
      if (dlg.returnValue !== "ok") resolve(null);
    }, { once: true });
  });
  if (!res) return;
  // Put the new material in front of the engine without a restart.
  Object.assign(CFG.materials, res.materials);
  input.value = name;
  run();
}

/* ---------- browse sections ---------- */
function renderMaterials() {
  const b = $("#matBody"); b.innerHTML = "";
  const M = CFG.materials || {};
  const keys = Object.keys(M).sort();
  b.appendChild(el("h3", { text: "Material properties  \u00b7  " + keys.length + " entries" }));
  b.appendChild(el("p", { class: "chemnote",
    text: "Every property the engine uses to convert your amounts and to run its checks. HLB drives the blend calculation, density converts a volume to a mass, the transition temperature decides whether a surfactant bilayer is fluid at your process temperature, and the melting point does the same for a solid lipid. A blank means the value is not on file, not that it is zero." }));
  const inp = el("input", { type: "text", class: "srch", placeholder: "Filter materials" });
  b.appendChild(inp);
  const t = el("table", { class: "browse" });
  t.appendChild(el("thead", {}, el("tr", {}, [
    el("th", { text: "Material" }), el("th", { text: "State" }),
    el("th", { class: "n", text: "HLB" }), el("th", { class: "n", text: "Density g/mL" }),
    el("th", { class: "n", text: "Tc \u00b0C" }), el("th", { class: "n", text: "mp \u00b0C" }),
    el("th", { text: "Also known as" })])));
  const tb = el("tbody"); t.appendChild(tb); b.appendChild(t);
  const paint = () => {
    const q = inp.value.trim().toLowerCase();
    tb.innerHTML = "";
    keys.filter(k => !q || k.toLowerCase().includes(q) ||
        (M[k].aliases || []).some(a => String(a).toLowerCase().includes(q)))
      .forEach(k => {
        const m = M[k];
        tb.appendChild(el("tr", {}, [
          el("td", {}, el("b", { text: k })),
          el("td", {}, el("span", { class: "tagS tag-" + (m.state || "unknown"), text: m.state || "?" })),
          el("td", { class: "n", text: m.hlb == null ? "\u2014" : String(m.hlb) }),
          el("td", { class: "n", text: m.density == null ? "\u2014" : String(m.density) }),
          el("td", { class: "n", text: m.tc_c == null ? "\u2014" : String(m.tc_c) }),
          el("td", { class: "n", text: m.mp_c == null ? "\u2014" : String(m.mp_c) }),
          el("td", { class: "muted", text: (m.aliases || []).join(", ") })]));
      });
  };
  inp.addEventListener("input", paint); paint();
}

function renderChemistry() {
  const b = $("#chemBody"); b.innerHTML = "";
  const D = (CFG.drugs && CFG.drugs.drugs) || {};
  const keys = Object.keys(D).sort();
  b.appendChild(el("h3", { text: "Drug chemistry  \u00b7  " + keys.length.toLocaleString() + " drugs" }));
  b.appendChild(el("p", { class: "chemnote",
    text: "Molecular properties from ChEMBL, with the ChEMBL identifier on every row so any value can be checked at source. Lipophilicity is the one that changes a verdict: the drug has to partition into the carrier, and a drug that prefers water will not do that however good the composition is. A drug that is not listed can still be checked by entering its logP and molecular weight by hand." }));
  const inp = el("input", { type: "text", class: "srch", placeholder: "Filter drugs by name" });
  const count = el("div", { class: "chemnote" });
  b.append(inp, count);
  const t = el("table", { class: "browse" });
  t.appendChild(el("thead", {}, el("tr", {}, [
    el("th", { text: "Drug" }), el("th", { class: "n", text: "logP" }),
    el("th", { class: "n", text: "MW" }), el("th", { class: "n", text: "TPSA" }),
    el("th", { class: "n", text: "HBD" }), el("th", { class: "n", text: "HBA" }),
    el("th", { class: "n", text: "Ro5" }), el("th", { text: "Phase" }), el("th", { text: "" })])));
  const tb = el("tbody"); t.appendChild(tb); b.appendChild(t);
  const PAGE = 200;
  const paint = () => {
    const q = inp.value.toLowerCase().trim();
    const hits = q ? keys.filter(k => k.toLowerCase().includes(q)) : keys;
    tb.innerHTML = "";
    count.textContent = hits.length.toLocaleString() + " matching" +
      (hits.length > PAGE ? ", showing the first " + PAGE + ". Type to narrow." : "");
    hits.slice(0, PAGE).forEach(k => {
      const d = D[k];
      const last = el("td");
      if (d.chembl) {
        const id = el("span", { class: "doi", text: d.chembl });
        id.addEventListener("click", () => window.api.openExternal("https://www.ebi.ac.uk/chembl/compound_report_card/" + d.chembl + "/"));
        last.appendChild(id);
      }
      if (d.salt) last.appendChild(el("span", { class: "inh", text: "SALT, PARENT USED" }));
      if (d.withdrawn) last.appendChild(el("span", { class: "inh tier-none", text: "WITHDRAWN" }));
      tb.appendChild(el("tr", {}, [
        el("td", {}, [el("b", { text: k }),
          d.class_note ? el("span", { class: "why", text: d.class_note }) : el("span")]),
        el("td", { class: "n", text: String(d.alogp) }),
        el("td", { class: "n", text: String(d.mw) }),
        el("td", { class: "n", text: String(d.psa) }),
        el("td", { class: "n", text: String(d.hbd) }),
        el("td", { class: "n", text: String(d.hba) }),
        el("td", { class: "n", text: String(d.ro5_violations) }),
        el("td", { class: "muted", title: d.atc ? "WHO ATC " + d.atc : "", text: drugStatus(d) }),
        last]));
    });
  };
  inp.addEventListener("input", paint); paint();
}

function renderMethods() {
  const b = $("#methBody"); b.innerHTML = "";
  const total = CFG.classes.reduce((a, c) => a + ((c.methods || []).length), 0);
  b.appendChild(el("h3", { text: "Preparation methods  \u00b7  " + total + " across " + CFG.classes.length + " carrier classes" }));
  b.appendChild(el("p", { class: "chemnote",
    text: "The method is not a label. It decides which checks apply: a route that removes the organic solvent before hydration is not judged on residual solvent, and a route built for hydrophilic drugs is not judged by the same lipophilicity window as one that is not." }));
  CFG.classes.forEach(c => {
    if (!(c.methods || []).length) return;
    b.appendChild(el("h3", { text: c.label }));
    c.methods.forEach(m => {
      const card = el("div", { class: "methcard" });
      card.appendChild(el("b", { text: m.label }));
      card.appendChild(el("p", { text: m.note || "" }));
      const bits = [];
      if ((m.requires || []).length) bits.push("needs: " + m.requires.join(", "));
      if ((m.skip_checks || []).length) bits.push("skips: " + m.skip_checks.join(", "));
      if (bits.length) card.appendChild(el("div", { class: "req", text: bits.join("   \u00b7   ") }));
      b.appendChild(card);
    });
  });
}

function renderData() {
  const b = $("#dataBody"); b.innerHTML = "";
  const cls = CFG.classes;
  const papers = new Set();
  let checks = 0, filled = 0;
  cls.forEach(c => {
    (c.sources || []).forEach(s => papers.add(typeof s === "string" ? s : s.doi));
    [...(c.derived || []), ...(c.process_checks || [])].forEach(d => { checks++; if (d.envelope) filled++; });
  });
  b.appendChild(el("h3", { text: "What is behind the verdicts" }));
  const g = el("div", { class: "bigstat" });
  [[String(papers.size), "source papers"],
   [String(cls.length), "carrier classes"],
   [filled + " / " + checks, "checks with reference data"],
   [String(((CFG.rules || {}).rules || []).length), "composition rules"],
   [String(Object.keys(CFG.materials || {}).length), "materials"],
   [String(Object.keys((CFG.drugs && CFG.drugs.drugs) || {}).length), "drugs with chemistry"]
  ].forEach(([n, l]) => g.appendChild(el("div", {}, [el("b", { text: n }), el("span", { text: l })])));
  b.appendChild(g);

  b.appendChild(el("h3", { text: "Evidence behind each class" }));
  const t = el("table", { class: "browse" });
  t.appendChild(el("thead", {}, el("tr", {}, [
    el("th", { text: "Class" }), el("th", { text: "Status" }),
    el("th", { class: "n", text: "Papers" }), el("th", { class: "n", text: "Checks" }),
    el("th", { text: "Held-out validation" })])));
  const tb = el("tbody");
  cls.forEach(c => {
    const V = c.validation || {};
    const n = [...(c.derived || []), ...(c.process_checks || [])];
    tb.appendChild(el("tr", {}, [
      el("td", {}, el("b", { text: c.label })),
      el("td", {}, el("span", { class: "st st" + String(c.status).replace(/-/g, ""), text: String(c.status).replace(/-/g, " ") })),
      el("td", { class: "n", text: String((c.sources || []).length) }),
      el("td", { class: "n", text: n.filter(d => d.envelope).length + " / " + n.length }),
      el("td", { class: "muted", text: V.specificity_lopo != null
        ? Math.round(V.specificity_lopo * 100) + "% specificity, leave-one-paper-out"
        : "none yet" })]));
  });
  t.appendChild(tb); b.appendChild(t);

  b.appendChild(el("h3", { text: "Known problems in the source data" }));
  b.appendChild(el("p", { class: "chemnote", text: "Recorded rather than quietly smoothed over, because a reader should be able to judge the data for themselves." }));
  cls.forEach(c => {
    (c.data_quality_notes || []).forEach(n => {
      b.appendChild(el("div", { class: "methcard" }, [
        el("b", { text: c.label }), el("p", { text: n })]));
    });
  });
}

/* ---------- the PDF report ----------
   Written as a document, not a screenshot of the app: a plain-language
   interpretation first, then the numbers, then what to change, then exactly
   what the reference data behind each verdict was. Self-contained HTML so the
   main process can print it offscreen. */
function esc(t) {
  return String(t == null ? "" : t).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
}

function interpret(r, cls) {
  const fails = r.results.filter(x => x.flag === "FAIL");
  const cauts = r.results.filter(x => x.flag === "CAUTION");
  const notes = r.results.filter(x => x.flag === "NOTE");
  const notChecked = r.results.filter(x => x.flag === "NOT CHECKED" || x.flag === "NO DATA");
  const out = [];

  if (r.errors.length) {
    out.push("The recipe could not be read, so no verdict was reached. Fix the entries listed and run it again.");
    return out;
  }
  if (fails.length) {
    out.push("This recipe is outside published practice on " + fails.length + " of " + r.results.length +
      " parameters: " + fails.map(x => x.label.toLowerCase()).join(", ") + ". " +
      "No formulation in the reference data has produced the intended structure in this region, so the batch is " +
      "very likely to fail on composition alone, before anything about technique matters.");
  } else if (cauts.length) {
    out.push("Every parameter is inside the full observed range, but " + cauts.length +
      " sits outside the central 90 percent of published formulations: " +
      cauts.map(x => x.label.toLowerCase()).join(", ") + ". It is workable but not well explored. Run a control batch alongside.");
  } else if (notes.length) {
    out.push("Nothing is outside published practice. Several checks carry thin evidence, so treat them as information rather than a verdict.");
  } else {
    out.push("Every parameter sits inside published practice. That means the recipe is not ruled out on composition. " +
      "It is not a prediction that the batch will work: technique, material grade and purity all matter and none of them are visible here.");
  }

  if (r.method) out.push("Method of preparation: " + r.method.label + ". " + (r.method.note || ""));
  if (r.blocked && r.blocked.length) out.push("One or more amounts could not be converted to mass: " + r.blocked.join(" "));
  if (notChecked.length) out.push("Not checked, because there is no reference data for " +
    (notChecked.length === 1 ? "it" : "them") + " yet: " + notChecked.map(x => x.label.toLowerCase()).join(", ") + ".");

  const V = cls.validation || {};
  if (V.specificity_lopo != null) {
    out.push("Confidence: this class is validated at " + Math.round(V.specificity_lopo * 100) +
      " percent specificity on held-out papers, meaning that proportion of real published formulations are correctly passed.");
  } else {
    out.push("Confidence: this class has had no held-out validation. It is built from " + (cls.sources || []).length +
      " paper" + ((cls.sources || []).length === 1 ? "" : "s") + ", so every flag is advisory and is capped in severity for that reason.");
  }
  return out;
}

function buildReportHtml(r, sg, recipe) {
  const d = new Date();
  const when = d.toLocaleDateString() + " " + d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
  const rows = r.results.map(x => {
    const e = x.envelope || {};
    const band = e.p5 == null ? "no reference data"
      : (+e.p5).toFixed(x.dp ?? 2) + " to " + (+e.p95).toFixed(x.dp ?? 2) +
        (e.lo != null ? "  (full range " + (+e.lo).toFixed(x.dp ?? 2) + " to " + (+e.hi).toFixed(x.dp ?? 2) + ")" : "");
    const ev = x.n_papers != null ? x.n_papers + " paper" + (x.n_papers === 1 ? "" : "s") : "";
    return `<tr class="r-${esc(x.flag).replace(/\s/g, "")}">
      <td><b>${esc(x.label)}</b>${x.why ? `<div class="w">${esc(x.why)}</div>` : ""}</td>
      <td class="n">${x.value == null ? "&mdash;" : (+x.value).toFixed(x.dp ?? 2)} ${esc(x.unit || "")}</td>
      <td class="n">${esc(band)}</td>
      <td class="n">${esc(ev)}</td>
      <td class="fl">${esc(x.flag)}</td></tr>`;
  }).join("");

  const comps = (r.normalised || []).filter(c => c.name && c.name !== "none").map(c =>
    `<tr><td>${esc(c.label || c.role)}</td><td>${esc(c.name)}</td>
     <td class="n">${esc(c.amount)} ${esc(c.unit)}</td>
     <td class="n">${c.mg == null ? "not converted" : Math.round(c.mg) + " mg"}</td></tr>`).join("");

  const proc = Object.entries(recipe.process || {}).filter(([k, v]) => v !== null && v !== "" && k !== "method")
    .map(([k, v]) => `<tr><td>${esc(k.replace(/_/g, " "))}</td><td class="n">${esc(typeof v === "boolean" ? (v ? "yes" : "no") : v)}</td></tr>`).join("");

  const fixes = (sg && sg.steps && sg.steps.length) ? `
    <h2>What to change so it forms</h2>
    <p class="sub">Found by re-running the whole check against every alternative, not by a rule of thumb.</p>
    <ol class="fx">${sg.steps.map(st => `<li><b>${esc(st.label)}</b>${st.name ? " (" + esc(st.name) + ")" : ""}<br>
      <span class="mv"><s>${esc(st.from)}</s> &rarr; <b>${esc(st.to)}</b></span>
      ${st.fixed && st.fixed.length ? `<div class="w">Brings inside range: ${esc(st.fixed.join(", "))}</div>` : ""}</li>`).join("")}</ol>
    <p class="${sg.fixedAll ? "ok" : "part"}">${sg.fixedAll
      ? "With those changes every parameter sits inside published practice. That is not a promise the batch will work, only that it is no longer ruled out on composition."
      : "Those changes help but do not clear everything. The rest may need a different material or a different method."}</p>` : "";

  const rules = (r.rules || []).length ? `
    <h2>Composition rules that apply</h2>
    ${r.rules.map(x => `<div class="rl"><b>${esc(x.label)}</b><p>${esc(x.why)}</p>
      <cite>${esc((x.sources || []).join("  ·  "))}${x.n_papers != null ? "   (" + x.n_papers + " paper" + (x.n_papers === 1 ? "" : "s") + ")" : ""}</cite></div>`).join("")}` : "";

  return `<!doctype html><html><head><meta charset="utf-8"><title>NanoCheck report</title><style>
  @page { size: A4; }
  body { font: 10.5pt/1.5 "Segoe UI", system-ui, sans-serif; color: #111; margin: 0; }
  h1 { font-size: 19pt; margin: 0 0 2px; letter-spacing: -0.01em; }
  .meta { color: #666; font-size: 9pt; margin-bottom: 20px; padding-bottom: 12px; border-bottom: 2px solid #111; }
  h2 { font-size: 10pt; text-transform: uppercase; letter-spacing: .09em; color: #555;
       margin: 24px 0 9px; padding-bottom: 6px; border-bottom: 1px solid #ccc; }
  .verdict { border-left: 4px solid #999; padding: 11px 15px; margin-bottom: 16px; background: #f4f4f4; }
  .verdict b { font-size: 13pt; display: block; }
  .v-FAIL { border-color: #9C2B1B; background: #fbeae8; } .v-FAIL b { color: #9C2B1B; }
  .v-CAUTION { border-color: #A8700C; background: #fdf4e3; } .v-CAUTION b { color: #A8700C; }
  .v-NOTE { border-color: #5B6E86; background: #eef1f5; } .v-NOTE b { color: #5B6E86; }
  .v-PASS { border-color: #0E7C66; background: #e7f2eb; } .v-PASS b { color: #0E7C66; }
  p.int { margin: 0 0 9px; max-width: 95%; }
  table { width: 100%; border-collapse: collapse; font-size: 9.5pt; }
  th { text-align: left; font-size: 8pt; text-transform: uppercase; letter-spacing: .06em; color: #666;
       border-bottom: 1px solid #bbb; padding: 0 8px 5px 0; }
  td { padding: 7px 8px 7px 0; border-bottom: 1px solid #e6e6e6; vertical-align: top; }
  td.n { text-align: right; font-family: Consolas, monospace; white-space: nowrap; }
  td.fl { text-align: right; font-size: 8pt; font-weight: 700; }
  .r-FAIL td.fl { color: #9C2B1B; } .r-CAUTION td.fl { color: #A8700C; }
  .r-NOTE td.fl { color: #5B6E86; } .r-PASS td.fl { color: #0E7C66; }
  .w { font-size: 8.5pt; color: #555; margin-top: 3px; }
  .sub { font-size: 9pt; color: #555; margin: 0 0 10px; }
  ol.fx { padding-left: 18px; } ol.fx li { margin-bottom: 11px; }
  .mv { font-family: Consolas, monospace; font-size: 9.5pt; }
  .ok { border-left: 3px solid #0E7C66; background: #e7f2eb; padding: 9px 13px; color: #0E7C66; }
  .part { border-left: 3px solid #A8700C; background: #fdf4e3; padding: 9px 13px; color: #A8700C; }
  .rl { border-left: 3px solid #A8700C; background: #fdf4e3; padding: 9px 13px; margin-bottom: 8px; }
  .rl p { margin: 4px 0 0; font-size: 9pt; } .rl cite { font-size: 8pt; color: #666; font-style: normal; }
  .foot { margin-top: 26px; padding-top: 11px; border-top: 1px solid #ccc; font-size: 8.5pt; color: #666; }
  tr, li, .rl { break-inside: avoid; }
  </style></head><body>
  <h1>NanoCheck report</h1>
  <div class="meta">${esc(CLS.label)} &nbsp;·&nbsp; ${esc(when)} &nbsp;·&nbsp; NanoCheck ${esc(CFG.version || "")}</div>

  <div class="verdict v-${esc(r.verdict).replace(/\s/g, "")}">
    <b>${esc(r.verdict)}</b>
    <span>${esc((VERDICT_TEXT[r.verdict] || ["", ""])[0])}</span>
  </div>

  <h2>Interpretation</h2>
  ${interpret(r, CLS).map(t => `<p class="int">${esc(t)}</p>`).join("")}

  <h2>Parameters</h2>
  <table><thead><tr><th>Parameter</th><th class="n">This recipe</th>
    <th class="n">Published central range</th><th class="n">Evidence</th><th></th></tr></thead>
    <tbody>${rows}</tbody></table>

  ${rules}
  ${fixes}

  <h2>Recipe as entered</h2>
  <table><thead><tr><th>Role</th><th>Material</th><th class="n">Entered</th><th class="n">As mass</th></tr></thead>
    <tbody>${comps}</tbody></table>
  ${proc ? `<table style="margin-top:10px"><thead><tr><th>Process</th><th class="n">Value</th></tr></thead><tbody>${proc}</tbody></table>` : ""}

  <div class="foot">
    A pass means this recipe sits where particles have been reported, not that the batch will succeed.
    NanoCheck does not predict particle size, entrapment efficiency or drug loading, because the published
    literature does not support prediction across laboratories.
    Generated by NanoCheck, github.com/manavpratapsharma-lang/nanocheck
  </div></body></html>`;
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
  const r = check(recipe, CLS, CFG.materials, CFG.rules, CFG.drugs);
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
  v.className = "vcard v-" + String(r.verdict).replace(/\s/g, "");
  v.innerHTML = ""; v.append(el("b", { text: lead }), el("span", { text: sub }));
  const V = CLS.validation || {};
  $("#resCount").textContent = (V.specificity_lopo != null)
    ? `specificity ${(V.specificity_lopo * 100).toFixed(0)}% on held-out papers`
    : `no held-out validation for this class yet \u00b7 ${(CLS.sources || []).length} source papers`;

  const tb = $("#rows"); tb.innerHTML = "";
  r.results.forEach(x => {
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

  // the drug's chemistry, which several checks and rules depend on
  const ch = $("#chem"); ch.innerHTML = "";
  if (r.drugInfo) {
    const d = r.drugInfo;
    ch.appendChild(el("div", { class: "chemhd",
      text: "Drug chemistry  \u00b7  " + d.name + (d.alias ? "   (matched from " + d.alias + ")" :
            d.matchedFrom ? "   (matched from " + d.matchedFrom + ")" : "") }));
    const g = el("div", { class: "chemgrid" });
    [["logP", d.alogp, "lipophilicity, decides whether the drug partitions into the carrier"],
     ["MW", d.mw + " g/mol", "size, decides how well it packs into an ordered matrix"],
     ["TPSA", d.psa + " \u00c5\u00b2", "polar surface area"],
     ["H-bond donors", d.hbd, ""], ["H-bond acceptors", d.hba, ""],
     ["Rotatable bonds", d.rtb, ""], ["Rule of 5 violations", d.ro5_violations, ""]
    ].forEach(([k, v, why]) => {
      g.append(el("div", { class: "ck", text: k }),
               el("div", { class: "cv", text: String(v) }));
    });
    ch.appendChild(g);
    if (d.class_note) ch.appendChild(el("div", { class: "chemnote", text: d.class_note }));
    const link = el("span", { class: "doi", text: d.chembl + " on ChEMBL" });
    link.addEventListener("click", () => window.api.openExternal("https://www.ebi.ac.uk/chembl/compound_report_card/" + d.chembl + "/"));
    ch.appendChild(link);
  } else {
    const nm = (r.normalised || []).find(c => c.role === "drug" && c.name);
    if (nm) ch.appendChild(el("div", { class: "chemnote",
      text: nm.name + " is not in the bundled chemistry database, so the lipophilicity check is not run. Enter its logP and molecular weight in the process fields to switch that check on." }));
  }

  // blocked conversions, explained rather than fatal
  const eb = $("#errors"); eb.innerHTML = "";
  (r.blocked || []).forEach(b => {
    eb.appendChild(el("div", { class: "blocked" }, [
      el("b", { text: "Could not convert this amount" }), el("span", { text: b })]));
  });
  (r.errors || []).forEach(e => eb.appendChild(el("div", { class: "err", text: e })));

  // what to change. Only worth showing when something is actually wrong.
  lastResult = { r, recipe, sg: null };
  const fx = $("#fixes"); fx.innerHTML = "";
  if (r.verdict === "FAIL" || r.verdict === "CAUTION" || (r.blocked || []).length) {
    let sg = null;
    try { sg = suggest(recipe, CLS, CFG.materials, CFG.rules, CFG.drugs); } catch (e) { sg = null; }
    lastResult.sg = sg;
    if (sg && sg.needed && sg.steps.length) {
      fx.appendChild(el("div", { class: "fixhd", text: "What to change so it forms" }));
      fx.appendChild(el("p", { class: "fixsub",
        text: "Found by re-running the full check against every alternative, not by a rule of thumb. Each step is the single change that moves the most parameters inside published ranges." }));
      sg.steps.forEach((st, i) => {
        const body = el("div");
        body.appendChild(el("div", { class: "fixwhat" }, [
          el("b", { text: st.label }), document.createTextNode(st.name ? "  (" + st.name + ")" : "")]));
        body.appendChild(el("div", { class: "fixmove" }, [
          el("span", { class: "from", text: st.from }),
          el("span", { class: "arr", text: "\u2192" }),
          el("span", { class: "to", text: st.to })]));
        if (st.fixed && st.fixed.length)
          body.appendChild(el("div", { class: "fixfixes", text: "Brings inside range: " + st.fixed.join(", ") }));
        fx.appendChild(el("div", { class: "fixstep" }, [
          el("div", { class: "fixnum", text: String(i + 1) }), body]));
      });
      fx.appendChild(el("div", { class: sg.fixedAll ? "fixdone" : "fixpart",
        text: sg.fixedAll
          ? "With those changes every parameter sits inside published practice. That is not a promise the batch will work, only that it is no longer ruled out on composition."
          : "Those changes help but do not clear everything. The remaining failures may need a different material or a different method." }));
    }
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
  // Read these from the class file. They changed once already while this panel
  // carried its own copy, and the page then showed figures the data did not support.
  const sp = CFG.classes.find(c => c.id === "spanlastic") || {};
  const V = sp.validation || {}, EV = sp.evidence || {};
  const ratio = (a, b) => (a != null && b != null) ? `${a} / ${b}` : "not tested";
  [["Specificity, leave-one-paper-out",
    V.specificity_lopo != null ? Math.round(V.specificity_lopo * 100) + "%" : "not tested"],
   ["Published formulations correctly passed", ratio(V.passed, V.total)],
   // Not a ratio. Both documented failures sit at 50% w/w edge activator, the
   // band's own upper edge, so the band passes them: sensitivity is 0 of 2.
   ["Genuine failures in the corpus", V.failures_tested == null ? "not recorded"
     : V.failures_caught > 0
       ? `${V.failures_tested}, ${V.failures_caught} flagged by the composition band`
       : `${V.failures_tested}, none flagged by the composition band`],
   ["Papers in the reference set", EV.papers != null ? String(EV.papers) : "not recorded"]]
    .forEach(([k, val]) => { s.append(el("div", { text: k }), el("div", { text: val })); });
  b.appendChild(s);
  if (V.measured_on) b.appendChild(el("p", { class: "muted", text: "Measured on " + V.measured_on }));
  b.appendChild(el("p", { text: "The envelope is rebuilt from scratch excluding each paper before that paper is tested, so the specificity is not circular. The two missed failures were a Span 40 batch and a Span 80 batch, both from PMC7909477 and both at 50% w/w edge activator with Tween 60, a composition that sits inside the envelope and failed because of surfactant alkyl chain grade. A composition check cannot see that." }));

  b.appendChild(el("h3", { text: "Carrier classes" }));
  CFG.classes.forEach(c => {
    const card = el("div", { class: "classcard" });
    card.appendChild(el("span", { class: "st st-" + c.status.replace(/-/g, ""), text: c.status.replace(/-/g, " ") }));
    card.appendChild(el("b", { text: c.label }));
    card.appendChild(el("p", { text: c.notes || "" }));
    b.appendChild(card);
  });

  // A class file may list sources as bare DOI strings or as one object per paper.
  // Calling startsWith on the object form threw and left the whole panel blank.
  const doiOf = x => (typeof x === "string" ? x : (x && x.doi) || "");
  const withSrc = CFG.classes.find(c => (c.sources || []).some(x => doiOf(x).startsWith("10.")));
  if (withSrc) {
    b.appendChild(el("h3", { text: "Reference set" }));
    b.appendChild(el("p", { text: "Every row in the envelope is traceable to one of these papers." }));
    withSrc.sources.map(doiOf).filter(x => x.startsWith("10.")).forEach(d => {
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


// How to describe a drug's status. ChEMBL's clinical phase mostly tracks US and
// EU approvals, so drugs licensed only in India, Japan, China or Korea sit at
// phase 2 or 3 there even though they are sold in pharmacies. A WHO ATC code is
// assigned to substances with medicinal products on the market, so it is a
// better signal for those drugs than the phase alone. It is not proof of
// approval in any one country, and the wording says so.
function drugStatus(d) {
  if (d.phase === 4) return "approved";
  if (d.atc) return "marketed outside the US";
  return d.phase ? "phase " + d.phase : "\u2014";
}

/* ---------- projects (.nanocheck files) ---------- */
// Put a saved recipe back into the form, whatever class it belongs to.
function applyRecipe(classId, recipe) {
  const sel = $("#classSel");
  if (!CFG.classes.find(c => c.id === classId)) return "This project uses a carrier class this version does not have.";
  if (CLS.id !== classId) { sel.value = classId; CLS = CFG.classes.find(c => c.id === classId); $("#classNote").textContent = CLS.notes || ""; buildForm(); }
  const used = new Set();
  (recipe.components || []).forEach(rc => {
    const i = (CLS.components || []).findIndex((c, k) => !used.has(k) && c.role === rc.role);
    if (i < 0) return;
    used.add(i);
    const n = $(`[data-k="name"][data-i="${i}"]`); if (n) n.value = rc.name ?? "";
    const a = $(`[data-k="amount"][data-i="${i}"]`); if (a) a.value = rc.amount ?? "";
    const u = $(`[data-k="unit"][data-i="${i}"]`); if (u && rc.unit) u.value = rc.unit;
  });
  Object.entries(recipe.process || {}).forEach(([k, v]) => {
    const n = $(`[data-p="${k}"]`); if (!n) return;
    if (n.type === "checkbox") n.checked = !!v; else n.value = v ?? "";
    if (n.tagName === "SELECT") n.dispatchEvent(new Event("change"));
  });
  run();
  return null;
}

// One small dialog serves both saving (two boxes) and opening (one box).
function askPassword(mode) {
  const dlg = $("#pwDlg"), p1 = $("#pw1"), p2 = $("#pw2"), err = $("#pwErr");
  const saving = mode === "save";
  $("#pwTitle").textContent = saving ? "Protect this project" : "This project is locked";
  $("#pwText").textContent = saving
    ? "Leave both boxes empty to save without a password. If you set one and forget it, the project cannot be recovered."
    : "Type the password that was used when it was saved.";
  $("#pw2wrap").hidden = !saving;
  $("#pwOk").textContent = saving ? "Save" : "Open";
  p1.value = ""; p2.value = ""; err.hidden = true;
  return new Promise(resolve => {
    const onOk = e => {
      if (saving && p1.value !== p2.value) {
        e.preventDefault(); err.textContent = "The two passwords do not match."; err.hidden = false; p2.focus(); return;
      }
      if (saving && p1.value && p1.value.length < 8) {
        e.preventDefault(); err.textContent = "Use at least 8 characters, or leave both boxes empty."; err.hidden = false; p1.focus(); return;
      }
      if (!saving && !p1.value) { e.preventDefault(); err.textContent = "Type the password."; err.hidden = false; return; }
    };
    $("#pwOk").addEventListener("click", onOk);
    dlg.addEventListener("close", () => {
      $("#pwOk").removeEventListener("click", onOk);
      const v = p1.value; p1.value = ""; p2.value = "";
      resolve(dlg.returnValue === "ok" ? v : null);
    }, { once: true });
    dlg.returnValue = "";
    dlg.showModal(); p1.focus();
  });
}

function showError(text) {
  const n = el("div", { class: "err", role: "alert", text });
  $("#errors").appendChild(n);
  setTimeout(() => n.remove(), 7000);
}

function flash(btn, text, ms = 2400) {
  const was = btn.dataset.label || btn.textContent;
  btn.dataset.label = was; btn.textContent = text;
  setTimeout(() => { btn.textContent = was; }, ms);
}

async function saveProject() {
  const btn = $("#projSaveBtn");
  const password = await askPassword("save");
  if (password === null) return;
  const recipe = readRecipe();
  const stamp = new Date().toISOString().slice(0, 10);
  const res = await window.api.projectSave({
    project: { class_id: CLS.id, recipe, saved_at: new Date().toISOString(),
               verdict_when_saved: lastResult && lastResult.r ? lastResult.r.verdict : null },
    password: password || null,
    suggested: `${CLS.id}-${stamp}.nanocheck`
  });
  if (res.ok) flash(btn, res.locked ? "Saved with password" : "Saved");
  else if (!res.cancelled) flash(btn, "Could not save", 3200);
}

async function openProject() {
  const btn = $("#projOpenBtn");
  const pick = await window.api.projectPick();
  if (!pick.ok) { if (!pick.cancelled) showError(pick.error); return; }
  let res, password = null;
  for (let attempt = 0; attempt < 5; attempt++) {
    if (pick.locked) {
      password = await askPassword("open");
      if (password === null) return;
    }
    res = await window.api.projectOpen({ password });
    if (res.ok || !res.wrongPassword) break;
    showError("That password does not open this project. Try again.");
  }
  if (!res || !res.ok) { if (res) showError(res.error); return; }
  const problem = applyRecipe(res.project.class_id, res.project.recipe || {});
  if (problem) showError(problem); else flash(btn, "Opened " + res.name);
}

/* ---------- Ask Claude (optional, off by default) ---------- */
let CLAUDE = { enabled: false };

async function refreshClaude() {
  try { CLAUDE = await window.api.claudeStatus(); } catch { CLAUDE = { enabled: false }; }
  $("#ask").hidden = !(CLAUDE.enabled && CLAUDE.hasKey);
}

function claudeContext() {
  const { r, recipe, sg } = lastResult;
  const round = (v, dp) => (Number.isFinite(v) ? Number(v.toFixed(dp ?? 2)) : null);
  const method = (CLS.methods || []).find(m => m.id === (recipe.process || {}).method);
  return {
    classLabel: CLS.label,
    method: method ? method.label : null,
    components: recipe.components,
    process: Object.fromEntries(Object.entries(recipe.process || {}).filter(([k]) => k !== "method")),
    drug: r.drugInfo ? { alogp: r.drugInfo.alogp, mw: r.drugInfo.mw } : null,
    verdict: r.verdict,
    results: r.results.map(x => ({
      label: x.label, unit: x.unit, flag: x.flag, tier: x.tier, n_papers: x.n_papers,
      value: round(x.value, x.dp), p5: (x.envelope || {}).p5, p95: (x.envelope || {}).p95
    })),
    rules: (r.rules || []).map(x => ({ flag: x.flag, message: x.label })),
    steps: sg && sg.steps ? sg.steps.map(s => ({ label: s.label, name: s.name, from: s.from, to: s.to })) : []
  };
}

async function askClaude() {
  if (!lastResult || !lastResult.r) return;
  const out = $("#askOut"), btn = $("#askBtn");
  btn.disabled = true; btn.textContent = "Asking Claude…";
  out.innerHTML = "";
  try {
    const res = await window.api.claudeAsk({ ctx: claudeContext(), question: $("#askQ").value });
    if (!res.ok) { out.appendChild(el("div", { class: "err", text: res.error })); return; }
    // Plain text only: the answer is never treated as HTML.
    res.text.split(/\n{2,}/).forEach(par => out.appendChild(el("p", { text: par.trim() })));
    out.appendChild(el("div", { class: "askfoot",
      text: "Written by " + ((CLAUDE.models || {})[res.model] || res.model).replace(/ \(.*\)$/, "") + ". It explains NanoCheck's result and can be wrong. The verdict comes from the published data, not from Claude." }));
  } finally {
    btn.disabled = false; btn.textContent = "Explain this result";
  }
}

async function renderSettings() {
  await refreshClaude();
  const sel = $("#clModel");
  if (!sel.options.length) Object.entries(CLAUDE.models || {}).forEach(([id, label]) => sel.appendChild(el("option", { value: id, text: label })));
  sel.value = CLAUDE.model;
  $("#clEnabled").checked = !!CLAUDE.enabled;
  $("#clKey").value = "";
  $("#clKeyState").textContent = CLAUDE.hasKey
    ? (CLAUDE.keyStoredSecurely ? "A key is saved, encrypted by Windows for your user account." : "A key is held for this session only. It will be forgotten when NanoCheck closes.")
    : (CLAUDE.secureStorage ? "No key saved yet." : "No key saved. This computer cannot encrypt it, so a key you add is kept only until NanoCheck closes.");
  $("#clMsg").innerHTML = "";
}

async function saveClaude(removeKey) {
  const res = await window.api.claudeSave({
    enabled: $("#clEnabled").checked, model: $("#clModel").value,
    key: removeKey ? null : $("#clKey").value || null, removeKey: !!removeKey
  });
  await renderSettings();
  $("#clMsg").appendChild(el("div", { class: res.ok ? "okline" : "err", text: res.ok ? (removeKey ? "Key removed." : "Saved.") : res.error }));
}

/* ---------- boot ---------- */
(async function boot() {
  const sp = $("#splash");
  const tick = k => { const li = sp && sp.querySelector(`[data-k="${k}"]`); if (li) li.dataset.done = "1"; };
  CFG = await window.api.loadConfig();
  if (sp) {
    const reduced = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const counts = {
      classes: (CFG.classes || []).length,
      materials: Object.keys(CFG.materials || {}).length,
      drugs: Object.keys((CFG.drugs && CFG.drugs.drugs) || {}).length,
      rules: ((CFG.rules || {}).rules || []).length
    };
    ["classes", "materials", "drugs", "rules"].forEach((k, i) => {
      const li = sp.querySelector(`[data-k="${k}"]`);
      if (li) li.textContent = counts[k] + " " + li.textContent;
      setTimeout(() => tick(k), reduced ? 0 : 170 * (i + 1));
    });
    setTimeout(() => { sp.dataset.done = "1"; }, reduced ? 120 : 1050);
  }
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
  $("#pdfBtn") && $("#pdfBtn").addEventListener("click", async () => {
    if (!lastResult) { run(); }
    if (!lastResult) return;
    const btn = $("#pdfBtn"), was = btn.textContent;
    btn.textContent = "Preparing\u2026"; btn.disabled = true;
    try {
      const html = buildReportHtml(lastResult.r, lastResult.sg, lastResult.recipe);
      const stamp = new Date().toISOString().slice(0, 10);
      const res = await window.api.exportPdf({ html, suggested: `nanocheck-${CLS.id}-${stamp}.pdf` });
      btn.textContent = res && res.ok ? "Saved" : (res && res.cancelled ? was : "Could not save");
      if (res && res.ok) setTimeout(() => { btn.textContent = was; }, 2200);
      else if (!res || !res.cancelled) setTimeout(() => { btn.textContent = was; }, 2600);
    } catch (e) {
      btn.textContent = "Could not save"; setTimeout(() => { btn.textContent = was; }, 2600);
    } finally { btn.disabled = false; }
  });
  $("#demoBtn").addEventListener("click", loadDemo);
  $("#clearBtn").addEventListener("click", () => { buildForm(); run(); });
  $("#projSaveBtn").addEventListener("click", saveProject);
  $("#projOpenBtn").addEventListener("click", openProject);
  $("#askBtn").addEventListener("click", askClaude);
  $("#clSave").addEventListener("click", () => saveClaude(false));
  $("#clRemove").addEventListener("click", () => saveClaude(true));
  $("#clGetKey").addEventListener("click", () => window.api.openExternal("https://console.anthropic.com/settings/keys"));
  refreshClaude();
})();
