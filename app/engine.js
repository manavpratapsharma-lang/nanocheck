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
    // A missing density must never stop the check. If the material is a solid,
    // the right answer is to weigh it, not to invent a density; if it is a
    // liquid we simply do not know yet. Either way, say so and carry on with
    // every other parameter.
    if (!m || m.density == null) {
      const state = m && m.state;
      const msg = (state === "solid" || state === "semisolid")
        ? `${name} is a ${state} at room temperature, so a volume cannot be converted. Weigh it and enter the amount in mg.`
        : `No density on file for ${name}, so mL cannot be converted to mass. Enter the amount in mg, or add the material with its density.`;
      return { mg: null, blocked: msg };
    }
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
  // A self-emulsifying preconcentrate has no water in it, so its fractions are
  // taken over the preconcentrate itself. Using the hydrated formulas here
  // would divide by an aqueous volume that does not exist.
  preconcentrate_total(ctx) {
    return roleMass(ctx.norm, "oil") + roleMass(ctx.norm, "surfactant")
         + roleMass(ctx.norm, "stabiliser") + roleMass(ctx.norm, "cosurfactant")
         + roleMass(ctx.norm, "drug");
  },
  smix_pct_anhydrous(ctx) {
    const tot = FORMULAS.preconcentrate_total(ctx);
    const sm = roleMass(ctx.norm, "surfactant") + roleMass(ctx.norm, "stabiliser")
             + roleMass(ctx.norm, "cosurfactant");
    return tot > 0 ? 100 * sm / tot : null;
  },
  oil_pct_anhydrous(ctx) {
    const tot = FORMULAS.preconcentrate_total(ctx);
    return tot > 0 ? 100 * roleMass(ctx.norm, "oil") / tot : null;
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
    let tcInfo = null;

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
    if (fires && w.process_equals) {
      for (const [k, want] of Object.entries(w.process_equals)) {
        if (ctx.process[k] !== want) { fires = false; break; }
      }
    }
    // Hydrating below the bilayer's gel-to-liquid transition temperature is a
    // classic reason vesicles never close. The limit is not a fixed number: it
    // is the highest Tc among the components that form the bilayer, so it is
    // read from the materials table rather than written into the rule.
    if (fires && w.process_below_material_tc) {
      const roles = w.process_below_material_tc.roles || [];
      const key = w.process_below_material_tc.process || "process_temp_c";
      const temp = Number(ctx.process[key]);
      let highest = null, who = null;
      for (const c of ctx.norm) {
        if (!roles.includes(c.role) || !(c.mg > 0)) continue;
        const m = lookup(ctx.materials, c.name);
        if (m && Number.isFinite(m.tc_c) && (highest === null || m.tc_c > highest)) {
          highest = m.tc_c; who = c.name;
        }
      }
      if (highest === null || !Number.isFinite(temp) || temp >= highest) fires = false;
      else { tcInfo = { limit: highest, material: who, temp }; }
    }
    if (fires && w.derived_below) {
      for (const [k, lim] of Object.entries(w.derived_below)) {
        const v = derivedByIndex[k];
        if (!Number.isFinite(v) || v >= lim) { fires = false; break; }
      }
    }

    if (fires) out.push({
      id: rule.id, flag: rule.severity,
      // Fill the real numbers into the message, so the reader sees the actual
      // temperature and material rather than a general warning.
      label: tcInfo
        ? rule.message.replace("{tc}", tcInfo.limit).replace("{material}", tcInfo.material).replace("{temp}", tcInfo.temp)
        : rule.message,
      why: rule.detail, sources: rule.sources || [],
      n_papers: rule.n_papers, kind: "rule"
    });
  }
  return out;
}


/* Resolve a typed drug name against the bundled database. People write
   "valproic acid" for what the database calls "Valproate Sodium", or add a
   salt the database already reduced away, so an exact match alone would miss
   far too often. Never guesses across different molecules: a prefix match has
   to be unambiguous. */
const SALT_WORDS = /\b(hydrochloride|hcl|sodium|potassium|calcium|magnesium|sulfate|sulphate|phosphate|maleate|tartrate|citrate|acetate|besylate|mesylate|succinate|fumarate|nitrate|bromide|chloride|oxalate|lactate|dihydrate|monohydrate|hydrate|anhydrous|salt|base|free)\b/g;

function normDrug(s) {
  return String(s || "").toLowerCase()
    .replace(/[^a-z0-9 ]+/g, " ")
    .replace(SALT_WORDS, " ")
    .replace(/\s+/g, " ").trim();
}

