# Working on Clipboard

Repository: <https://github.com/ichen27/clipboard> (public, MIT). A member app for Slice OS: a member makes a form, shares it by a link or a QR code, reads the answers and saves them as a CSV file. Read `README.md` first, then the design in `docs/superpowers/specs/` and the plan in `docs/superpowers/plans/`.

## What this is, and its hard limits

- An app in Slice OS's app format ("the shape"): source in `app/`, built by Slice OS. The app never contains an `index.html`, a bar, a settings screen or React itself; Slice OS supplies them. The contract is `docs/member-apps.md` and `platform/src/app-shape/` in `sliceconsultingsu/slice-launcher`.
- The app's code imports only `react`, `@slice/kit` and its own files, by their whole name with the ending. A file under `app/open/` is served to people outside Slice and imports only `react`, `@slice/kit` and other files under `app/open/`. `app/server.ts` is one file and imports only `@slice/server`.
- Server code gets 50 ms of work and 1 MB a request, calls no other service and holds no secrets. Anything heavy (the summary, the CSV, the QR code) is made in the browser.
- The app keeps its own tables and does not use the kit's lists, because a form's owner must read answers other people added. So **every route in `app/server.ts` checks for itself who is asking.** A route without that check, and a test for it, is a bug.
- An unknown form and a form the person may not touch get the same answer, 404 "There is no form here."
- An anonymous form keeps nothing that links a member to an answer: no member and no time on the answer, a separate note that the member answered, and no table that keeps the order rows arrived in. Do not add a time, a counter or a row ID to those tables.
- What a person typed reaches a page only as React text, never as markup, and reaches the CSV only through `app/parts/csv.js`, which guards cells a spreadsheet would run.
- The repository is public. No private paths, names, addresses or credentials in any file. Tests use made-up people.

## Layout

- `app/`: the app's source, exactly as it is sent to Slice OS. `server.ts` holds every table and route; `screens/` the member screens; `open/` the screen for people outside Slice and the pieces it shares with the member screens; `parts/` plain modules with tests of their own.
- `scripts/slice-os.mjs`: fetches Slice OS's code at a pinned commit into `.slice-os/`. `scripts/build.mjs` builds the app with it. The check, the bundle, the tests and the local preview all go through `build.mjs`.
- `tests/helpers/app.mjs`: runs the built server module on a local D1 database, as a made-up member, one of the people who run the app, or someone outside Slice.
- `scripts/dev-server.mjs`: the local preview (`npm run dev`, port 4176). It plays Slice OS's door with made-up members, using Slice OS's own code for the headers it sets and for which addresses are open. `tests/e2e/` are browser tests against it (Playwright with axe); they start their own preview on port 4177 with its own empty database.
- `app/screens/demo.tsx` and `app/parts/demo.js` are the Demo section: a made-up form and ten made-up answers, drawn with the real form, summary and table (`parts/answers-view.tsx`, shared with the answers screen) and kept in the page. It sends nothing to the server. `checkDemo` checks a sent answer the way `checkAnswers` in `server.ts` does; `tests/demo.test.mjs` holds the two to the same problems and holds the made-up answers to what the server keeps, so change them together. Everyone in it is made up (`example.com`).
- `docs/images/` are pictures the browser tests take; `docs/sample/` is written by `scripts/sample.mjs` and checked by `tests/sample.test.mjs`.
- `scripts/slice.mjs`: publishes as the owner, through Slice OS's own tools.

## Setup and checks

Node 22 or newer, and git.

```sh
npm ci
npm run slice-os   # once: Slice OS's code, from its public repository
npm test           # the server and the plain modules
npm run test:e2e   # every screen in a real browser (needs: npx playwright install chromium)
npm run dev        # the local preview, at http://127.0.0.1:4176/
bash ci/run.sh     # everything CI runs
```

Write the test first and watch it fail, for every route, every check of who is asking, and everything in `app/parts/`. A screen change gets a browser test that checks it for accessibility (`accessible`) and sideways scrolling (`noSidewaysScroll`) at desktop and phone widths. The browser tests share one database, so give each test's forms titles of their own.

A form's own styles are in `app/open/app.css`, which the open page loads alone and `app/app.css` loads with `@import`, so a form looks the same on both. Put a style there only if the open page needs it.

## Changes and publishing

- Work on a branch, small commits, open a pull request, merge only after the `test` check passes. Do not push changes straight to `main`.
- Publish only from `main`, after merging, with `scripts/slice.mjs` (see the README). Publish a preview first and open it before publishing for real. Creating the app's ID, a preview and a real publish each need the owner's word at the time. Publishing is done with the owner's connection; never commit the pass or print it.
- When an AI runs the publisher, pass its own client family with `--ai-client` on `connect` and on later commands. Supported values are `claude`, `chatgpt` and `codex`. A person at a terminal uses `terminal`.
- The app's ID in `slice.json` is permanent at Slice OS.
- Commits are the owner's alone, under his GitHub-linked identity, with no co-author or tool credit lines anywhere.

## Shipping decisions

Recorded December 7, 2026, by the owner:

- **Where it runs:** Slice OS as a member app. Not deployed to Limelight Labs OS.
- **Repository:** public, MIT license.
- **Name:** a brand name, Clipboard. App ID `clipboard`, repository `clipboard`.
- **Announcement:** none.
- **Scope:** forms, their answers and the CSV. The styled QR codes stay in the QR Code Generator, which is its own app; a viewer for any CSV file would be its own app too.

## Where it stands

December 8, 2026: built and tested on the local preview; merged to `main`. The app ID `clipboard` is created at Slice OS. Version 1 was a preview; version 2, the same code, is live and private (shared with nobody yet). Publishing again, and sharing, need the owner's word. Checked on the live site: Slice OS lists the preview, and a form link opened while signed out goes to Slice sign-in carrying the form's address. Not checked there: signing in and landing back on the form, the screens, and scanning a QR code.
