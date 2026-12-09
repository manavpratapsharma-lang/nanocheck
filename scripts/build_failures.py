#!/usr/bin/env python3
"""Turn the failure boundary table into reference knowledge NanoCheck can show.

Every row is kept. Rows whose carrier class NanoCheck does not have yet are
kept too, tagged with the class name as written, so nothing is lost when those
classes are added later.
"""
import csv, json, re, sys

# How the table's class names map onto NanoCheck's class ids. A name that maps
# to nothing stays as a plain label and is shown under "other classes".
CLASS_MAP = {
    "spanlastics": ["spanlastic"],
    "niosomes": ["niosome"],
    "niosomes / liposomes": ["niosome"],
    "native transfersomes": ["transfersome"],
    "transethosomes": ["transethosome"],
    "segregated transethosomes": ["transethosome"],
    "native classical ethosomes": ["ethosome"],
    "ethosomes": ["ethosome"],
    "classical and binary ethosomes": ["ethosome"],
    "binary and classical ethosomes": ["ethosome"],
    "segregated binary ethosomes": ["ethosome"],
    "nanoemulsions": ["nanoemulsion"],
    "liquid snedds": ["snedds"],
    "snedds / s-snedds": ["snedds"],
    "solid-snedds (adjacent)": ["snedds"],
    "polymeric nps": ["polymeric"],
    "slns": ["sln"],
}

def main(path, out):
    rows = list(csv.DictReader(open(path, encoding="utf-8-sig")))
    items, unmapped = [], {}
    for r in rows:
        raw = r["Carrier_Class"].strip()
        ids = CLASS_MAP.get(raw.lower(), [])
        if not ids:
            unmapped[raw] = unmapped.get(raw, 0) + 1
        src = r["Source_PMCID_or_Ref"].strip()
        items.append({
            "id": r["Failure_Rule_ID"],
            "classes": ids,
            "class_label": raw,
            "mode": r["Failure_or_Cliff_Mode"].strip(),
            "system": r["Drug_or_System"].strip(),
            "regime": r["Failed_Composition_or_Regime"].strip(),
            "observed": r["Observed_Failure_Metrics"].strip(),
            "cause": r["Mechanistic_Root_Cause_or_Rule"].strip(),
            "sources": [s.strip() for s in re.split(r"[;/]| and ", src) if s.strip() and s.strip().lower() != "repo baseline"],
        })
    doc = {
        "_note": ("Reported failures and boundary cliffs, one row per observation, taken from the "
                  "project's failure boundary table on 2026-12-09. These are what went wrong in "
                  "published work, with the source for each. NanoCheck shows them beside the class "
                  "they belong to. Some are also enforced as rules in rules.json; most are here as "
                  "reference, because the condition is described in words rather than numbers."),
        "_source": "03_Failure_Boundary_Regimes.csv",
        "failures": items,
    }
    json.dump(doc, open(out, "w"), separators=(",", ":"))
    mapped = sum(1 for i in items if i["classes"])
    print(f"{len(items)} failures stored, {mapped} mapped to a NanoCheck class")
    print(f"with a source reference: {sum(1 for i in items if i['sources'])}")
    print("\nclasses NanoCheck does not have, kept by label:")
    for k, v in sorted(unmapped.items(), key=lambda x: -x[1]): print(f"  {v:>3}  {k}")

main(sys.argv[1], sys.argv[2])
