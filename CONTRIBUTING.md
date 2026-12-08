# Contributing to NanoCheck

## What is most wanted

Failed formulations. Batches that gave a clear solution, an aggregated mess, a
cream that separated, or particles far outside the intended size. Published
literature contains almost none of these, which is the single biggest weakness in
this tool: its sensitivity rests on three documented failures.

If your batch did not work, it is more valuable here than one that did.

## How to submit a formulation

From inside the application: run the check, then save the record to your local
library, then use Export. You get a JSON or CSV file. Attach that file to a new
issue on this repository.

Exported records carry `"licence": "CC0-1.0"`, meaning you place the formulation
data in the public domain. Do not export records you are not free to share, for
example unpublished data belonging to a sponsor or an institution. If the data is
from a thesis not yet examined, check with your supervisor first.

## What a usable record needs

A record is only usable if the amounts can be converted to a common basis. The
commonest reason a published formulation cannot be used is that it reports one
component by mass and another by volume without stating the batch volume.

Required:

1. Every component with its amount and unit
2. The total aqueous phase volume, and the organic volume if one was used
3. Whether organic solvent was removed to completion
4. The outcome, including whether particles formed at all

Strongly wanted:

5. Particle size and PDI, with the method
6. Entrapment efficiency, with the separation method used to measure it
7. Process temperature, homogenisation speed and time, sonication time and amplitude

If a value was not measured, leave it empty. An empty field is far more useful than
a guessed one. Records with invented values are worse than no records.

## Adding a carrier class

Carrier classes are JSON, not code. Copy an existing file in `classes/`, read
`classes/_README.md`, and fill in:

1. `components` with a role for each ingredient
2. `process` for the process inputs the form should collect
3. `derived` for the parameters to compute, each with a formula name, an envelope, a
   tier, a paper count, and a `why` that explains the physical reason for the bound
4. `sources` with a DOI per paper

Rules for envelopes:

- `p5` and `p95` are the central range from real formulations. `lo` and `hi` are the
  full observed range.
- Set `tier` by paper count, not by how confident you feel. One paper is
  `indicative` even if it has 50 runs, because 50 runs from one laboratory tell you
  about one laboratory.
- Use `hard_floor` or `hard_ceiling` only for physical impossibilities, not for
  statistical bounds. These bypass tier capping, so misusing them makes the tool
  lie with confidence.
- Leave `envelope` as `null` and `tier` as `"none"` if you do not have data. Do not
  borrow a number from a neighbouring class. If you do inherit, set
  `"inherited": true` so the application labels it.

If a formula you need does not exist, add it to `FORMULAS` in `app/engine.js`. It
must return `null` rather than a guess when an input is missing. The function
`toMg` returns an error, not an estimate, when a volume is given for a material
with no known density. Keep that behaviour.

## Running from source

```
npm install
npm start
npm run build:win          # portable exe
npm run build:win:installer  # NSIS installer, must be run on Windows
```

## Code style

No dependencies in `app/engine.js`. The Content Security Policy forbids inline
styles and inline scripts, so put styles in `app/styles.css` as classes. Run the
application after any change and check the console is clean.

## Changing the code

Run these before opening a pull request. CI runs the same checks and will refuse
the change if any fail.

1. `npm run lint`
2. `npm test` (the known-bad spanlastic protocol must still FAIL and the corrected
   one must still PASS; never edit that test to make a change pass)
3. `npm run security`
4. `npm run e2e`, then look at the screenshots in `e2e/screenshots/`

Interface text should be plain language, say what happens, and never put text from
outside the app into `innerHTML`.
