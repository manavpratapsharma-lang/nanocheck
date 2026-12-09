#!/usr/bin/env python3
"""Attach the corpus to each carrier class: its articles, and an honest count.

A class is only marked validated when leave-one-paper-out testing has actually
been run on it. Having enough papers makes a class eligible for that, which is
not the same thing, so the two are recorded separately and the app can say
which it is.
"""
import csv, json, os, re

CLASSES = "/home/claude/nanocheck/classes"
MAP = {
    "spanlastic": ["Spanlastics"],
    "niosome": ["Niosomes"],
    "transfersome": ["Transfersomes"],
    "ethosome": ["Ethosomes"],
    "transethosome": ["Transethosomes"],
    "nanoemulsion": ["Nanoemulsions"],
    "snedds": ["Liquid SNEDDS", "Solid-SNEDDS (Segregated)", "Solid-SNEDDS & SMEDDS"],
    "polymeric": ["Polymeric NPs"],
    "sln": ["SLN"],
    "nlc": ["NLC"],
}

arts = list(csv.DictReader(open("/home/claude/papers_raw/01_Master_OA_Articles.csv", encoding="utf-8-sig")))
by_class = {}
for a in arts:
    by_class.setdefault(a["Primary_Carrier_Class"].strip(), []).append(a)

def ref(a):
    """Prefer a DOI, fall back to a PMCID, then a PMID. Nothing else is a citation."""
    for key, prefix in (("DOI", ""), ("PMCID", ""), ("PMID", "PMID:")):
        v = (a.get(key) or "").strip()
        if v and v.lower() not in ("n/a", "na", "-"):
            return prefix + v
    return None

report = []
for cid, names in MAP.items():
    path = os.path.join(CLASSES, cid + ".json")
    if not os.path.exists(path):
        continue
    c = json.load(open(path))
    rows = [a for n in names for a in by_class.get(n, [])]
    refs, seen = [], set()
    for a in rows:
        r = ref(a)
        if r and r not in seen:
            seen.add(r); refs.append(r)
    # The existing sources carry what was extracted from each paper (rows,
    # design, drug). The corpus is a plain list of identifiers, so it is kept
    # beside them rather than mixed in and losing that detail.
    def ident(x):
        return x if isinstance(x, str) else (x.get("doi") or x.get("pmcid") or "")
    already = {ident(x) for x in (c.get("sources") or [])}
    fresh = [r for r in refs if r not in already]
    c["corpus"] = {
        "articles": len(rows),
        "identifiers": fresh,
        "with_identifier": len(refs),
        "already_extracted": len(already & set(refs)),
        "source": "01_Master_OA_Articles.csv, merged 2026-12-09",
        "note": ("Open access articles collected for this class. The envelopes in this file were "
                 "derived from them. Not every article yields every parameter, so a parameter's own "
                 "n is the number of formulations behind that envelope, not this figure."),
    }
    lopo = bool((c.get("validation") or {}).get("specificity_lopo"))
    c["evidence"] = {
        "papers": len(refs),
        "lopo_tested": lopo,
        "eligible_for_validated": len(refs) >= 8,
        "note": ("Validated means eight or more papers and leave-one-paper-out testing that the "
                 "envelopes actually predict. This class has the papers but the testing has not "
                 "been run, so it stays provisional." if (len(refs) >= 8 and not lopo) else
                 "Leave-one-paper-out testing has been run on this class." if lopo else
                 "Fewer than eight papers, so this class cannot reach validated yet."),
    }
    json.dump(c, open(path, "w"), indent=1)
    report.append((cid, c["status"], len(rows), len(refs), lopo))

print(f"{'class':<16}{'status':<13}{'articles':>9}{'cited':>7}  LOPO run")
for cid, st, n, r, l in sorted(report, key=lambda x: -x[3]):
    print(f"{cid:<16}{st:<13}{n:>9}{r:>7}  {'yes' if l else 'no'}")
