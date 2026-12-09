#!/usr/bin/env python3
"""Add drugs to data/drugs.json from a sourced ChEMBL structure file.

Every property is recomputed here with RDKit from the SMILES, using the same
settings the rest of data/drugs.json was built with, so a drug added today is
directly comparable with the 5,309 already there. Nothing is copied from a
paper, a website or memory.

Usage: python3 scripts/add-drugs.py data/raw/<additions>.json
"""
import json, sys, os
from rdkit import Chem, RDLogger
from rdkit.Chem import Crippen, Descriptors, rdMolDescriptors, Lipinski

RDLogger.DisableLog("rdApp.*")
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DRUGS = os.path.join(ROOT, "data", "drugs.json")


def largest_fragment(mol):
    """Salts and co-crystals reduce to the largest fragment: a counterion
    would otherwise distort logP."""
    frags = Chem.GetMolFrags(mol, asMols=True, sanitizeFrags=True)
    return max(frags, key=lambda m: m.GetNumHeavyAtoms()) if len(frags) > 1 else mol


def properties(smiles):
    mol = Chem.MolFromSmiles(smiles)
    if mol is None:
        raise ValueError("RDKit could not read this SMILES")
    salt = False
    if len(Chem.GetMolFrags(mol)) > 1:
        mol, salt = largest_fragment(mol), True
    logp = round(Crippen.MolLogP(mol), 2)
    mw = round(Descriptors.MolWt(mol), 2)
    hbd, hba = Lipinski.NumHDonors(mol), Lipinski.NumHAcceptors(mol)
    ro5 = sum([mw > 500, logp > 5, hbd > 5, hba > 10])
    out = {
        "alogp": logp, "mw": mw,
        "psa": round(rdMolDescriptors.CalcTPSA(mol), 2),
        "hbd": hbd, "hba": hba,
        "rtb": Lipinski.NumRotatableBonds(mol),
        "ro5_violations": ro5,
    }
    if salt:
        out["salt"] = True
    return out


def main(path):
    add = json.load(open(path))
    db = json.load(open(DRUGS))
    drugs, syns = db["drugs"], db.setdefault("synonyms", {})
    added, skipped, renamed, new_syns = [], [], [], 0

    for entry in add.get("rename", []):
        old, new = entry["from"], entry["to"]
        if old in drugs:
            drugs[new] = drugs.pop(old)
            if entry.get("atc"):
                drugs[new]["atc"] = entry["atc"]
            syns[old] = new
            renamed.append(f"{old} -> {new}")

    for d in add["drugs"]:
        name = d["name"]
        if name in drugs:
            skipped.append(name)
            continue
        rec = properties(d["smiles"])
        rec["chembl"] = d["chembl"]
        rec["phase"] = d["phase"]
        if d.get("atc"):
            rec["atc"] = d["atc"]
        drugs[name] = rec
        added.append(f"{name:28} logP {rec['alogp']:>6}  MW {rec['mw']:>7}  "
                     f"PSA {rec['psa']:>6}  Ro5v {rec['ro5_violations']}")
        for s in d.get("synonyms", []):
            if s not in drugs and s not in syns:
                syns[s] = name
                new_syns += 1

    # Key order is left alone. resolveDrug() falls back to the first key that
    # matches once salt words are stripped, so re-sorting would silently change
    # which entry "metformin hcl" and every other salt name resolves to. New
    # drugs are appended; nothing that already resolved moves.
    db["drugs"] = drugs
    db["synonyms"] = syns
    db["_generated"] = add.get("_retrieved", db.get("_generated"))

    broken = [s for s, t in db["synonyms"].items() if t not in db["drugs"]]
    if broken:
        sys.exit("synonyms point at missing drugs: " + ", ".join(broken))

    json.dump(db, open(DRUGS, "w"), separators=(",", ":"))
    print("\n".join(added))
    print(f"\nadded {len(added)}, renamed {len(renamed)}, new synonyms {new_syns}, "
          f"already present {len(skipped)}")
    if renamed:
        print("renamed: " + "; ".join(renamed))
    if skipped:
        print("skipped: " + ", ".join(skipped))
    print(f"total drugs now {len(db['drugs'])}")


if __name__ == "__main__":
    main(sys.argv[1] if len(sys.argv) > 1 else sys.exit(__doc__))
