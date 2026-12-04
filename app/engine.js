/* NanoCheck engine.
   Pure functions. No dependencies. Shared by the desktop app and any web build.
   All science lives in classes/*.json and data/materials.json, never here. */

function lookup(materials, name) {
  if (!name) return null;
  if (materials[name]) return materials[name];
  const want = String(name).trim().toLowerCase();
  for (const [k, v] of Object.entries(materials)) {
    if (k.toLowerCase() === want) return v;
    if ((v.aliases || []).some(a => a.toLowerCase() === want)) return v;
  }
  return null;
}

/* Normalise any entered amount to milligrams.
   Returns {mg, note, error}. A volume without a known density is an error, not a guess. */
function toMg(materials, name, amount, unit) {
  const a = Number(amount);
  if (!isFinite(a)) return { mg: null, error: "amount is not a number" };
  const u = String(unit || "mg").toLowerCase();
  if (u === "mg") return { mg: a };
  if (u === "g")  return { mg: a * 1000 };
  if (u === "ug" || u === "µg") return { mg: a / 1000 };
  if (u === "ml" || u === "l") {
    const ml = u === "l" ? a * 1000 : a;
    const m = lookup(materials, name);
    if (!m || m.density == null)
      return { mg: null, error: `no density on file for ${name}. Weigh it, or add a density to materials.json.` };
    const mg = ml * 1000 * m.density;
    return { mg, note: `${ml} mL of ${name} at ${m.density} g/mL = ${Math.round(mg)} mg` };
  }
  return { mg: null, error: `unrecognised unit "${unit}"` };
}

/* Sum the normalised mass of every component with a given role. */
function roleMass(norm, role) {
  return norm.filter(c => c.role === role && c.mg != null).reduce((s, c) => s + c.mg, 0);
}
function roleFirst(norm, role) {
  return norm.find(c => c.role === role && c.mg != null) || null;
}

const FORMULAS = {
  ea_fraction(ctx) {
    const b = roleMass(ctx.norm, "bilayer_former"), e = roleMass(ctx.norm, "edge_activator");
    return (b + e) > 0 ? 100 * e / (b + e) : null;
  },
  sterol_fraction(ctx) {
    const b = roleMass(ctx.norm, "bilayer_former"), s = roleMass(ctx.norm, "sterol");
    return (b + s) > 0 ? 100 * s / (b + s) : null;
  },
  blend_hlb(ctx) {
    const parts = ctx.norm.filter(c =>
      ["bilayer_former", "edge_activator", "stabiliser", "cosurfactant"].includes(c.role) && c.mg > 0);
    let num = 0, den = 0;
    for (const p of parts) {
      const m = lookup(ctx.materials, p.name);
      if (!m || m.hlb == null) continue;
      num += m.hlb * p.mg; den += p.mg;
    }
    return den > 0 ? num / den : null;
  },
  bilayer_conc(ctx) {
    const b = roleMass(ctx.norm, "bilayer_former");
    return ctx.finalVolume > 0 ? b / ctx.finalVolume : null;
  },
  drug_to_bilayer(ctx) {
    const b = roleMass(ctx.norm, "bilayer_former"), d = roleMass(ctx.norm, "drug");
    return b > 0 ? d / b : null;
  },
  drug_to_lipid(ctx) {
    const l = roleMass(ctx.norm, "lipid_solid") + roleMass(ctx.norm, "lipid_liquid");
    const d = roleMass(ctx.norm, "drug");
    return l > 0 ? d / l : null;
  },
  drug_to_polymer(ctx) {
    const p = roleMass(ctx.norm, "polymer"), d = roleMass(ctx.norm, "drug");
    return p > 0 ? d / p : null;
  },
  lipid_fraction(ctx) {
    const l = roleMass(ctx.norm, "lipid_solid") + roleMass(ctx.norm, "lipid_liquid");
    const aq = (ctx.process.aqueous_ml || 0) * 1000;
    return (l + aq) > 0 ? 100 * l / (l + aq) : null;
  },
  liquid_lipid_fraction(ctx) {
    const s = roleMass(ctx.norm, "lipid_solid"), q = roleMass(ctx.norm, "lipid_liquid");
    return (s + q) > 0 ? 100 * q / (s + q) : null;
  },
  stabiliser_to_lipid(ctx) {
    const l = roleMass(ctx.norm, "lipid_solid") + roleMass(ctx.norm, "lipid_liquid");
    const st = roleMass(ctx.norm, "stabiliser");
    return l > 0 ? st / l : null;
  },
  stabiliser_to_oil(ctx) {
    const o = roleMass(ctx.norm, "oil"), st = roleMass(ctx.norm, "stabiliser");
    return o > 0 ? st / o : null;
  },
  lipid_conc(ctx) {
    const lip = roleMass(ctx.norm, "lipid_solid") + roleMass(ctx.norm, "lipid_liquid");
    const aq = Number(ctx.process.aqueous_ml) || 0;
    return aq > 0 && lip > 0 ? lip / aq : null;
  },

  stabiliser_conc(ctx) {
    const st = roleMass(ctx.norm, "stabiliser"), aq = ctx.process.aqueous_ml || 0;
    return aq > 0 ? (st / 1000) / aq * 100 : null;
  },
  oil_fraction(ctx) {
    const o = roleMass(ctx.norm, "oil"), st = roleMass(ctx.norm, "stabiliser"),
          cs = roleMass(ctx.norm, "cosurfactant"), aq = (ctx.process.aqueous_ml || 0) * 1000;
    const tot = o + st + cs + aq;
    return tot > 0 ? 100 * o / tot : null;
  },
  smix(ctx) {
    const st = roleMass(ctx.norm, "stabiliser"), cs = roleMass(ctx.norm, "cosurfactant");
    return cs > 0 ? st / cs : null;
  },
  organic_to_aqueous(ctx) {
    const aq = ctx.process.aqueous_ml || 0;
    return aq > 0 ? (ctx.process.organic_ml || 0) / aq : null;
  },
  residual_organic(ctx) {
    if (ctx.process.solvent_removed) return 0;
    const o = ctx.process.organic_ml || 0, aq = ctx.process.aqueous_ml || 0;
    return (o + aq) > 0 ? 100 * o / (o + aq) : null;
  },
  temp_above_tc(ctx) {
    const b = roleFirst(ctx.norm, "bilayer_former");
    if (!b || ctx.process.process_temp_c == null) return null;
    const m = lookup(ctx.materials, b.name);
    if (!m || m.tc_c == null) return null;
    return ctx.process.process_temp_c - m.tc_c;
  },
  temp_above_lipid_mp(ctx) {
    const l = roleFirst(ctx.norm, "lipid_solid");
    if (!l || ctx.process.process_temp_c == null) return null;
    const m = lookup(ctx.materials, l.name);
    if (!m || m.mp_c == null) return null;
    return ctx.process.process_temp_c - m.mp_c;
  }
};

