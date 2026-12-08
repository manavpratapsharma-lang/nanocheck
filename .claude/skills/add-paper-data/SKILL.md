---
name: add-paper-data
description: Use when adding formulation data from papers or from a spreadsheet of articles to NanoCheck, including failed batches, new envelopes or a new carrier class.
---

# Adding formulation data to NanoCheck

The tool is only as honest as its data. Every rule below exists because getting it
wrong would make NanoCheck tell a researcher something false.

## 1. Read the source, not the abstract

1. Use PubMed, Europe PMC and Wiley Scholar Gateway full text where available.
   Abstracts almost never give amounts or failed batches.
2. One row per batch. Keep the DOI or PMID on every row.
3. Record every component with amount and the unit the paper used. Do not convert
   by hand; the engine converts, and a hand conversion hides mistakes.
4. Record the batch volume, organic volume and whether solvent was removed. Without
   them, mass and volume cannot be put on one basis and the row is unusable.
5. Record the outcome: formed or not, size, PDI, zeta, entrapment. Empty means not
   reported. Never estimate.
6. Failed batches are the most valuable rows. Keep them even when a paper mentions
   them in one sentence, and quote where in the paper they are.

## 2. Check before merging

1. Pick at least one row in five at random and check it against the paper again.
   Check every failed batch.
2. Look for duplicates: the same group often publishes one dataset twice.
3. Note anything strange (a unit that cannot be right, an impossible HLB) and ask
   Manav rather than fixing it silently.

## 3. Update envelopes and tiers

1. Add rows to the matching CSV in `data/raw/`.
2. Recompute `p5`, `p95`, `lo` and `hi` from the rows that formed, per parameter.
3. Set the tier from the number of distinct papers: 8 or more and a
   leave-one-paper-out check means validated, 3 to 7 provisional, 1 or 2 indicative.
4. Update `n_papers` and `sources` in the class JSON.
5. Run `npm test`. The known-bad and corrected spanlastic recipes must still give
   FAIL and PASS. If new data moves them, stop and explain it to Manav; do not edit
   the test.

## 4. Report

Tell Manav which classes gained papers, any tier that changed, how many failed
batches were added, and every row that was dropped and why.
