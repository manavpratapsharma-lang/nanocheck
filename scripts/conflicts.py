#!/usr/bin/env python3
"""Compare the new excipient table against what NanoCheck already ships."""
import json, re, sys

new = json.load(open("/home/claude/ingest/excipients_parsed.json"))["materials"]
cur = json.load(open("/home/claude/nanocheck/data/materials.json"))["materials"]

def norm(n): return re.sub(r"[^a-z0-9]", "", n.lower())
cur_by = {}
for k, v in cur.items():
    cur_by[norm(k)] = (k, v)
    for a in v.get("aliases", []): cur_by.setdefault(norm(a), (k, v))

matched, fresh, clash = [], [], []
for name, m in new.items():
    hit = cur_by.get(norm(name))
    if not hit:
        fresh.append(name); continue
    k, v = hit
    matched.append((name, k))
    for field, newv in (("hlb", m["hlb"]), ("density", m["density"])):
        oldv = v.get(field)
        if newv is None or oldv is None: continue
        if abs(newv - oldv) > max(0.05, abs(oldv) * 0.02):
            clash.append((k, field, oldv, newv, m["hlb_raw"] if field == "hlb" else m["density_raw"]))

print(f"already in NanoCheck: {len(matched)}")
print(f"new to NanoCheck:     {len(fresh)}")
print(f"value disagreements:  {len(clash)}\n")
if clash:
    print(f"{'material':<28}{'field':<9}{'ours':>9}{'theirs':>9}   raw")
    for k, f, o, n, raw in clash: print(f"{k[:27]:<28}{f:<9}{o:>9}{n:>9}   {raw[:34]}")
print("\nnew materials:")
for n in fresh: print("  ", n, "|", (new[n]["role"] or "")[:46])
