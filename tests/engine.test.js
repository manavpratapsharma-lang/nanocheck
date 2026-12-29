import { describe, it, expect } from "vitest";
import { createRequire } from "module";
const require = createRequire(import.meta.url);

const { check, suggest, resolveDrug, toMg, flagFor } = require("../app/engine.js");
const h = require("./helpers.js");
const run = (recipe, classId) => check(h.clone(recipe), h.loadClass(classId), h.materials, h.rules, h.drugs);

describe("the regression that started the project", () => {
  it("still fails the original eight-batch spanlastic protocol", () => {
    expect(run(h.KNOWN_BAD, "spanlastic").verdict).toBe("FAIL");
  });

  it("passes the corrected protocol", () => {
    expect(run(h.CORRECTED, "spanlastic").verdict).toBe("PASS");
  });

  it("names the edge activator fraction as one of the failures", () => {
    const r = run(h.KNOWN_BAD, "spanlastic");
    const failed = r.results.filter(x => x.flag === "FAIL").map(x => x.id);
    expect(failed.length).toBeGreaterThanOrEqual(3);
    expect(failed.join(" ")).toMatch(/edge|ea_/i);
  });
});

describe("suggest()", () => {
  it("finds changes that turn the known-bad protocol into a pass or near pass", () => {
    const s = suggest(h.clone(h.KNOWN_BAD), h.loadClass("spanlastic"), h.materials, h.rules, h.drugs);
    expect(s.needed).toBe(true);
    expect(s.steps.length).toBeGreaterThan(0);
    expect(s.steps.length).toBeLessThanOrEqual(3);
    const failsBefore = s.base.results.filter(x => x.flag === "FAIL").length;
    const failsAfter = s.final.results.filter(x => x.flag === "FAIL").length;
    expect(failsAfter).toBeLessThan(failsBefore);
  });

  it("does nothing when the recipe already passes", () => {
    const s = suggest(h.clone(h.CORRECTED), h.loadClass("spanlastic"), h.materials, h.rules, h.drugs);
    expect(s.needed).toBe(false);
    expect(s.steps).toEqual([]);
  });
});

describe("every class and every method", () => {
  for (const id of h.classIds) {
    const c = h.loadClass(id);
    for (const m of (c.methods || [{ id: null }])) {
      it(`${id} / ${m.id ?? "no method"} runs check and suggest without throwing`, () => {
        const recipe = h.genericRecipe(c, m.id);
        expect(() => check(h.clone(recipe), c, h.materials, h.rules, h.drugs)).not.toThrow();
        expect(() => suggest(h.clone(recipe), c, h.materials, h.rules, h.drugs)).not.toThrow();
      });
    }
  }
});

describe("confidence tiers never overstate the evidence", () => {
  const env = { p5: 10, p95: 20, lo: 5, hi: 25 };
  it("a validated parameter can FAIL", () => expect(flagFor(100, env, "validated")).toBe("FAIL"));
  it("a provisional FAIL is downgraded to CAUTION", () => expect(flagFor(100, env, "provisional")).toBe("CAUTION"));
  it("an indicative FAIL is downgraded to NOTE", () => expect(flagFor(100, env, "indicative")).toBe("NOTE"));
  it("a parameter with no data is never reported as a pass", () => expect(flagFor(15, env, "none")).not.toBe("PASS"));
  it("a missing value is NO DATA, not a pass", () => expect(flagFor(null, env, "validated")).toBe("NO DATA"));
  it("hard physical bounds ignore the tier", () => {
    expect(flagFor(1, { ...env, hard_floor: 2 }, "indicative")).toBe("FAIL");
    expect(flagFor(99, { ...env, hard_ceiling: 50 }, "indicative")).toBe("FAIL");
  });
  it("inside the 5th to 95th percentile band passes", () => expect(flagFor(15, env, "validated")).toBe("PASS"));
  it("between the band and the observed range is CAUTION", () => expect(flagFor(22, env, "validated")).toBe("CAUTION"));
});