function evalFormula(id, ctx) {
  if (id.startsWith("passthrough:")) {
    const key = id.slice("passthrough:".length);
    const v = ctx.process[key];
    return v == null || v === "" ? null : Number(v);
  }
  const fn = FORMULAS[id];
  return fn ? fn(ctx) : null;
}

// Confidence tiers. A parameter backed by one paper must never produce the same
// verdict strength as one backed by eleven papers and a leave-one-paper-out test.
//   validated  : >=8 papers, LOPO tested. FAIL means FAIL.
//   provisional: 3-7 papers. A FAIL is downgraded to CAUTION.
//   indicative : 1-2 papers. Everything is downgraded to NOTE, and the UI names the paper.
//   none       : no envelope. Reported as NO DATA, never as a pass.
const TIER_CEILING = {
  validated: "FAIL",
  provisional: "CAUTION",
  indicative: "NOTE",
  none: "NO DATA"
};
const SEVERITY = ["PASS", "NOTE", "CAUTION", "FAIL"];

function capToTier(flag, tier) {
  if (flag === "PASS" || flag === "NO DATA" || flag === "NO ENVELOPE") return flag;
  const ceiling = TIER_CEILING[tier] || "NOTE";
  if (ceiling === "NO DATA") return "NO DATA";
  return SEVERITY.indexOf(flag) > SEVERITY.indexOf(ceiling) ? ceiling : flag;
}

function flagFor(value, env, tier) {
  if (value == null) return "NO DATA";
  if (tier === "none") return "NOT CHECKED";
  if (!env || env.p5 == null || env.p95 == null) return "NO ENVELOPE";

  // Hard bounds are physical, not statistical: a lipid below its melting point is
  // not molten no matter how few papers have been read. These bypass tier capping.
  if (env.hard_floor != null && value < env.hard_floor) return "FAIL";
  if (env.hard_ceiling != null && value > env.hard_ceiling) return "FAIL";

  let flag;
  if (value >= env.p5 && value <= env.p95) flag = "PASS";
  else if (env.lo != null && env.hi != null && value >= env.lo && value <= env.hi) flag = "CAUTION";
  else flag = "FAIL";
  return capToTier(flag, tier || "indicative");
}


/* ---------- composition rules ----------
   These catch failures no numeric envelope can express: a pair of materials
   reported never to work, or a solvent fraction that destroys the structure.
   A rule carries its own severity and paper count, same honesty contract as
   the numeric envelopes. */
function matchName(name, list) {
  if (!name) return false;
  const n = String(name).trim().toLowerCase();
  return list.some(x => String(x).trim().toLowerCase() === n);
}

