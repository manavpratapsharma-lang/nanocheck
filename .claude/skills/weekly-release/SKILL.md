---
name: weekly-release
description: Use on NanoCheck release day, or whenever asked to publish, release, tag or update GitHub with the week's work. Runs every check, builds, tags and verifies the release assets.
---

# NanoCheck weekly release

NanoCheck publishes one release a week. A release is not done until the installer,
the portable exe and SHA256SUMS.txt are attached to the GitHub release and the
release notes are written. v0.4.0 and v0.5.0 once shipped with no binaries because
nobody checked, so the last step is not optional.

## 1. Before anything else

1. Confirm with Manav that today is release day, or that this is an urgent fix.
2. `git status` must be clean on the week branch. Commit anything left over.
3. Read the work list (`/home/claude/nanocheck-work/WORKLIST.md` if it exists) and
   note which items are done and which carry over.

## 2. Every check, locally

Run these in order. Stop at the first failure and fix it.

1. `npm ci`
2. `npm run lint`
3. `npm test`
4. `npm run security`
5. `xvfb-run -a npm run e2e`, then open every screenshot in `e2e/screenshots/` and
   look at it. A passing test with a broken-looking screen is still broken.
6. Run the steps of `.github/workflows/build.yml` that do not need Windows,
   exactly as written there, so a CI-only failure cannot surprise us.

## 3. Version and notes

1. Pick the version: patch (0.6.1) for fixes only, minor (0.7.0) for new features
   or data. Set it with `npm version <x.y.z> --no-git-tag-version` so
   `package-lock.json` matches. CI refuses a stale lock file.
2. Update `CITATION.cff` (`version` and `date-released`).
3. Write release notes in plain language, no em dashes: what changed for a user,
   what data was added (classes, papers, drugs, tier changes), what was fixed, and
   anything still known to be weak. Never claim a tier or a number the data does
   not support.

## 4. Merge and publish

Ask Manav before pushing. Then:

1. Merge the week branch into `main` without force.
2. `git tag -a v<x.y.z> -m "v<x.y.z>"` and push `main` and the tag.
3. Watch the run: `gh run watch` on the tag's workflow run. Both the `checks` and
   `windows` jobs must succeed.

## 5. Verify the release (the step that was skipped before)

1. `gh release view v<x.y.z> --json assets,isDraft` must list the portable exe, the
   Setup exe and SHA256SUMS.txt, and `isDraft` must be false.
2. Download both exes and check them against SHA256SUMS.txt.
3. `gh attestation verify <exe> --repo manavpratapsharma-lang/nanocheck` must pass.
4. Paste the release notes into the release body if they are not there.

## 6. After

1. Start the next week branch: `git checkout -b week/<next release date>`.
2. Move unfinished items to the next week in the work list.
3. Tell Manav in two or three lines what shipped, with the release link.