describe("unit conversion", () => {
  it("no material raises a hard error when entered by volume", () => {
    const bad = [];
    for (const name of Object.keys(h.materials)) {
      const r = run({
        components: [
          { role: "drug", name: "Isradipine", amount: 10, unit: "mg" },
          { role: "bilayer_former", name: "Span 60", amount: 100, unit: "mg" },
          { role: "edge_activator", name, amount: 0.5, unit: "mL" }
        ],
        process: { method: "thin_film", aqueous_ml: 10, process_temp_c: 60 }
      }, "spanlastic");
      if (r.errors.length) bad.push(`${name}: ${r.errors.join("; ")}`);
    }
    expect(bad).toEqual([]);
  });

  it("mg passes through unchanged", () => {
    expect(toMg(h.materials, "Span 60", 150, "mg").mg).toBe(150);
  });

  it("grams convert to mg", () => {
    expect(toMg(h.materials, "Span 60", 0.15, "g").mg).toBeCloseTo(150, 6);
  });
});

describe("the merged corpus", () => {
  it("every class records how many papers stand behind it", () => {
    for (const id of h.classIds) {
      const c = h.loadClass(id);
      if (!c.evidence) continue;
      expect(typeof c.evidence.papers, id).toBe("number");
      expect(typeof c.evidence.lopo_tested, id).toBe("boolean");
    }
  });

  it("never calls a class validated without leave-one-paper-out testing", () => {
    // Having eight papers makes a class eligible. It is not the same as having
    // shown the envelopes predict, and the two must not be conflated.
    const wrong = h.classIds.filter(id => {
      const c = h.loadClass(id);
      return c.status === "validated" && c.evidence && !c.evidence.lopo_tested;
    });
    expect(wrong).toEqual([]);
  });

  it("keeps the extraction detail already recorded per paper", () => {
    const t = h.loadClass("transfersome");
    expect(t.sources.some(s => typeof s === "object" && s.doi)).toBe(true);
  });

  it("gives the new classes real envelopes, not placeholders", () => {
    for (const id of ["ethosome", "transethosome", "snedds"]) {
      const c = h.loadClass(id);
      const real = c.derived.filter(d => d.envelope && d.envelope.p95 != null);
      expect(real.length, id).toBeGreaterThanOrEqual(3);
      for (const d of c.derived) expect(d.why, id + "." + d.id).toBeTruthy();
    }
  });

  // Was "fails a transethosome at 45 percent ethanol, as reported", asserting FAIL.
  // That was wrong twice over. The reported rupture at 45% v/v (PMC9696396) is an
  // ethosome result that I over-generalised; the extracted corpus holds 8 formed
  // transethosome batches at 55% v/v across 2 papers. And transethosome is
  // provisional, which rule 2 caps at CAUTION, so FAIL was only ever reachable
  // through the hard ceiling bypass. The guard is kept: 45% must still not pass.
  it("warns but does not fail a transethosome at 45 percent ethanol", () => {
    const r = check({
      components: [
        { role: "drug", name: "Isradipine", amount: 10, unit: "mg" },
        { role: "bilayer_former", name: "Phospholipon 90G", amount: 200, unit: "mg" },
        { role: "edge_activator", name: "Sodium deoxycholate", amount: 30, unit: "mg" }],
      process: { method: "cold", aqueous_ml: 10, ethanol_pct: 45, process_temp_c: 25 }
    }, h.loadClass("transethosome"), h.materials, h.rules, h.drugs);
    expect(r.verdict).not.toBe("PASS");
    expect(r.verdict).toBe("CAUTION");
  });

  it("fails a SNEDDS preconcentrate with no surfactant at all", () => {
    const r = check({
      components: [
        { role: "drug", name: "Isradipine", amount: 20, unit: "mg" },
        { role: "oil", name: "Capryol 90", amount: 900, unit: "mg" }],
      process: { method: "simple_mixing", water_pct: 0 }
    }, h.loadClass("snedds"), h.materials, h.rules, h.drugs);
    expect(r.verdict).toBe("FAIL");
  });
});