function evalRules(rulesDoc, carrierClass, ctx, derivedByIndex) {
  const out = [];
  const classId = carrierClass.id;
  for (const rule of (rulesDoc && rulesDoc.rules) || []) {
    if (!(rule.classes || []).includes(classId)) continue;
    const w = rule.when || {};
    let fires = true;

    if (w.roles_include) {
      for (const [role, names] of Object.entries(w.roles_include)) {
        const present = ctx.norm.some(c => c.role === role && c.mg > 0 && matchName(c.name, names));
        if (!present) { fires = false; break; }
      }
    }
    if (fires && w.role_absent_or_zero) {
      const any = ctx.norm.some(c => c.role === w.role_absent_or_zero && c.mg > 0);
      if (any) fires = false;
    }
    if (fires && w.process_above) {
      for (const [k, lim] of Object.entries(w.process_above)) {
        const v = Number(ctx.process[k]);
        if (!Number.isFinite(v) || v <= lim) { fires = false; break; }
      }
    }
    if (fires && w.process_below) {
      for (const [k, lim] of Object.entries(w.process_below)) {
        const v = Number(ctx.process[k]);
        if (!Number.isFinite(v) || v >= lim) { fires = false; break; }
      }
    }
    if (fires && w.derived_below) {
      for (const [k, lim] of Object.entries(w.derived_below)) {
        const v = derivedByIndex[k];
        if (!Number.isFinite(v) || v >= lim) { fires = false; break; }
      }
    }

    if (fires) out.push({
      id: rule.id, flag: rule.severity, label: rule.message,
      why: rule.detail, sources: rule.sources || [],
      n_papers: rule.n_papers, kind: "rule"
    });
  }
  return out;
}

/* Main entry point.
   recipe = { components:[{role,name,amount,unit}], process:{...} } */
function check(recipe, carrierClass, materials, rulesDoc) {
  const notes = [], errors = [];
  const norm = (recipe.components || []).map(c => {
    if (!c.name || c.name === "none" || c.amount === "" || c.amount == null)
      return { ...c, mg: null };
    const r = toMg(materials, c.name, c.amount, c.unit);
    if (r.error) errors.push(`${c.label || c.role}: ${r.error}`);
    if (r.note) notes.push(r.note);
    const m = lookup(materials, c.name);
    if (m && m.warn && String(c.unit).toLowerCase() === "ml") notes.push(`${c.name}: ${m.warn}`);
    return { ...c, mg: r.mg };
  });

  const p = recipe.process || {};
  const finalVolume = p.solvent_removed
    ? (Number(p.aqueous_ml) || 0)
    : (Number(p.organic_ml) || 0) + (Number(p.aqueous_ml) || 0);
  const ctx = { norm, process: p, materials, finalVolume };

  const results = (carrierClass.derived || []).map(d => {
    const value = evalFormula(d.formula, ctx);
    const flag = flagFor(value, d.envelope, d.tier || "validated");
    return {
      id: d.id, label: d.label, unit: d.unit, dp: d.dp ?? 2,
      value, flag, envelope: d.envelope || {}, why: d.why,
      tier: d.tier || "validated", n_papers: d.n_papers,
      sources: d.sources || [], kind: "derived",
      inherited: !!(d.envelope && d.envelope.inherited)
    };
  });

  // Process parameters are checked directly against the entered value, no formula.
  const procResults = (carrierClass.process_checks || []).map(d => {
    const raw = p[d.id];
    const value = (raw === "" || raw == null) ? null : Number(raw);
    return {
      id: d.id, label: d.label, unit: d.unit, dp: d.dp ?? 0,
      value: Number.isFinite(value) ? value : null,
      flag: flagFor(Number.isFinite(value) ? value : null, d.envelope, d.tier || "validated"),
      envelope: d.envelope || {}, why: d.why,
      tier: d.tier || "validated", n_papers: d.n_papers,
      kind: "process"
    };
  });
  results.push(...procResults);

  // Composition rules evaluate after the derived values exist, since some
  // rules key off a derived quantity rather than a raw input.
  const derivedByIndex = {};
  results.forEach(r => { if (Number.isFinite(r.value)) derivedByIndex[r.id] = r.value; });
  const rules = evalRules(rulesDoc, carrierClass, ctx, derivedByIndex);

  const counts = results.reduce((a, r) => (a[r.flag] = (a[r.flag] || 0) + 1, a), {});
  rules.forEach(r => { counts[r.flag] = (counts[r.flag] || 0) + 1; });

  let verdict;
  if (errors.length) verdict = "INPUT ERROR";
  else if (counts.FAIL) verdict = "FAIL";
  else if (counts.CAUTION) verdict = "CAUTION";
  else if (counts.NOTE) verdict = "NOTE";
  else if (counts.PASS) verdict = "PASS";
  else verdict = "NO ENVELOPE";

  return { results, rules, counts, verdict, notes, errors, finalVolume, normalised: norm };
}

if (typeof module !== "undefined") module.exports = { check, toMg, lookup, FORMULAS, flagFor };
