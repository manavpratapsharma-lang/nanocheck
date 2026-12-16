# The extracted corpus

`corpus_2632_rows.csv` holds 2,632 formulation batches pulled from 241 open access
papers, one row per batch, across spanlastic, transfersome, ethosome, transethosome and
SNEDDS. It is the evidence behind the rebuilt envelopes. Like everything in `data/raw`
it is not shipped: `package.json` packages `data/*.json` only.

It is committed because the envelopes cannot be checked without it. Before this file
existed, a class file could say a band rested on 490 batches in 51 papers and nothing in
the repository could confirm or refute that, and leave-one-paper-out could not be re-run
at all.

## Outcomes

2,169 formed, 235 optimised, 210 failed with the reason stated, 18 not characterised.
The failures matter most. The envelopes were built almost entirely on batches that
worked, so until now the tool could say where people had been but not where they had
come unstuck.

## Columns worth knowing

`amt_basis` records what each percentage is a percentage of: final dispersion,
preconcentrate, total surfactant, lipid plus edge activator, a ratio, or absolute mass.
Without it the SNEDDS rows are unusable, because a preconcentrate has no aqueous volume
to divide by and its percentages are not comparable with a diluted system's.

`outcome` carries the failure reason verbatim where there is one, not just a flag.

`source_loc` names the table or section each row came from. The rows carry no quoted
sentence, so checking a number means opening the paper at that location.

The `m_` columns are computed, not extracted. They were derived using the formulas in
`app/engine.js` at v0.5.1, so they match what the app calculates.

## What was excluded

The quarantine list in `06_Quarantine_Exclusions.csv` was applied: retracted papers, a
retraction notice, and one paper whose publisher reserves text and data mining rights.
None of them contributes a row.

## Known faults

Individual papers with internal contradictions are flagged in the `notes` column and in
the `data_quality_notes` of the class files that use them. Two worth repeating, because
both have been used to argue about a hard bound: PMC9143367 names Span 20 in its methods
and Span 60 in Table 1, and PMC12507946 states its ratio as molar, so its percentages
are mol% and not comparable with the rest.

Some rows name a component but captured no amount for it. A derived percentage then
reads as 100 of whatever was captured, because the quantity was divided by itself. The
clearest case is oil: 81 rows across 8 papers carry `m_oil_pct` of exactly 100, which
would be a preconcentrate of pure oil and so not a SNEDDS at all. PMC11495198 and
PMC7269045 account for the 21 of those that sit in the formed preconcentrate rows, and
`classes/snedds.json` excludes them by declaring the value rather than the papers,
because PMC7269045's other 17 rows are sound.

Check the `m_` columns for that pattern before computing anything from them. A value at
exactly 100, or at exactly 0, is worth opening the row for. Leaving these in widens the
SNEDDS oil band by about 20 points at the top.