describe("failure rules from published batches", () => {
  const at = t => { const r = h.clone(h.CORRECTED); r.process.process_temp_c = t; r.process.method = "thin_film"; return r; };

  it("fails a hydration below the bilayer transition temperature", () => {
    const r = run(at(40), "spanlastic");
    const tc = (r.rules || []).find(x => x.id === "hydration-below-tc");
    expect(tc).toBeTruthy();
    expect(tc.flag).toBe("FAIL");
    expect(tc.label).toMatch(/40 C is below the 53 C/);
  });

  it("says nothing about transition temperature when the process is hot enough", () => {
    expect((run(at(60), "spanlastic").rules || []).some(x => x.id === "hydration-below-tc")).toBe(false);
  });

  it("reads the limit from the materials table, not from the rule", () => {
    // Span 40 melts lower than Span 60, so the same temperature is fine for one
    // and not the other. A rule with a number baked in could not do this.
    const swap = n => { const r = at(48); r.components[1].name = n; return r; };
    expect((run(swap("Span 60"), "spanlastic").rules || []).some(x => x.id === "hydration-below-tc")).toBe(true);
    expect((run(swap("Span 40"), "spanlastic").rules || []).some(x => x.id === "hydration-below-tc")).toBe(false);
  });

  it("every rule names its sources and a paper count", () => {
    for (const r of h.rules.rules) {
      expect(Array.isArray(r.sources), r.id).toBe(true);
      expect(r.sources.length, r.id).toBeGreaterThan(0);
      expect(typeof r.n_papers, r.id).toBe("number");
    }
  });
});

describe("the failure reference store", () => {
  const fail = require("../data/failures.json");

  it("keeps every row from the source table", () => {
    expect(fail.failures.length).toBe(91);
  });

  it("gives all but a handful a source reference", () => {
    expect(fail.failures.filter(f => !f.sources.length).length).toBeLessThanOrEqual(1);
  });

  it("maps most of them onto a carrier class", () => {
    expect(fail.failures.filter(f => f.classes.length).length).toBeGreaterThanOrEqual(80);
  });

  it("names only classes that exist, or none at all", () => {
    const known = new Set([...h.classIds, "ethosome", "transethosome", "snedds"]);
    const bad = fail.failures.flatMap(f => f.classes).filter(c => !known.has(c));
    expect([...new Set(bad)]).toEqual([]);
  });
});

describe("materials the user adds", () => {
  // The shipped table will never hold every excipient on sale, so a material
  // the user supplies has to work exactly like one of ours.
  const withCustom = extra => ({ ...h.materials, ...extra });

  it("converts a volume using a density the user supplied", () => {
    const mats = withCustom({ "Lab surfactant X": { hlb: 14, density: 1.05, state: "liquid", aliases: [] } });
    const r = toMg(mats, "Lab surfactant X", 0.5, "mL");
    expect(r.mg).toBeCloseTo(525, 6);
    expect(r.error).toBeUndefined();
  });

  it("blocks a volume when the user left the density blank, and says why", () => {
    const mats = withCustom({ "Lab solid Y": { hlb: 5, density: null, state: "solid", aliases: [] } });
    const r = toMg(mats, "Lab solid Y", 0.5, "mL");
    expect(r.mg).toBe(null);
    expect(r.blocked).toMatch(/solid/i);
    expect(r.blocked).not.toMatch(/materials\.json/);
  });

  it("uses a user HLB in the blend calculation", () => {
    const mats = withCustom({ "Lab surfactant X": { hlb: 14, density: null, state: "solid", aliases: ["LSX"] } });
    const recipe = {
      components: [
        { role: "drug", name: "Isradipine", amount: 10, unit: "mg" },
        { role: "bilayer_former", name: "Span 60", amount: 150, unit: "mg" },
        { role: "edge_activator", name: "Lab surfactant X", amount: 38, unit: "mg" }],
      process: { method: "thin_film", organic_ml: 5, aqueous_ml: 10, solvent_removed: true, process_temp_c: 60 }
    };
    const r = check(h.clone(recipe), h.loadClass("spanlastic"), mats, h.rules, h.drugs);
    const hlb = r.results.find(x => /hlb/i.test(x.id + " " + x.label));
    expect(hlb).toBeTruthy();
    expect(hlb.value).toBeGreaterThan(4.7);
    expect(hlb.value).toBeLessThan(14);
    expect(r.errors).toEqual([]);
  });

  it("matches a user material by its alias too", () => {
    const mats = withCustom({ "Lab surfactant X": { hlb: 14, density: 1.05, state: "liquid", aliases: ["LSX"] } });
    expect(toMg(mats, "LSX", 1, "mL").mg).toBeCloseTo(1050, 6);
  });
});

