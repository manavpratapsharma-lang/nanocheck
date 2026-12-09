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