function resolveDrug(name, drugs) {
  if (!name || !drugs || !drugs.drugs) return null;
  const D = drugs.drugs;
  const SYN = drugs.synonyms || {};
  const raw = String(name).trim();
  if (D[raw]) return { name: raw, ...D[raw] };

  // names used outside the United States: paracetamol, salbutamol, rifampicin
  const sk = Object.keys(SYN).find(k => k.toLowerCase() === raw.toLowerCase());
  if (sk && D[SYN[sk]]) return { name: SYN[sk], alias: sk, ...D[SYN[sk]] };

  const keys = Object.keys(D);
  const lower = raw.toLowerCase();
  let k = keys.find(x => x.toLowerCase() === lower);
  if (k) return { name: k, ...D[k] };

  const want = normDrug(raw);
  if (!want) return null;
  k = keys.find(x => normDrug(x) === want);
  if (k) return { name: k, ...D[k] };

  // unambiguous prefix only: "valproic" must point at exactly one molecule
  const pre = keys.filter(x => normDrug(x).startsWith(want) || want.startsWith(normDrug(x)));
  if (pre.length === 1) return { name: pre[0], ...D[pre[0]] };
  if (pre.length > 1) {
    const ids = new Set(pre.map(x => D[x].chembl || x));
    if (ids.size === 1) return { name: pre[0], ...D[pre[0]] };
  }
  return null;
}

/* Main entry point.
   recipe = { components:[{role,name,amount,unit}], process:{...} } */