describe("drug database", () => {
  it("bundles at least 4,000 drugs", () => {
    expect(Object.keys(h.drugs.drugs).length).toBeGreaterThanOrEqual(4000);
  });

  const probes = {
    paracetamol: "Acetaminophen", salbutamol: "Albuterol", rifampicin: "Rifampin",
    "metformin hcl": "Metformin Hydrochloride", Isradipine: "Isradipine",
    "valproic acid": "Valproic Acid", "atorvastatin calcium": "Atorvastatin Calcium"
  };
  for (const [q, want] of Object.entries(probes)) {
    it(`resolves "${q}" to ${want}`, () => expect(resolveDrug(q, h.drugs)?.name).toBe(want));
  }

  it("covers drugs approved outside the United States", () => {
    // The base list came from an FDA-approved library, which silently dropped
    // drugs licensed only in India, Japan, China or Korea. An Indian researcher
    // checking a cilnidipine recipe used to get nothing back.
    const missing = ["Cilnidipine", "Azelnidipine", "Efonidipine", "Benidipine", "Aranidipine",
      "Teneligliptin", "Fimasartan", "Itopride", "Doxofylline", "Eperisone", "Ormeloxifene"]
      .filter(n => !resolveDrug(n, h.drugs));
    expect(missing).toEqual([]);
  });

  it("resolves brand and local names for them", () => {
    expect(resolveDrug("Atelec", h.drugs)?.name).toBe("Cilnidipine");
    expect(resolveDrug("Coniel", h.drugs)?.name).toBe("Benidipine");
    expect(resolveDrug("Centchroman", h.drugs)?.name).toBe("Ormeloxifene");
  });

  it("carries no stray development codes in drug names", () => {
    // ChEMBL's preferred name for manidipine is "Manidipine 6300".
    const stray = Object.keys(h.drugs.drugs).filter(k => /^[A-Z][a-z]+ \d{3,}$/.test(k));
    expect(stray).toEqual([]);
    expect(resolveDrug("Manidipine", h.drugs)).toBeTruthy();
    expect(resolveDrug("Manidipine 6300", h.drugs)?.name).toBe("Manidipine");
  });

  it("every synonym points at a drug that exists", () => {
    const broken = Object.entries(h.drugs.synonyms || {}).filter(([, t]) => !h.drugs.drugs[t]);
    expect(broken).toEqual([]);
  });

  it("every drug has numeric chemistry", () => {
    const bad = [];
    for (const [k, v] of Object.entries(h.drugs.drugs)) {
      for (const f of ["alogp", "mw", "psa", "hbd", "hba", "rtb", "ro5_violations"]) {
        if (typeof v[f] !== "number" || !Number.isFinite(v[f])) { bad.push(`${k}.${f}`); break; }
      }
    }
    expect(bad).toEqual([]);
  });

  it("an unknown drug does not crash the check", () => {
    const r = run({ ...h.clone(h.CORRECTED), components: [
      { role: "drug", name: "Notarealdrugzzz", amount: 10, unit: "mg" },
      ...h.CORRECTED.components.slice(1)
    ] }, "spanlastic");
    expect(r.verdict).not.toBe("INPUT ERROR");
  });
});

describe("composition rules", () => {
  it("every rule names its source count and a severity", () => {
    for (const r of h.rules.rules) {
      expect(r.id, JSON.stringify(r)).toBeTruthy();
      expect(["FAIL", "CAUTION", "NOTE"]).toContain(r.severity ?? r.flag);
    }
  });

  it("metformin trips the hydrophilic drug rule in a spanlastic", () => {
    const r = run({ ...h.clone(h.CORRECTED), components: [
      { role: "drug", name: "Metformin", amount: 10, unit: "mg" },
      ...h.CORRECTED.components.slice(1)
    ] }, "spanlastic");
    expect(r.rules.length).toBeGreaterThan(0);
  });
});

