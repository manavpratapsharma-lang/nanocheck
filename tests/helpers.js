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

module.exports = { materials, rules, drugs, classIds, loadClass, KNOWN_BAD, CORRECTED, genericRecipe, clone, ROOT };
