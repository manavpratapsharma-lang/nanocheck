# NanoCheck: notes for Claude

NanoCheck is a free, offline Windows app (Electron) that checks a nanoformulation
recipe against the published range of formulations that actually formed, before
anyone weighs a milligram. Authors: Manav Pratap Sharma and Varsha Gadhvi. GPL-3.0.

## Commands

| What | Command |
|---|---|
| Run the app | `npm start` (as root in a container add `-- --no-sandbox`) |
| Unit tests | `npm test` |
| Lint | `npm run lint` |
| Electron security scan | `npm run security` |
| End-to-end test of the real app, with screenshots and accessibility checks | `xvfb-run -a npm run e2e` (no xvfb needed on a desktop) |
| Re-copy bundled fonts and icons after changing them | `npm run vendor` |
| Windows build (real builds happen in CI) | `npm run build:win:all` |

Run `npm run lint && npm test` after every code change. Run the e2e test after any
change to `app/index.html`, `app/renderer.js`, `app/styles.css` or `app/main.js`,
and look at the screenshots in `e2e/screenshots/` before saying a UI change is done.

## Layout

`app/engine.js` is the whole checking engine and is shared by the app and the tests.
`app/main.js` is the Electron main process. `app/renderer.js` is the interface.
`app/project-crypto.js` locks project files. `app/claude.js` is the optional Ask
Claude feature. Carrier classes are JSON in `classes/`. Materials, drugs and rules
are JSON in `data/`. Raw extracted rows are CSV in `data/raw/` and are not shipped.

## Rules that must not be broken

1. The known-bad spanlastic protocol must FAIL and the corrected one must PASS.
   `tests/engine.test.js` guards this. Never edit that test to make a change pass.
2. Confidence tiers decide how strong a verdict can be: validated (8 or more papers
   plus leave-one-paper-out testing) can FAIL, provisional (3 to 7) is capped at
   CAUTION, indicative (1 or 2) is capped at NOTE, none is NO DATA and never a pass.
   Set the tier from the paper count, never from how confident a result feels.
3. Every number in `classes/` and `data/` must trace to a source with a DOI or PMID.
   Never invent, estimate or fill a value to make a check run. An empty value is
   correct when the data does not exist.
4. The app works fully offline. Nothing may contact the internet except Ask Claude,
   and only after the user turns it on, adds a key and presses the button.
5. Ask Claude explains the verdict and never changes it.
6. Security settings stay on: `contextIsolation`, `sandbox`, no `nodeIntegration`,
   the strict content security policy in `index.html`, the navigation lock, the
   external link allowlist and the Electron fuses in `package.json`. If the security
   scan reports something new, fix it, or add it to `scripts/security-scan.js` with
   a written reason only after Manav agrees.
7. The renderer never puts text from outside the app into `innerHTML`.

## Release rhythm

Work happens on a local `week/<date>` branch all week. The public GitHub repository
is updated once a week on release day with one tagged release. Do not push to
GitHub or create tags outside release day unless Manav asks, except for an urgent
fix to a wrong verdict or a crash. Use the `weekly-release` skill for release day.

## Writing style for anything users or reviewers read

Plain language. No em dashes. No bullet symbols in prose meant to be pasted
elsewhere. Avoid phrasing that sounds machine written. Interface text says what
happens ("Save project", "Saved"), and error messages say what went wrong and what
to do next.