describe("the spanlastic edge activator ceiling (PMC9143367)", () => {
  // A D-optimal mixture study runs Span to Tween 80 from 9:1 to 1:9 by parts of
  // total surfactant. All 17 runs formed. The four runs at 1:9, which is 90% w/w
  // edge activator, measured 146.66, 192.82, 391.51 and 647.03 nm.
  // doi:10.3390/pharmaceutics14051024
  //
  // The class file carried hard_ceiling 63.1 with the reason "nothing above
  // 63.1% w/w has been reported to form vesicles". That reason is false, and a
  // hard bound bypasses tier capping, so the app returned FAIL for a composition
  // a paper reports as forming. A band this far outside the central range should
  // warn, not fail.
  const atRatio = ea => ({
    components: [
      { role: "drug", name: "Isradipine", amount: 20, unit: "mg" },
      { role: "bilayer_former", name: "Span 60", amount: 100 - ea, unit: "mg" },
      { role: "edge_activator", name: "Tween 80", amount: ea, unit: "mg" }
    ],
    process: { organic_ml: 5, aqueous_ml: 10, solvent_removed: true, process_temp_c: 65, sonication_min: 5 }
  });
  const ea = r => r.results.find(x => x.id === "ea_pct_ww");

  it("does not fail a reported-formed batch at 90% w/w", () => {
    expect(ea(run(atRatio(90), "spanlastic")).flag).not.toBe("FAIL");
  });

  it("still cautions there, because it is far outside the central band", () => {
    expect(ea(run(atRatio(90), "spanlastic")).flag).toBe("CAUTION");
  });

  it("keeps the central band, which 410 batches in 43 papers reproduce", () => {
    const env = h.loadClass("spanlastic").derived.find(d => d.id === "ea_pct_ww").envelope;
    expect([env.p5, env.p95]).toEqual([10.0, 50.0]);
  });

  it("no longer claims nothing above the ceiling has been reported", () => {
    const d = h.loadClass("spanlastic").derived.find(x => x.id === "ea_pct_ww");
    expect(d.envelope.hard_ceiling).toBeUndefined();
    expect(d.why).not.toMatch(/nothing above/i);
  });
});

describe("hard bounds state a physical basis", () => {
  // A hard bound bypasses tier capping in flagFor, so it returns FAIL whatever the
  // class tier allows. CONTRIBUTING.md reserves that for physical impossibility, and
  // nothing enforced it. Five bounds had been set from small datasets and written as
  // though they were physics; an audit against 2,632 extracted batches found four of
  // them failing compositions that papers report as forming.
  //
  // Declaring the basis is now part of declaring the bound. If you cannot say why a
  // value is physically or definitionally impossible, it is a statistical bound and
  // belongs in lo/hi, where the tier can cap it.
  //
  // This used to walk `derived` only, which is how an unjustified ceiling of 60
  // survived in transfersome's `process_checks`. It now walks every array in the
  // class file that can hold an envelope, so a new section cannot hide one.
  const classIds = h.classIds || [];

  const bounded = c => {
    const out = [];
    for (const [key, list] of Object.entries(c)) {
      if (!Array.isArray(list)) continue;
      for (const d of list) {
        if (!d || typeof d !== "object") continue;
        const e = d.envelope || {};
        if (e.hard_floor == null && e.hard_ceiling == null) continue;
        out.push([key, d.id, e]);
      }
    }
    return out;
  };

  it("every class has at least one derived check", () => {
    expect(classIds.length).toBeGreaterThan(0);
  });

  for (const id of classIds) {
    for (const [key, did, e] of bounded(h.loadClass(id))) {
      it(`${id}.${key}.${did} says why its hard bound is physical`, () => {
        expect(typeof e.hard_basis).toBe("string");
        expect(e.hard_basis.trim().length).toBeGreaterThan(20);
      });
    }
  }
});

