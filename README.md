# NanoCheck

NanoCheck checks a nanoformulation recipe against the compositions and process
conditions that have actually been reported to produce particles, before you run
the batch. It is a pre-flight check, not a predictor.

It runs on Windows as a standalone application. No installation, no account, no
network connection, no data leaves your machine.

## What problem this solves

A formulation that cannot work is usually identifiable from the recipe alone. The
project that produced this tool began with eight consecutive failed batches of
drug-loaded spanlastics over twelve months. Every batch gave a clear solution with
no vesicles. The cause was visible in the written protocol:

| Parameter | That protocol | Reported range |
|---|---|---|
| Edge activator | 96.4% w/w | 10 to 50%, nothing above 63.1% has ever formed vesicles |
| Blend HLB | 14.63 | 5.7 to 10.7 |
| Span concentration | 0.40 mg/mL | 8 to 35 mg/mL |
| Drug to Span ratio | 1.25 | 0 to 0.5 |
| Residual ethanol | 50% v/v | 0 to 12% |

The underlying mistake was mixing units: the Span was weighed in milligrams and the
Tween measured in millilitres. 0.2 mL of Tween 80 is about 214 mg, against 8 mg of
Span 60. That is a micellar solution by design, and no amount of sonication will
turn it into vesicles. Twelve months and eight batches were spent on a recipe that
five seconds of arithmetic rules out.

NanoCheck does that arithmetic. It normalises every input to mass, computes the
derived parameters that actually govern whether a structure can form, and compares
each one against the published range.

## What it does not do

It does not predict particle size, entrapment efficiency, or drug loading. We tried
to build that and the data does not support it.

On 126 spanlastic formulations from 11 papers, a random five-fold cross-validated
model for entrapment efficiency reached an R-squared of +0.49. The same model
validated by leaving out one whole paper at a time reached **-0.54**. A swing of
roughly 1.0 in R-squared between those two protocols means the model was learning
which laboratory a formulation came from, not how formulation affects the outcome.
The intraclass correlation by paper was 0.52, so about half the variance in reported
entrapment sits between laboratories rather than within them. In a mixed-effects
model with paper as a random intercept, only sonication time was significant
(-1.43 entrapment points per minute, p = 0.042). Edge activator percentage was not.

Any tool that claims to predict entrapment efficiency across laboratories from
published data should be asked for its leave-one-paper-out score. If it only reports
a random k-fold score, it is reporting the wrong number.

## Confidence tiers

Every check carries a tier that limits how loudly it is allowed to complain. A flag
backed by one paper must not look like a flag backed by eleven.

| Tier | Evidence | Strongest verdict |
|---|---|---|
| Validated | 8 or more papers, leave-one-paper-out tested | FAIL |
| Provisional | 3 to 7 papers | CAUTION |
| Indicative | 1 or 2 papers | NOTE |
| No data | none | NOT CHECKED |

Hard physical bounds bypass the tiers. A process temperature below the lipid melting
point fails outright, because the lipid is not molten whether one paper says so or
fifty.

## Coverage

| Carrier class | Formulations | Papers | Status |
|---|---|---|---|
| Spanlastic | 126 | 11 | validated, 86% specificity on held-out papers |
| Solid lipid nanoparticle | 38 | 3 | provisional |
| Niosome | partial | — | inherits spanlastic envelopes, marked as inherited |
| NLC | 0 | 0 | awaiting data |
| Polymeric nanoparticle | 0 | 0 | awaiting data |
| Nanoemulsion / SNEDDS | 0 | 0 | awaiting data |
| Transfersome / ethosome | 0 | 0 | awaiting data |

Empty classes are shown in the application as empty. They are not filled with
borrowed numbers.

## Validation

For the spanlastic class, each paper was held out in turn and the envelopes refitted
on the remaining papers. Specificity, meaning the proportion of real published
formulations correctly passed, was 86% (98 of 114). Sensitivity was 2 of 3, because
the literature contains only three documented failures. That is the honest number
and it is small. The whole field publishes successes.

## Architecture

All the science is in JSON. The code is deliberately thin.

```
classes/*.json    one file per carrier class: components, process inputs,
                  derived parameters, envelopes, tiers, sources
data/materials.json   HLB, density, melting point, phase transition temperature
app/engine.js     pure JavaScript, no dependencies, no network
app/main.js       window, files and security settings
app/renderer.js   the interface
```

Adding a carrier class means writing a JSON file. It does not mean writing code.
The schema is documented in `classes/_README.md`.

## Privacy and security

NanoCheck makes no network connections. Your recipes stay on your computer.

Saved projects (`.nanocheck` files) can be locked with a password. Locked files use
AES-256-GCM with a key derived from the password by scrypt, so the recipe cannot be
read without the password and a damaged or edited file is detected. There is no
password recovery: a forgotten password means the project cannot be opened.

The app runs with Electron's security settings on: sandboxed pages, context
isolation, no Node.js in the interface, a strict content security policy, no
navigation away from the app and links only to a fixed list of reference sites.
Every change is checked by unit tests, an end-to-end test of the real app with
accessibility checks, the Electronegativity scanner and GitHub CodeQL.

### Ask Claude (optional, off by default)

Settings has an optional Ask Claude feature that explains a result in plain
language. It needs your own Anthropic API key, which is stored encrypted by Windows
for your user account. Nothing is sent until you press "Explain this result", and
then only the recipe and its result go to Anthropic. Claude explains the verdict;
it does not change it.

### Checking your download

Each release lists SHA-256 checksums in `SHA256SUMS.txt` and carries a GitHub build
attestation showing which commit built each file. On Windows, in PowerShell:

```
Get-FileHash ".\NanoCheck Setup 0.6.0.exe" -Algorithm SHA256
```

The result must match the line for that file in `SHA256SUMS.txt`. With the GitHub
CLI you can also run `gh attestation verify <file> --repo manavpratapsharma-lang/nanocheck`.

The binaries are not code signed, so Windows SmartScreen may warn on first run.
Choose "More info" and then "Run anyway" once you have checked the checksum.

## Development

```
npm install
npm start               run the app
npm test                unit tests
npm run lint            lint
npm run security        Electron security scan
npm run e2e             end-to-end test with screenshots and accessibility checks
```

## Contributing data

The thing this project needs most is failed formulations. Published papers almost
never report them, which is why the sensitivity figure above is 2 of 3. If you have
a batch that did not form particles, that is more useful here than one that did.

See CONTRIBUTING.md. Submissions export as JSON or CSV under CC0.

## Licence

GPL-3.0-or-later. See LICENSE.

Copyright is held jointly by Manav Sharma and Varsha Gadhvi. If you want to use NanoCheck in a
way GPL-3.0 does not permit, contact us about a separate licence.

## Citing

See CITATION.cff.
