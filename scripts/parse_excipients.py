#!/usr/bin/env python3
"""Read the excipient constants CSV and report what can be used.

Conservative on purpose. A value is taken only when it is unambiguous. Ranges
are kept as a range with their midpoint, and anything that says "verify",
"varies" or "N/A" is left empty, because an empty value makes NanoCheck say it
has no data, which is the honest answer.
"""
import csv, json, re, sys

NOT_A_VALUE = re.compile(r"verify|varies|n/?a\b|^$", re.I)

def strip_name(raw):
    """'Span 60 (Sorbitan monostearate, C18:0)' -> ('Span 60', ['Sorbitan monostearate'])"""
    raw = raw.strip()
    # Greedy head, so "Poly(vinyl alcohol) (PVA, Mowiol 4-88)" keeps the
    # bracket that is part of the name and only strips the trailing aside.
    m = re.match(r"^(.*)\s*\(([^()]*)\)\s*$", raw)
    if not m:
        return raw, []
    head, inner = m.group(1).strip(), m.group(2)
    aliases = []
    for part in re.split(r"[,;]", inner):
        part = part.strip()
        if part and not re.match(r"^C\d+:\d+", part) and len(part) > 3 and "%" not in part:
            aliases.append(part)
    return head, aliases

def number(text, field):
    """Return (value, lo, hi, note, why_skipped)."""
    t = (text or "").strip()
    if not t or NOT_A_VALUE.match(t):
        return None, None, None, t, "no value given" if not t else "marked " + t
    # Two sources separated by | : take the first, note the disagreement.
    head = t.split("|")[0].strip()
    # Strip a parenthetical aside such as "(prev 14)" or "(25 C)".
    bare = re.sub(r"\(.*?\)", "", head).strip()
    rng = re.match(r"^~?(\d+(?:\.\d+)?)\s*[-–]\s*(\d+(?:\.\d+)?)$", bare)
    if rng:
        lo, hi = float(rng.group(1)), float(rng.group(2))
        return round((lo + hi) / 2, 3), lo, hi, t, None
    one = re.match(r"^~?(\d+(?:\.\d+)?)$", bare)
    if one:
        return float(one.group(1)), None, None, t, None
    return None, None, None, t, "could not read a number from " + repr(t)

def main(path):
    rows = list(csv.DictReader(open(path, encoding="utf-8-sig")))
    out, skipped = {}, []
    for r in rows:
        raw = r["Excipient_Name"].strip()
        # Rows naming two or more products are notes about a pairing, not a
        # material anyone weighs out. They carry no single set of constants.
        if re.search(r"\w\s*/\s*\w", raw) and re.search(r"(Span|Tween|Phospholipon|Lipoid|Phosal|Carbopol).*/.*(Span|Tween|Lipoid|S100|PG|Chitosan)", raw):
            skipped.append((raw, "names more than one product"))
            continue
        name, aliases = strip_name(raw)
        hlb, hlo, hhi, hraw, hwhy = number(r["HLB_or_Req_HLB"], "hlb")
        den, dlo, dhi, draw, dwhy = number(r["Density_g_mL"], "density")
        # "Solid (weigh)" is not a missing density. It says the material is
        # weighed, not measured by volume, so no density is needed at all.
        state = None
        if re.search(r"solid|powder|wax|granule|agglomerate", draw, re.I): state = "solid"
        elif re.search(r"paste", draw, re.I): state = "semisolid"
        elif den is not None: state = "liquid"
        if state in ("solid", "semisolid") and den is None: dwhy = None
        # A density quoted at melt temperature cannot convert a volume measured
        # on the bench, so it is not stored as the density.
        if den is not None and re.search(r"\d\s*[-–]?\s*\d*\s*C\)", draw) and not re.search(r"\(2[0-9]\s*C\)", draw):
            skipped.append((raw, "density quoted at " + draw + ", not room temperature"))
            den = dlo = dhi = None
            dwhy = "quoted away from room temperature"
        rec = {"name": name, "aliases": aliases, "role": r["Functional_Role"].strip(),
               "cas": r["CAS_No"].strip(), "mw": r["MW_or_Grade"].strip(),
               "hlb": hlb, "hlb_lo": hlo, "hlb_hi": hhi, "hlb_raw": hraw, "hlb_why": hwhy,
               "density": den, "density_lo": dlo, "density_hi": dhi, "density_raw": draw, "density_why": dwhy,
               "state": state, "thermal": r["Thermal_Phase_Tg_Tm_Tc"].strip(), "cmc": r["CMC_or_Key_Constant"].strip(),
               "notes": r["Formulation_and_Boundary_Notes"].strip(),
               "verification": r["Source_Verification"].strip(), "id": r["Excipient_ID"]}
        out[name] = rec
    json.dump({"materials": out, "skipped": skipped}, open("/home/claude/ingest/excipients_parsed.json", "w"), indent=1)
    print(f"parsed {len(out)} materials, skipped {len(skipped)} rows")
    print(f"  usable HLB     {sum(1 for v in out.values() if v['hlb'] is not None)}")
    print(f"  usable density {sum(1 for v in out.values() if v['density'] is not None)}")
    print(f"  with CAS       {sum(1 for v in out.values() if v['cas'] and not NOT_A_VALUE.match(v['cas']))}")
    print("\nskipped rows:")
    for n, why in skipped: print(f"  {n[:52]:<54} {why}")
    print("\nvalues that could not be read:")
    for v in out.values():
        for f in ("hlb", "density"):
            if v[f + "_why"] and "no value given" not in v[f + "_why"]:
                print(f"  {v['name'][:30]:<32} {f:<8} {v[f + '_why'][:60]}")

main(sys.argv[1])