describe("bands recompute from the extracted corpus", () => {
  // Three times now a class file has stated a count or an exclusion that nothing
  // checked: a transfersome band claiming 490 batches in 51 papers that no filter
  // reproduced, a spanlastic n of 410 that was counting failed batches, and a
  // SNEDDS n of 431 that was counting every preconcentrate row. The corpus is in
  // the repository, so these are claims the repository can settle.
  //
  // For every band below, p5, p95, the batch count and the paper count are
  // recomputed from data/raw/corpus_2632_rows.csv and compared with the file.
  // Exclusions are read from the envelope's own corpus_excludes, never from here,
  // so a band cannot be made to agree by hiding a filter in the test.
  //
  // A band the corpus cannot speak to is skipped out loud, never silently.

  // parameter -> the corpus column that holds it. A band absent from this map is
  // one the corpus cannot check.
  const COLUMN = {
    "ethosome.derived.ethanol_pct_v": { col: "m_ethanol_pct" },
    "ethosome.derived.pg_pct_v": { col: "m_pg_pct" },
    "ethosome.derived.pl_pct_wv": { col: "m_bilayer_mgml" },
    "ethosome.derived.drug_ratio": { col: "m_drug_ratio" },
    "ethosome.derived.chol_pct_ww": { col: "m_sterol_pct" },
    "transethosome.derived.ethanol_pct_v": { col: "m_ethanol_pct" },
    "transethosome.derived.ea_pct_ww": { col: "m_ea_pct" },
    "transethosome.derived.pl_pct_wv": { col: "m_bilayer_mgml" },
    "transethosome.derived.drug_ratio": { col: "m_drug_ratio" },
    "transethosome.derived.chol_pct_ww": { col: "m_sterol_pct" },
    "transfersome.derived.ea_pct_ww": { col: "m_ea_pct" },
    "transfersome.derived.drug_to_lipid": { col: "m_drug_ratio" },
    "transfersome.process_checks.ethanol_pct": { col: "m_ethanol_pct" },
    "spanlastic.derived.ea_pct_ww": { col: "m_ea_pct" },
    // The SNEDDS oil band comes from ENV-043 and was never rebuilt from these
    // rows, so the corpus corroborates its count but does not set its edges.
    // Its own percentiles are 5.0 and 100.0, the second an artefact of the rows
    // described in the file's data_quality_notes.
    "snedds.derived.oil_pct": {
      col: "m_oil_pct", basis: "preconcentrate", countOnly: true,
      why: "band is ENV-043, not rebuilt from these rows"
    }
  };

  // Bands the corpus has a column for but cannot settle, with the reason. Kept
  // separate from "no column", which is a different kind of silence.
  const PREDATES = {
    "spanlastic.derived.blend_hlb":
      "still carries its original n of 114 from the 11 paper set and was never rebuilt"
  };

  const corpus = h.loadCorpus();
  const skipped = [];

  it("the corpus is in the repository", () => {
    expect(corpus, `${h.CORPUS_PATH} is missing, so no band can be checked`).not.toBeNull();
    expect(corpus.length).toBe(2632);
  });

  if (corpus) {
    const formed = h.formedRows(corpus);

    for (const id of (h.classIds || [])) {
      const c = h.loadClass(id);
      for (const [section, list] of Object.entries(c)) {
        if (!Array.isArray(list)) continue;
        for (const d of list) {
          if (!d || typeof d !== "object") continue;
          const env = d.envelope;
          if (!env || env.n == null) continue;

          const key = `${id}.${section}.${d.id}`;
          const spec = COLUMN[key];
          if (!spec) {
            skipped.push(`${key} (${PREDATES[key] || "no corpus column for it"})`);
            continue;
          }

          // Declared in the envelope, not here. An exclusion names either a
          // paper, where the whole paper is not comparable, or a value, where
          // particular rows are a capture gap rather than a formulation.
          const drops = env.corpus_excludes || [];
          const byPaper = new Set(drops.filter(x => x.paper).map(x => x.paper));
          const byValue = drops.filter(x => x.value != null).map(x => x.value);
          const rows = formed.filter(r =>
            r.cls === (spec.cls || id) &&
            (!spec.basis || (r.amt_basis || "").trim() === spec.basis) &&
            !byPaper.has(h.paperOf(r)) &&
            h.numeric(r, spec.col) !== null &&
            !byValue.includes(h.numeric(r, spec.col)));
          const values = rows.map(r => h.numeric(r, spec.col));

          it(`${key} rests on the batches it says it does`, () => {
            expect(values.length, "batch count").toBe(env.n);
            if (d.n_papers != null) {
              expect(new Set(rows.map(h.paperOf)).size, "paper count").toBe(d.n_papers);
            }
          });

          if (spec.countOnly) {
            skipped.push(`${key} percentiles (${spec.why})`);
            continue;
          }

          it(`${key} has the percentiles the rows give`, () => {
            expect(h.percentile(values, 0.05), "p5").toBeCloseTo(env.p5, 2);
            expect(h.percentile(values, 0.95), "p95").toBeCloseTo(env.p95, 2);
          });
        }
      }
    }
  }

  it("says which bands it could not check", () => {
    // Not a pass or a fail, a statement of coverage. A band the corpus cannot
    // reach should be visible rather than quietly absent.
    const checked = Object.keys(COLUMN).length;
    console.log(`corpus check: ${checked} bands checked, ${skipped.length} not fully checked`);
    skipped.forEach(s => console.log(`  not checked: ${s}`));
    expect(checked).toBeGreaterThan(0);
  });
});

