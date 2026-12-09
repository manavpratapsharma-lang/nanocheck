#!/usr/bin/env python3
"""Update carrier class envelopes from the project's design space table.

Written out parameter by parameter rather than parsed from the free text,
because a mis-read range would silently move a validated boundary and nothing
would catch it. Each entry below names the envelope row it came from so the
change can be checked against the CSV.
"""
import json, os

ROOT = "/home/claude/nanocheck/classes"

# class -> derived id -> (new envelope fields, ENV row, what changed and why)
UPDATES = {
 "spanlastic": {
  "ea_pct_ww":   ({"p5":10.0,"p95":50.0,"lo":9.1,"hi":62.5,"hard_ceiling":63.1}, "ENV-001",
                  "Observed range widened to the reported 9.1 to 62.5 percent. The 63.1 percent micellisation ceiling is unchanged."),
  "blend_hlb":   ({"p5":5.72,"p95":10.32,"lo":4.62,"hi":11.62,"hard_ceiling":14.0}, "ENV-002",
                  "Band narrowed slightly and a hard ceiling added at 14.0, above which surfactants cannot close a bilayer."),
  "bilayer_mgml":({"p5":6.0,"p95":40.0,"lo":4.0,"hi":40.0,"hard_floor":1.0}, "ENV-003",
                  "Lower tail extended to 4 to 6 mg/mL and the upper to 40 mg/mL. Below 1 mg/mL there is not enough material to assemble a bilayer."),
  "drug_ratio":  ({"p5":0.025,"p95":0.50,"lo":0.025,"hi":1.00}, "ENV-004",
                  "Range is for lipophilic drugs, which saturate above about 0.5. Hydrophilic drugs sitting in the aqueous core have been carried to 5.0; one aqueous-core formulation failed at 10.0."),
  "organic_pct": ({"p5":0.0,"p95":12.0,"lo":0.0,"hi":15.0,"hard_ceiling":50.0}, "ENV-006",
                  "Ceiling added at 50 percent v/v, where residual ethanol solubilises the bilayer."),
  "sonication_min_v":({"p5":2.0,"p95":10.0,"lo":0.0,"hi":12.0}, "ENV-007",
                  "Floor raised to 2 minutes. Above 5 minutes on a high-amplitude probe, cavitation has been reported to force drug into the micellar phase."),
 },
 "niosome": {
  "chol_pct_ww": ({"p5":15.8,"p95":50.0,"lo":0.0,"hi":57.1,"hard_ceiling":60.0}, "ENV-009",
                  "Below about 15 percent a single-Span bilayer leaks. Above 60 percent cholesterol crowds the drug out of the membrane."),
  "bilayer_mgml":({"p5":5.0,"p95":35.0,"lo":1.33,"hi":45.0}, "ENV-012",
                  "Measured for niosomes rather than inherited from spanlastics."),
 },
 "transfersome": {
  "ea_pct_ww":   ({"p5":5.0,"p95":40.0,"lo":5.0,"hi":50.0}, "ENV-016",
                  "Share of phospholipid plus edge activator. Above 20 percent the reports turn cautionary."),
 },
}

# Envelopes measured for a class that had been borrowing another's.
NEW_PARAMS = {
 "niosome": [{
   "id":"blend_hlb","formula":"blend_hlb","label":"Blend HLB","unit":"","dp":2,
   "envelope":{"p5":4.3,"p95":8.6,"lo":4.3,"hi":9.82,"hard_ceiling":14.0,"source":"ENV-010"},
   "why":("Mass-weighted HLB of the surfactants. Niosomes sit lower than spanlastics, with pure Span 60 at 4.7 "
          "the commonest choice. Above about 9.8 the mixture turns micellar; cholesterol at 30 mol percent or "
          "more has carried it to 12.4. Pure Tween or Brij at 14 and above phase separates.")
 }],
}

changed, added = [], []
for cid, params in UPDATES.items():
    p = os.path.join(ROOT, cid + ".json")
    c = json.load(open(p))
    for d in c.get("derived", []):
        if d["id"] not in params: continue
        env, row, why = params[d["id"]]
        before = dict(d.get("envelope") or {})
        keep_n = before.get("n")
        d["envelope"] = {**env, "n": keep_n, "source": row}
        d["envelope"].pop("inherited", None)
        d["why"] = (d.get("why", "").rstrip() + " " + why).strip()
        changed.append((cid, d["id"], before, d["envelope"]))
    for extra in NEW_PARAMS.get(cid, []):
        if any(d["id"] == extra["id"] for d in c["derived"]): continue
        c["derived"].append(extra)
        added.append((cid, extra["id"]))
    json.dump(c, open(p, "w"), indent=1)

print(f"updated {len(changed)} envelopes, added {len(added)} new parameters\n")
for cid, did, b, a in changed:
    print(f"{cid}.{did}")
    print(f"   was {json.dumps({k:v for k,v in b.items() if k!='n'})}")
    print(f"   now {json.dumps({k:v for k,v in a.items() if k not in ('n',)})}")
for cid, did in added: print(f"added {cid}.{did}")
