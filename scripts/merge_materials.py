#!/usr/bin/env python3
"""Merge the parsed excipient table into NanoCheck's materials.

Rules:
1. A value NanoCheck already has is never overwritten. The shipped values are
   what the validated envelopes were computed from, so silently changing one
   would move an envelope without anyone deciding to. Where the new table
   disagrees, both are kept and the disagreement is reported.
2. Every material gets a source field, so where a number came from can be
   checked. Shipped materials with no source yet get an empty one rather than
   a made-up citation.
3. A blank stays blank. NanoCheck says "no data", which is the honest answer.
"""
import json, re, sys

MAT = "/home/claude/nanocheck/data/materials.json"
new = json.load(open("/home/claude/ingest/excipients_parsed.json"))["materials"]
db = json.load(open(MAT))
cur = db["materials"]

def norm(n): return re.sub(r"[^a-z0-9]", "", n.lower())
index = {}
for k, v in cur.items():
    index[norm(k)] = k
    for a in v.get("aliases", []): index.setdefault(norm(a), k)

added, enriched, clashes = [], [], []

for name, m in new.items():
    key = index.get(norm(name))
    src = "; ".join(x for x in [m["verification"], "CSV 05_Excipient_Constants " + m["id"]] if x)

    if key is None:
        rec = {"hlb": m["hlb"], "density": m["density"],
               "state": m["state"] or "solid",
               "aliases": sorted(set(a for a in m["aliases"] if norm(a) not in index)),
               "source": src}
        if m["hlb_lo"] is not None: rec["hlb_range"] = [m["hlb_lo"], m["hlb_hi"]]
        if m["density_lo"] is not None: rec["density_range"] = [m["density_lo"], m["density_hi"]]
        for field, val in (("cas", m["cas"]), ("role", m["role"]), ("thermal", m["thermal"]),
                           ("cmc", m["cmc"]), ("note", m["notes"])):
            if val and not re.match(r"verify|varies|n/?a\b", val, re.I): rec[field] = val
        cur[name] = rec
        index[norm(name)] = name
        added.append(name)
        continue

    v = cur[key]
    touched = []
    for field in ("hlb", "density"):
        nv = m[field]
        if nv is None: continue
        if v.get(field) is None:
            v[field] = nv; touched.append(field)
        elif abs(nv - v[field]) > max(0.05, abs(v[field]) * 0.02):
            v[field + "_alt"] = nv
            clashes.append((key, field, v[field], nv, m[field + "_raw"]))
            touched.append(field + " (kept ours, recorded theirs)")
    for field, val in (("cas", m["cas"]), ("role", m["role"]), ("cmc", m["cmc"])):
        if val and not re.match(r"verify|varies|n/?a\b", val, re.I) and field not in v:
            v[field] = val; touched.append(field)
    extra = [a for a in m["aliases"] if norm(a) not in index]
    if extra:
        v["aliases"] = sorted(set(v.get("aliases", []) + extra))
        for a in extra: index[norm(a)] = key
        touched.append(f"{len(extra)} alias")
    v["source"] = "; ".join(x for x in [v.get("source", ""), src] if x)
    if touched: enriched.append((key, ", ".join(touched)))

for v in cur.values(): v.setdefault("source", "")

db["materials"] = cur
db["_source_note"] = ("Values carry a source field. Entries merged on 2026-12-09 from the "
                      "project's own excipient constants table come with its row id; where that "
                      "table disagreed with a value already shipped, the shipped value was kept "
                      "and the other recorded as hlb_alt or density_alt, because the validated "
                      "envelopes were computed from the shipped values.")
json.dump(db, open(MAT, "w"), separators=(",", ":"))

print(f"materials now {len(cur)} (added {len(added)}, enriched {len(enriched)})")
print(f"with an HLB     {sum(1 for v in cur.values() if v.get('hlb') is not None)}")
print(f"with a density  {sum(1 for v in cur.values() if v.get('density') is not None)}")
print(f"with a source   {sum(1 for v in cur.values() if v.get('source'))}")
print(f"with a CAS      {sum(1 for v in cur.values() if v.get('cas'))}")
if clashes:
    print("\ndisagreements, shipped value kept:")
    for k, f, o, n, raw in clashes: print(f"  {k:<24}{f:<9}ours {o}   theirs {n}   raw {raw[:30]}")
print("\nadded:", ", ".join(added))