describe("the spanlastic held-out specificity recomputes from the corpus", () => {
  // The figure in classes/spanlastic.json is the one quoted in the README, the
  // paper, the validation panel and the PDF report. It drifted once already,
  // so it is recomputed here rather than trusted: every paper is held out in
  // turn, the 5th to 95th percentile band is refitted on the remaining papers,
  // and that paper's formed batches are then tested against it.
  const corpus = h.loadCorpus();
  const V = h.loadClass("spanlastic").validation;

  it.runIf(corpus)("specificity, passed and total match a fresh leave-one-paper-out run", () => {
    const formed = h.formedRows(corpus)
      .filter(r => r.cls === "spanlastic" && h.numeric(r, "m_ea_pct") != null);
    const papers = [...new Set(formed.map(h.paperOf))];
    let passed = 0;
    for (const p of papers) {
      const others = formed.filter(r => h.paperOf(r) !== p).map(r => h.numeric(r, "m_ea_pct"));
      const p5 = h.percentile(others, 0.05), p95 = h.percentile(others, 0.95);
      for (const r of formed.filter(r => h.paperOf(r) === p)) {
        const v = h.numeric(r, "m_ea_pct");
        if (v >= p5 && v <= p95) passed++;
      }
    }
    expect(formed.length, "total").toBe(V.total);
    expect(papers.length, "papers").toBe(V.papers);
    expect(passed, "passed").toBe(V.passed);
    expect(passed / formed.length, "specificity_lopo").toBeCloseTo(V.specificity_lopo, 3);
  });

  it.runIf(corpus)("sensitivity counts only batches the corpus documents as failures", () => {
    // Three further spanlastic rows did not form but were never characterised.
    // Counting those as tested failures is what produced the false 2 of 3.
    const failures = corpus.filter(r => r.cls === "spanlastic" && /^failed/i.test((r.outcome || "").trim()));
    expect(failures.length, "documented failures").toBe(V.failures_tested);

    const ea = h.loadClass("spanlastic").derived.find(d => d.id === "ea_pct_ww").envelope;
    const caught = failures.filter(r => {
      const v = h.numeric(r, "m_ea_pct");
      return v != null && (v < ea.p5 || v > ea.p95);
    });
    expect(caught.length, "failures the composition band flags").toBe(V.failures_caught);
  });
});

describe("no check falls back to a tier by silence", () => {
  // flagFor caps a verdict by tier, and a check with no tier of its own now
  // inherits its class status. That only works if the class states one. If
  // neither does, the check would quietly land on "indicative" and report a
  // NOTE where it may have meant a FAIL, which is the same silence in a new
  // place.
  for (const id of (h.classIds || [])) {
    const c = h.loadClass(id);
    for (const [section, list] of Object.entries(c)) {
      if (!Array.isArray(list)) continue;
      for (const d of list) {
        if (!d || typeof d !== "object" || !d.envelope) continue;
        if (!("formula" in d) && section !== "process_checks") continue;
        it(`${id}.${section}.${d.id} has a tier, or a class status to inherit`, () => {
          const has = d.tier != null || c.status != null;
          expect(has, `${id}.${d.id} has no tier and ${id} has no status`).toBe(true);
        });
      }
    }
  }
});