function check(recipe, carrierClass, materials, rulesDoc, drugs) {
  const notes = [], errors = [], blocked = [];
  const norm = (recipe.components || []).map(c => {
    if (!c.name || c.name === "none" || c.amount === "" || c.amount == null)
      return { ...c, mg: null };
    const r = toMg(materials, c.name, c.amount, c.unit);
    if (r.error) errors.push(`${c.label || c.role}: ${r.error}`);
    if (r.blocked) blocked.push(`${c.label || c.role}: ${r.blocked}`);
    if (r.note) notes.push(r.note);
    const m = lookup(materials, c.name);
    if (m && m.warn && String(c.unit).toLowerCase() === "ml") notes.push(`${c.name}: ${m.warn}`);
    return { ...c, mg: r.mg };
  });

  const p = recipe.process || {};
  const finalVolume = p.solvent_removed
    ? (Number(p.aqueous_ml) || 0)
    : (Number(p.organic_ml) || 0) + (Number(p.aqueous_ml) || 0);
  // Resolve the drug's chemistry. A value the user typed always wins over the
  // bundled database, because they may have measured it or be using a salt.
  const drugComp = norm.find(c => c.role === "drug" && c.name);
  const drugInfo = drugComp ? resolveDrug(drugComp.name, drugs) : null;
  if (drugInfo && normDrug(drugInfo.name) !== normDrug(drugComp.name)) {
    drugInfo.matchedFrom = drugComp.name;
  }
  if (drugInfo) {
    if (p.drug_logp == null || p.drug_logp === "") p.drug_logp = drugInfo.alogp;
    if (p.drug_mw == null || p.drug_mw === "") p.drug_mw = drugInfo.mw;
  }

  const ctx = { norm, process: p, materials, finalVolume };

  const method = (carrierClass.methods || []).find(m => m.id === p.method) || null;
  const skip = new Set((method && method.skip_checks) || []);

  // A check with no tier of its own inherits its class rather than claiming the
  // strongest tier by silence. This used to default to "validated", so a band in a
  // provisional class could return FAIL purely because nobody had written a tier.
  const tierOf = d => d.tier || carrierClass.status || "indicative";

  const results = (carrierClass.derived || []).filter(d => !skip.has(d.id)).map(d => {
    const value = evalFormula(d.formula, ctx);
    const flag = flagFor(value, d.envelope, tierOf(d));
    return {
      id: d.id, label: d.label, unit: d.unit, dp: d.dp ?? 2,
      value, flag, envelope: d.envelope || {}, why: d.why,
      tier: tierOf(d), n_papers: d.n_papers,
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
      flag: flagFor(Number.isFinite(value) ? value : null, d.envelope, tierOf(d)),
      envelope: d.envelope || {}, why: d.why,
      tier: tierOf(d), n_papers: d.n_papers,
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

  return { results, rules, counts, verdict, notes, errors, blocked, method, drugInfo, finalVolume, normalised: norm };
}


/* ---------- what to change ----------
   Not a heuristic. This searches the real engine: it varies one quantity at a
   time over a realistic range, re-runs the whole check, and keeps whatever
   actually moves parameters inside their published ranges. Then it does it
   again on top of the winner, up to three changes, which is how a recipe with
   several linked failures (every one of which depends on the same component)
   gets fixed in one answer. */

const FIX_SCORE = { PASS: 3, NOTE: 2, CAUTION: 1, FAIL: 0 };

function scoreOf(r) {
  let s = 0;
  r.results.forEach(x => { if (x.flag in FIX_SCORE) s += FIX_SCORE[x.flag]; });
  r.rules.forEach(x => { s -= (x.flag === "FAIL" ? 3 : x.flag === "CAUTION" ? 2 : 1); });
  if (r.errors.length || r.blocked.length) s -= 5;
  return s;
}
function nFail(r) { return r.results.filter(x => x.flag === "FAIL").length; }

function massGrid(current) {
  // 0.1 mg to 20 g, log spaced, plus some round numbers a person would weigh
  const g = [];
  for (let e = -1; e <= 4.3; e += 0.08) g.push(Math.pow(10, e));
  [1,2,5,10,15,20,25,30,40,50,75,100,125,150,200,250,300,400,500,750,1000].forEach(v => g.push(v));
  if (current > 0) g.push(current);
  return [...new Set(g.map(v => v >= 100 ? Math.round(v / 5) * 5 : Math.round(v * 10) / 10))].sort((a, b) => a - b);
}

function cloneRecipe(r) {
  return { components: r.components.map(c => ({ ...c })), process: { ...r.process } };
}

function trialsFor(recipe, carrierClass) {
  const t = [];
  // booleans first: "evaporate the solvent to completion" beats "use a tenth
  // of the solvent" when both score the same
  (carrierClass.process || []).forEach(p => {
    if (p.type !== "bool") return;
    const cur = recipe.process[p.id];
    t.push({ kind: "process", id: p.id, label: p.label, to: !cur, unit: "",
             apply: r => { r.process[p.id] = !cur; } });
  });
  recipe.components.forEach((c, i) => {
    if (!c.name || c.name === "none") return;
    const cur = Number(c.amount) || 0;
    massGrid(cur).forEach(mg => {
      if (mg === cur && String(c.unit).toLowerCase() === "mg") return;
      t.push({
        kind: "component", i, label: c.label || c.role, name: c.name,
        to: mg, unit: "mg",
        apply: r => { r.components[i].amount = mg; r.components[i].unit = "mg"; }
      });
    });
  });
  (carrierClass.process || []).forEach(p => {
    const cur = recipe.process[p.id];
    if (p.type === "bool") {
      return;
    } else {
      const vals = /_ml$/.test(p.id) ? [1,2,3,5,7.5,10,15,20,25,30,40,50,75,100]
                 : /temp/.test(p.id) ? [25,30,40,45,50,55,60,65,70,75,80,85,90]
                 : /rpm/.test(p.id) ? [5000,8000,10000,12000,15000,20000,24000]
                 : [0,1,2,3,5,7.5,10,15,20,25,30,40,50,60];
      vals.forEach(v => {
        if (v === Number(cur)) return;
        t.push({ kind: "process", id: p.id, label: p.label, to: v, unit: p.unit || "",
                 apply: r => { r.process[p.id] = v; } });
      });
    }
  });
  return t;
}

function suggest(recipe, carrierClass, materials, rulesDoc, drugs, maxChanges = 3) {
  const base = check(recipe, carrierClass, materials, rulesDoc, drugs);
  if (!nFail(base) && !base.blocked.length && !base.errors.length) {
    return { needed: false, base, steps: [], final: base };
  }
  let working = cloneRecipe(recipe);
  let current = base;
  const steps = [];

  for (let round = 0; round < maxChanges; round++) {
    if (!nFail(current) && !current.blocked.length) break;
    let best = null;
    for (const tr of trialsFor(working, carrierClass)) {
      const cand = cloneRecipe(working);
      tr.apply(cand);
      let r;
      try { r = check(cand, carrierClass, materials, rulesDoc, drugs); } catch (e) { continue; }
      const sc = scoreOf(r);
      if (!best || sc > best.sc || (sc === best.sc && nFail(r) < nFail(best.r))) {
        best = { sc, r, tr, cand };
      }
    }
    if (!best || best.sc <= scoreOf(current)) break;

    const before = working.components[best.tr.i];
    steps.push({
      kind: best.tr.kind,
      label: best.tr.label,
      name: best.tr.name,
      from: best.tr.kind === "component"
        ? `${before.amount || 0} ${before.unit || "mg"}`
        : (working.process[best.tr.id] == null ? "not set"
           : typeof working.process[best.tr.id] === "boolean"
             ? (working.process[best.tr.id] ? "yes" : "no")
             : `${working.process[best.tr.id]} ${best.tr.unit}`.trim()),
      to: best.tr.kind === "process" && typeof best.tr.to === "boolean"
        ? (best.tr.to ? "yes" : "no")
        : `${best.tr.to} ${best.tr.unit}`.trim(),
      fixed: current.results.filter(x => x.flag === "FAIL")
        .filter(x => { const m = best.r.results.find(y => y.id === x.id); return m && m.flag !== "FAIL"; })
        .map(x => x.label),
      verdictAfter: best.r.verdict
    });
    working = best.cand;
    current = best.r;
  }

  return { needed: true, base, steps, final: current, fixedAll: nFail(current) === 0 };
}

if (typeof module !== "undefined") module.exports = { check, suggest, resolveDrug, toMg, lookup, FORMULAS, flagFor };
