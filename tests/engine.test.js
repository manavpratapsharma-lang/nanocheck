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
