// Shared loaders so every test reads the same bundled data the app ships with.
const fs = require("fs");
const path = require("path");

const ROOT = path.join(__dirname, "..");
const read = p => JSON.parse(fs.readFileSync(path.join(ROOT, p), "utf8"));

const materials = read("data/materials.json").materials;
const rules = read("data/rules.json");
const drugs = read("data/drugs.json");
const classIds = fs.readdirSync(path.join(ROOT, "classes")).filter(f => f.endsWith(".json")).map(f => f.replace(".json", ""));
const loadClass = id => read(`classes/${id}.json`);

// The extracted corpus, so a band's claimed numbers can be recomputed rather than
// trusted. Not shipped with the app; package.json packages data/*.json only.
const CORPUS_PATH = "data/raw/corpus_2632_rows.csv";

// Small RFC 4180 reader. The corpus quotes fields that contain commas, and the
// failure reasons in `outcome` do, so splitting on commas loses rows silently.
function parseCsv(text) {
  const rows = [];
  let row = [], field = "", quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"') { if (text[i + 1] === '"') { field += '"'; i++; } else quoted = false; }
      else field += c;
    } else if (c === '"') quoted = true;
    else if (c === ",") { row.push(field); field = ""; }
    else if (c === "\n") { row.push(field); rows.push(row); row = []; field = ""; }
    else if (c !== "\r") field += c;
  }
  if (field !== "" || row.length) { row.push(field); rows.push(row); }
  return rows;
}

function loadCorpus() {
  const file = path.join(ROOT, CORPUS_PATH);
  if (!fs.existsSync(file)) return null;
  const rows = parseCsv(fs.readFileSync(file, "utf8").replace(/^\uFEFF/, ""));
  const head = rows.shift();
  return rows.filter(r => r.length === head.length)
    .map(r => Object.fromEntries(head.map((h, i) => [h, r[i]])));
}

// A batch counts towards a band only if it formed. `formed` is true for the rows
// the corpus records as formed or optimised, and false for failures and for rows
// that were never characterised.
const formedRows = corpus => corpus.filter(r => r.formed === "True");

// Which paper a row belongs to. PMCID where there is one, DOI otherwise.
const paperOf = r => (r.pmcid || "").trim() || (r.doi || "").trim();

const numeric = (r, col) => {
  const v = (r[col] || "").trim();
  if (v === "") return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
};

// numpy's default "linear" method, which is what the envelopes were built with.
function percentile(values, q) {
  const v = [...values].sort((a, b) => a - b);
  if (!v.length) return null;
  const i = (v.length - 1) * q, lo = Math.floor(i), hi = Math.min(lo + 1, v.length - 1);
  return v[lo] * (1 - (i - lo)) + v[hi] * (i - lo);
}

// The real eight-batch spanlastic protocol that failed in the lab.
const KNOWN_BAD = {
  components: [
    { role: "drug", name: "Isradipine", amount: 10, unit: "mg" },
    { role: "bilayer_former", name: "Span 60", amount: 8, unit: "mg" },
    { role: "edge_activator", name: "Tween 80", amount: 0.2, unit: "mL" }
  ],
  process: { organic_ml: 10, aqueous_ml: 10, solvent_removed: false, process_temp_c: 60, sonication_min: 5 }
};

// The corrected version of the same recipe.
const CORRECTED = {
  components: [
    { role: "drug", name: "Isradipine", amount: 10, unit: "mg" },
    { role: "bilayer_former", name: "Span 60", amount: 150, unit: "mg" },
    { role: "edge_activator", name: "Tween 80", amount: 38, unit: "mg" }
  ],
  process: { organic_ml: 5, aqueous_ml: 10, solvent_removed: true, process_temp_c: 60, sonication_min: 5 }
};

// A filled-in recipe for any class, used to prove nothing throws.
function genericRecipe(c, methodId) {
  const components = (c.components || []).map(x => ({
    role: x.role, label: x.label,
    name: (x.options && x.options.find(o => o !== "none")) || "Isradipine",
    amount: 50, unit: "mg"
  }));
  const process = { method: methodId ?? null };
  (c.process || []).forEach(p => {
    if (p.type === "bool") process[p.id] = true;
    else if (p.type !== "method") process[p.id] = 10;
  });
  process.aqueous_ml = 10; process.process_temp_c = 70; process.ethanol_pct = 30;
  return { components, process };
}

const clone = o => JSON.parse(JSON.stringify(o));

module.exports = { materials, rules, drugs, classIds, loadClass, KNOWN_BAD, CORRECTED, genericRecipe, clone, ROOT,
  CORPUS_PATH, parseCsv, loadCorpus, formedRows, paperOf, numeric, percentile };
