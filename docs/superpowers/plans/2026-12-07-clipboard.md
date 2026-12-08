# Clipboard Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task, inline, in one session (the owner's standing preference: no subagents). Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build Clipboard, a Slice OS member app in which a member makes a form, shares it by link or QR code, reads the answers and saves them as a CSV file.

**Architecture:** An app in Slice OS's app format: member screens in `app/screens/`, one open screen in `app/open/`, and one `app/server.ts` that keeps four tables of its own in the app's database and checks, in every route, who is asking. The repository builds the app with Slice OS's own build code, fetched at a pinned commit, and runs the built server module against a local D1 database in tests and in the local preview.

**Tech Stack:** TypeScript and React as Slice OS's kit supplies them (`react`, `@slice/kit`, `@slice/server`); Node 22; `node:test` for the server and the plain modules; Playwright with axe for the screens; Miniflare for a local D1 database; `tsx`, `acorn`, `sucrase` and `zod` only to run Slice OS's build code.

**Spec:** `docs/superpowers/specs/2026-12-07-clipboard-design.md`

## Global Constraints

- The app's code imports only `react`, `@slice/kit` and its own files, each by whole name with its ending. A file under `app/open/` imports only `react`, `@slice/kit` and files under `app/open/`. `app/server.ts` is one file and imports only `@slice/server`.
- Server code gets 50 ms of work and 1 MB a request, calls nothing outside, and holds no secrets. Anything heavy (the summary, the CSV, the QR code) is made in the browser.
- Limits, exact: 50 questions on a form and 100 kept in all, removed ones included; wording 1 to 200 characters; help up to 500; 2 to 30 choices, each 1 to 100 characters; short answer up to 500; paragraph up to 5,000; description up to 2,000; "what happens to the answers" and the thank-you line up to 300 each; one answer at most 32 KB as JSON; 5,000 answers a form; 50 forms a member.
- Slice OS's limits on outsiders, per app: 64 KB a request, 120 changes and 600 reads a minute, 5,000 changes a day.
- Sentences, exact, wherever they apply: "There is no form here." (404), "This form is not open yet." (409), "This form is closed." (410), "You have already answered this form." (409), "This form has all the answers it can take." (409), "This form has changed. Load the page again." (409).
- An unknown form and a form the person may not touch get the same answer, 404 "There is no form here.", so nothing is learned from a guess.
- What a person typed reaches a page only as React text, never as markup.
- Every test uses made-up people (`Avery Alder`, `Riley Reyes`, `Sam Okafor`). The repository is public: no private paths, names, addresses or credentials in any file.
- Commits are the owner's alone, under his GitHub-linked identity, with no co-author or tool credit anywhere. Work on branches, open pull requests, merge only after the check passes.
- Creating the app's ID at Slice OS, publishing a preview and publishing for real each need the owner's word at the time.
- Copy: plain words, sentence case, verbs on buttons, one primary button a screen. The builder and the answers screens use `<Page fill>`.

## Review Focus

1. **Two answers from one member arriving together.** One is kept. The database's own uniqueness decides it, not a read followed by a write. (Task 5)
2. **An answer sent to a form that changed a moment ago.** An answer naming a removed question or choice is refused with "This form has changed. Load the page again.", and nothing is kept. (Task 5)
3. **Text that breaks a file or a page:** commas, quotes, line breaks, `=1+1`, `+1 315…`, emoji, right-to-left text, a 5,000-character paragraph. It comes back from the CSV unchanged apart from the guard, and shows as text. (Tasks 8, 13)
4. **Bodies that are the wrong shape or size:** an array where text belongs, a nested object, 1,000 questions, a 70 KB answer, no body. Each is refused in a sentence with a 4xx, never a 500. (Tasks 3, 5, 7)
5. **Guessing and reaching across:** a member asks for another member's form, a removed helper asks again, an outsider asks for a members' form or a draft, an outside request tries a member route. Each gets what a missing form gets. (Tasks 2, 4, 6, 7)

---

## File structure

```
app/
  app.json  guide.md  icon.svg  app.css
  server.ts                     every table and route
  screens/home.tsx              my forms, new form
  screens/edit.tsx              the builder, settings, state, share
  screens/answers.tsx           summary, table, CSV
  screens/fill.tsx              a member fills in a form
  screens/all.tsx               every form, for the people who run the app
  parts/api.js                  fetch wrappers for the app's routes
  parts/form.js                 new IDs, a new question of each kind, the nine kinds' names
  parts/csv.js                  the CSV writer
  parts/summary.js              the numbers behind the summary
  parts/qr.js  parts/qrcodegen.js   the code for a link, as SVG and PNG
  open/form.tsx                 an outsider fills in a form
  open/parts/questions.tsx      draws a form's questions; used by fill.tsx, edit.tsx and open/form.tsx
  open/app.css
scripts/  slice-os.mjs  build.mjs  dev-server.mjs  check-app.mjs  bundle.mjs  slice.mjs
tests/    helpers/app.mjs  *.test.mjs  e2e/*.spec.ts
docs/     superpowers/specs, superpowers/plans, images/
ci/run.sh  .github/workflows/checks.yml  README.md  AGENTS.md  CLAUDE.md  LICENSE  THIRD-PARTY-NOTICES.md
```

## The data

A form's questions and settings are one JSON text, `forms.body`:

```ts
type Question = {
  id: string;        // /^[a-z0-9]{6,12}$/, made in the browser, never reused on that form
  kind: "short" | "long" | "one" | "any" | "yesno" | "number" | "scale" | "date" | "email";
  label: string; help: string; required: boolean; removed: boolean;
  choices?: { id: string; label: string; removed: boolean }[];   // "one" and "any"
  min?: number | null; max?: number | null;                      // "number"
  top?: 5 | 10; low?: string; high?: string;                     // "scale"; low and high up to 40
};
type Body = { description: string; purpose: string; thanks: string; questions: Question[] };
type Answers = Record<string, string | number | boolean | string[]>;
// short, long, email: trimmed text. one: a choice ID. any: choice IDs. yesno: boolean.
// number: a finite number. scale: a whole number from 1 to top. date: "YYYY-MM-DD".
// A question that was not answered has no key.
```

Tables, made with `CREATE TABLE IF NOT EXISTS` on the first request an instance answers:

```sql
forms    (id TEXT PRIMARY KEY, owner_id TEXT NOT NULL, owner_name TEXT NOT NULL, title TEXT NOT NULL,
          audience TEXT NOT NULL,   -- 'members' | 'anyone'
          named INTEGER NOT NULL,   -- 1 names recorded, 0 anonymous; always 0 for 'anyone'
          state TEXT NOT NULL,      -- 'draft' | 'open' | 'closed'
          body TEXT NOT NULL, made TEXT NOT NULL, changed TEXT NOT NULL) WITHOUT ROWID
helpers  (form_id TEXT, member_id TEXT, member_name TEXT, PRIMARY KEY (form_id, member_id)) WITHOUT ROWID
answers  (id TEXT PRIMARY KEY, form_id TEXT NOT NULL, member_id TEXT, member_name TEXT,
          at TEXT, changed TEXT, body TEXT NOT NULL) WITHOUT ROWID
          -- index (form_id, id); unique index (form_id, member_id) WHERE member_id IS NOT NULL
answered (form_id TEXT, member_id TEXT, PRIMARY KEY (form_id, member_id)) WITHOUT ROWID
```

Form and answer IDs are `crypto.randomUUID()` made in `server.ts`. On an anonymous form an answer has `member_id`, `member_name`, `at` and `changed` all NULL, and `answered` holds the one fact that the member answered. No table has a rowid, so none keeps the order rows arrived in.

---

### Task 0: The license

- [x] **Step 1:** The owner chose the MIT license on December 7, 2026. `LICENSE` is the MIT text with the copyright in his name.

### Task 1: The repository, Slice OS's build, and a server that answers

**Files:**
- Create: everything under `scripts/`, `tests/helpers/app.mjs`, `tests/harness.test.mjs`, `ci/`, `.github/workflows/checks.yml`, `package.json`, `.node-version`, `.gitignore`, `AGENTS.md`, `CLAUDE.md` (one line: `@AGENTS.md`), `README.md`, `LICENSE`, `THIRD-PARTY-NOTICES.md`, `slice.json` (`{ "id": "clipboard" }`), `app/app.json`, `app/server.ts`, `app/screens/home.tsx`, `app/open/form.tsx`, `app/open/parts/questions.tsx`, `docs/superpowers/specs/2026-12-07-clipboard-design.md`, `docs/superpowers/plans/2026-12-07-clipboard.md`

**Interfaces:**
- Produces: `scripts/slice-os.mjs` fetches `sliceconsultingsu/slice-launcher` at commit `1dce29b48201fa6428b71a91824623a7046e6d3f` (sparse: `platform/src`, `platform/public/slice-kit`, `platform/public/fonts`) into `.slice-os/`, which is git-ignored, and does nothing when that commit is already there.
- Produces: `scripts/build.mjs` exports `async build(): Promise<{ files: { path, type, body: Uint8Array }[], server: string, openScreens: string[], kit: { path, type, body }[] }>`. It reads `app/`, and runs Slice OS's `buildApp(files, { ...limits(false), server: true })` from `.slice-os/platform/src/app-shape/build.ts` under `tsx`. A build Slice OS would refuse throws its sentence.
- Produces: `tests/helpers/app.mjs` exports `startApp(): Promise<{ ask(who, method, path, body?): Promise<{ status: number, body: any }>, db, close() }>`, `member(id, name)`, `manager(id, name)` and `OUTSIDE`. `ask` calls the built module's `fetch(request, { DB })` on a fresh Miniflare D1 database, with `X-Slice-Member-Id`, `X-Slice-Member-Name` (percent-encoded), `X-Slice-Manager` and `X-Slice-Powers` for a member, or `X-Slice-Outside: true` and none of those for `OUTSIDE`, and an `Origin` of the app's own address on every request that is not a GET.
- Development dependencies are pinned to exact versions, and `acorn`, `sucrase`, `zod`, `tsx`, `miniflare`, `@playwright/test` and `@axe-core/playwright` take the versions Slice OS's `platform/package.json` has at the pinned commit.
- Produces: npm scripts `slice-os`, `dev`, `test`, `test:e2e`, `check`, `bundle`; `bash ci/run.sh` runs install, `slice-os`, parse, `test`, `check`, `bundle`, `test:e2e`.

- [ ] **Step 1: Create the repository.** `gh repo create ichen27/clipboard --public` with the MIT license, cloned on the SSD beside the QR Code Generator's checkout and registered in the SSD's project registry. Set the repository's git identity to the owner's. Branch `feat/harness`.
- [ ] **Step 2: Copy what carries over** from `slice-qr-code-generator`: `scripts/slice.mjs` and its test (change the config folder to `~/.config/clipboard/`), `ci/run.sh`, the workflow, `.gitignore` (add `.slice-os/`, `test-results/`, `.wrangler/`), `.node-version`. Copy the design and this plan into `docs/superpowers/`.
- [ ] **Step 3: Write the failing tests** in `tests/harness.test.mjs`:

```js
test("Slice OS builds the app, with a page for people outside Slice", async () => {
  const built = await build();
  assert.ok(built.files.some((f) => f.path === "index.html"));
  assert.ok(built.files.some((f) => f.path === "open/index.html"));
  assert.deepEqual(built.openScreens, ["form"]);
  assert.equal(typeof built.server, "string");
});
test("a member screen may import a file under open/", async () => {
  // app/screens/home.tsx imports "../open/parts/questions.tsx"; the build above did not refuse it.
  const texts = (await build()).files.map((f) => new TextDecoder().decode(f.body));
  assert.ok(texts.some((text) => text.includes("open/parts/questions")));
});
test("the server code answers a member on a local database", async () => {
  const app = await startApp();
  const told = await app.ask(member("m1", "Avery Alder"), "GET", "/api/forms");
  assert.deepEqual([told.status, told.body], [200, { forms: [] }]);
  await app.close();
});
test("an outside request to a member address is refused", async () => {
  const app = await startApp();
  assert.equal((await app.ask(OUTSIDE, "GET", "/api/forms")).status, 403);
  await app.close();
});
```

- [ ] **Step 4: Run them.** `npm test`. Expected: FAIL, `build` is not defined.
- [ ] **Step 5: Write** `scripts/slice-os.mjs`, `scripts/build.mjs`, `tests/helpers/app.mjs`, and the smallest app that passes: `app.json` (`"shape": 1`, name "Clipboard", sections `[{ "screen": "home", "label": "Forms", "icon": "document" }]`), a `home.tsx` that imports `Questions` from `../open/parts/questions.tsx`, an `open/form.tsx`, and a `server.ts` with `serve({ data: {}, api: { "GET /api/forms": async () => ({ forms: [] }) } })`. If Slice OS refuses `data: {}`, the ruling is to find out what it accepts for an app with tables of its own and ledger it.
- [ ] **Step 6: Run.** `npm test`. Expected: 4 pass. If the second test fails because Slice OS refuses the import, stop: the design's shared piece has to be kept twice, which is a ruling to ledger before going on.
- [ ] **Step 7: Write** `AGENTS.md` (what the app is, the hard limits above, layout, setup, checks, the workflow, a "Shipping decisions" section: Slice OS only; public; brand name Clipboard, ID `clipboard`; no announcement; December 7, 2026), a first `README.md`, `THIRD-PARTY-NOTICES.md` (Project Nayuki's encoder, MIT; Slice OS's build code is fetched, not copied).
- [ ] **Step 8: Commit, push, open the pull request, confirm the `test` check passes on GitHub, merge.**

### Task 2: Making, listing and reading forms

**Files:** Modify `app/server.ts`. Test: `tests/forms.test.mjs`.

**Interfaces:**
- Produces, in `server.ts`: `ready(db)` (makes the tables once an instance), `roleOn(db, me, formId): Promise<"owner" | "helper" | null>`, `needRole(...)` which throws `refuse(404, "There is no form here.")` on null.
- Produces routes: `POST /api/forms` `{ title, audience, named }` → `{ form }`; `GET /api/forms` → `{ forms: [{ id, title, audience, named, state, answers, changed, role }] }`, the asker's own and those they help with, newest change first; `GET /api/forms/:id` → `{ form: { id, title, audience, named, state, body, owner: { id, name }, role, answers, helpers } }`.
- A new form is a draft with `body` `{ description: "", purpose: "", thanks: "Thank you. Your answer was sent.", questions: [] }`. `named` is forced to 0 when `audience` is `"anyone"`.

- [ ] **Step 1: Write the failing tests:** a member makes a form and reads it back as owner; the list shows it with `answers: 0` and `role: "owner"`; another member's list is empty and their `GET /api/forms/:id` is 404 "There is no form here."; the same 404 for an ID that was never made; a title of 0 or 201 characters, an audience of `"everyone"`, and a body that is an array are each 400 with a sentence; the 51st form is refused with 409.
- [ ] **Step 2: Run.** `npm test`. Expected: FAIL on the first new test with 404 or 405.
- [ ] **Step 3: Implement** the tables and the three routes.
- [ ] **Step 4: Run.** Expected: all pass.
- [ ] **Step 5: Commit.**

### Task 3: Saving a form's questions and settings

**Files:** Modify `app/server.ts`. Test: `tests/save.test.mjs`.

**Interfaces:**
- Produces: `PUT /api/forms/:id` `{ title, body, audience?, named? }` → `{ form }`, for the owner and helpers. `checkBody(sent, kept, hasAnswers): Body` throws `refuse(400, sentence)` naming the question by its position, such as `Question 3: write at least two choices.`
- On a form with answers, a question or choice that was kept and is missing from what was sent is kept with `removed: true`; on a form without answers it is dropped. `audience` and `named` are refused with 409 once the form has answers. A kept question's `kind` cannot change once any answer holds its ID: 409 "Question 2 already has answers, so its kind cannot change."

- [ ] **Step 1: Write the failing tests:** a body with one question of each of the nine kinds saves and reads back equal; each limit in Global Constraints, at the limit and one past it; duplicate question IDs and an ID that does not fit the pattern; `"one"` with one choice; `"number"` with `min` above `max`; `"scale"` with `top` 7; an unknown `kind`; an unknown key on a question is dropped, not kept; 1,000 questions and a `questions` that is a string are 400. Dropping a question from a form with no answers drops it. (The with-answers cases are tested in Task 5, where answers exist.)
- [ ] **Step 2: Run.** Expected: FAIL, 404 or 405 on `PUT`.
- [ ] **Step 3: Implement** `checkBody` and the route.
- [ ] **Step 4: Run.** Expected: all pass.
- [ ] **Step 5: Commit.**

### Task 4: States, helpers, deleting, and the people who run the app

**Files:** Modify `app/server.ts`. Test: `tests/running.test.mjs`.

**Interfaces:**
- Produces: `POST /api/forms/:id/state` `{ state: "open" | "closed" | "draft" }`; `PUT /api/forms/:id/helpers` `{ helpers: [{ id, name }] }`, owner only, at most 20; `DELETE /api/forms/:id`, owner only, which deletes the form, its answers, its helpers and its answered notes in one batch; `GET /api/all` → every form's `{ id, title, owner, audience, named, state, answers, changed }`, and `POST /api/all/:id/close` and `DELETE /api/all/:id`, each only for `me.manager`.
- Opening is refused with 409 and a sentence when the form has no question that is not removed; when it is for anyone and `purpose` is empty ("Write what happens to the answers before opening this form."); and when it is for anyone and a question's wording contains "password" or "passcode" in any case.

- [ ] **Step 1: Write the failing tests:** each refusal to open, and a successful open and close; a helper can save and change the state, cannot set helpers, cannot delete; a helper who is removed gets 404 on the form at once; deleting leaves no row in any of the four tables for that form; a member who is not a manager gets 403 at each `/api/all` address; a manager who is neither owner nor helper gets 404 at `GET /api/forms/:id` and at its answers, and can close and delete through `/api/all`.
- [ ] **Step 2: Run.** Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run.** Expected: all pass.
- [ ] **Step 5: Commit, push, open the pull request for Tasks 2 to 4, merge when the check passes.**

### Task 5: A member fills in a form

**Files:** Modify `app/server.ts`. Test: `tests/fill.test.mjs`.

**Interfaces:**
- Produces: `GET /api/fill/:id` → `{ form: { id, title, named, description, thanks, owner: { name }, questions }, answered: boolean, mine: Answers | null }` for a members' form that is open, with only questions and choices that are not removed. A draft is 409 "This form is not open yet.", a closed one 410, and a form for anyone, or none, is 404.
- Produces: `POST /api/fill/:id` `{ answers }` → `{ sent: true }` or `{ sent: false, problems: [{ question, message }] }`, both with status 200; every problem is listed at once.
- Produces: `checkAnswers(body: Body, sent: unknown): { answers: Answers } | { problems }`, used again in Task 7. Messages: "Answer this question.", "Keep this to 500 characters." (and 5,000), "Choose one of the choices.", "Write a number.", "Write a number from 3 to 10." (from the question's own bounds), "Choose a number from 1 to 5.", "Write a date.", "Write an email address."
- A named form keeps one answer a member and replaces it on a second send while the form is open. An anonymous form inserts the `answered` note and the answer in one `db.batch`, and a second send is 409 "You have already answered this form."

- [ ] **Step 1: Write the failing tests:** one passing and one failing value for each of the nine kinds, and a required question left out; several problems come back together and nothing is kept; a named answer is kept with the member's ID, name and a time, and a second send replaces it and sets `changed`; an anonymous answer's row has NULL `member_id`, `member_name`, `at` and `changed`, the `answered` row holds only the form and the member, and `GET /api/fill/:id` then says `answered: true` and `mine: null`; a second anonymous send is 409 and adds no row; two sends from one member started together with `Promise.all` leave exactly one answer, on a named form and on an anonymous one; an answer naming a removed question, a removed choice or a question the form never had is 409 "This form has changed. Load the page again."; an answer of 33 KB is 413; the 5,001st answer is 409 (seed the 5,000 with one SQL statement); a draft, a closed form and a form for anyone answer as above. Then the Task 3 cases that need answers: a dropped question and a dropped choice are kept as removed, a kind change is refused, and `audience` and `named` are refused.
- [ ] **Step 2: Run.** Expected: FAIL.
- [ ] **Step 3: Implement** `checkAnswers` and the two routes.
- [ ] **Step 4: Run.** Expected: all pass.
- [ ] **Step 5: Commit.**

### Task 6: Reading and deleting answers

**Files:** Modify `app/server.ts`. Test: `tests/answers.test.mjs`.

**Interfaces:**
- Produces: `GET /api/forms/:id/answers?after=<answer id>` → `{ answers: [{ id, at, changed, by: { id, name } | null, answers }], next: string | null }`, ordered by ID, at most 500 rows and at most about 500 KB of answer text a page, for the owner and helpers. `DELETE /api/forms/:id/answers/:answer`. `DELETE /api/forms/:id/answers` deletes every answer and every answered note of the form.

- [ ] **Step 1: Write the failing tests:** 1,200 seeded answers come back in three pages with no answer twice and none missing; a page stops early when its text passes the size; an anonymous form's answers have `by: null` and `at: null`; a member who is neither owner nor helper, and a manager, get 404; deleting one answer of a named form lets that member answer again; clearing an anonymous form empties `answered` too.
- [ ] **Step 2: Run.** Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run.** Expected: all pass.
- [ ] **Step 5: Commit.**

### Task 7: People outside Slice

**Files:** Modify `app/server.ts`. Test: `tests/outside.test.mjs`.

**Interfaces:**
- Produces: `GET /api/open/forms/:id` → `{ form: { id, title, description, purpose, thanks, owner: { name }, questions } }` for a form for anyone that is open; closed is 410; anything else is 404 "There is no form here." `POST /api/open/forms/:id/answers` `{ answers, website }` → as `POST /api/fill/:id`. A request whose `website` is not empty is answered `{ sent: true }` and keeps nothing. An answer is kept with NULL member and a time.

- [ ] **Step 1: Write the failing tests:** an outsider reads an open form for anyone and sends an answer, which the owner then reads with `by: null`; the same person sends twice and both are kept; a members' form, a draft and a made-up ID each give the outsider the same 404 body; a closed one is 410; `website: "x"` keeps nothing; the answer to the outsider contains no answer, no helper and no member ID; an outside request to `GET /api/forms`, `GET /api/forms/:id/answers`, `POST /api/fill/:id` and `GET /api/all` is 403; a member's request to an `/api/open/` address is 403 (Slice OS's own rule; this pins it); a 70 KB body and a body that is a string are refused with a 4xx.
- [ ] **Step 2: Run.** Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run.** Expected: all pass.
- [ ] **Step 5: Commit, push, open the pull request for Tasks 5 to 7, merge when the check passes.**

### Task 8: The CSV writer and the summary

**Files:** Create `app/parts/csv.js`, `app/parts/summary.js`. Test: `tests/csv.test.mjs`, `tests/summary.test.mjs`.

**Interfaces:**
- Produces: `toCsv(form, answers): string` and `csvName(title, day): string`. Columns: `When` (left out on an anonymous form), `Who` (only on a named members' form), then every question in the form's order, removed ones last with " (removed)" after their wording. The text starts with U+FEFF, lines end `\r\n`, a cell with `,`, `"`, `\r` or `\n` is quoted with quotes doubled. A cell of typed text (short, long, email, a name, a choice's wording) that starts with `=`, `+`, `-`, `@`, tab or carriage return gets `'` in front. `yesno` writes `Yes` or `No`; `any` joins wordings with `; `; `number` and `scale` write the number bare.
- Produces: `summarize(form, answers): { count, last: string | null, questions: [{ id, kind, answered, ... }] }` with `counts` per choice for `one`, `any` and `yesno`; `average` and `counts` per step for `scale`; `lowest`, `average`, `highest` for `number`; `latest` (up to 5) for text kinds and `date`.
- `csvName("Fall info night!", "2026-12-07")` is `fall-info-night-answers-2026-12-07.csv`; a title with no letters or digits gives `form-answers-2026-12-07.csv`.

- [ ] **Step 1: Write the failing tests,** with a small CSV reader in the test file that reads the output back: every case in Review Focus 3 round-trips; `=1+1` comes back as `'=1+1`; a number answer of `-5` comes back as `-5`; a renamed choice prints its new wording; a removed question's column is last and marked; the anonymous form has neither `When` nor `Who`; the summary's counts, averages and latest for a fixed set of twelve answers.
- [ ] **Step 2: Run.** Expected: FAIL, module not found.
- [ ] **Step 3: Implement** both modules as plain JavaScript with no imports.
- [ ] **Step 4: Run.** Expected: all pass.
- [ ] **Step 5: Commit.**

### Task 9: The QR code for a link

**Files:** Create `app/parts/qrcodegen.js` (copied unchanged from the QR Code Generator with its notice), `app/parts/qr.js`. Test: `tests/qr.test.mjs`. Add `jsqr` as a development dependency.

**Interfaces:**
- Produces: `qrSvg(text): string` (black on white, four cells of quiet margin, error correction M) and `qrCells(text): boolean[][]` for drawing the PNG on a canvas in the screen.

- [ ] **Step 1: Write the failing test:** the cells for `https://clipboard.sliceos.app/open/form?f=3f0c9d2e-7b1a-4c55-9e0d-2a6f1b8c4d10`, drawn into a pixel buffer at 8 pixels a cell, are read back by `jsqr` as that exact address; the SVG is one `<svg>` with a white rectangle and one black path.
- [ ] **Step 2: Run.** Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run.** Expected: pass.
- [ ] **Step 5: Commit.**

### Task 10: The local preview and the browser harness

**Files:** Create `scripts/dev-server.mjs`, `playwright.config.ts`, `tests/e2e/helpers.ts`, `tests/e2e/preview.spec.ts`.

**Interfaces:**
- Produces: `npm run dev` serves the built app at `http://127.0.0.1:4176/` under the browser rules Slice OS sets, with the kit's files from `.slice-os/`. It plays Slice OS's door: `/api/…` goes to the built server module on a Miniflare D1 database kept under `.wrangler/`, as the member named by the cookie `as` (`avery`, a manager, by default; `riley` and `sam` are plain members; `/__as/<name>` sets it); `/api/open/…` and `/open/…` go as an outsider whatever the cookie says; `/__slice/me` and `/__slice/organization` answer for the same made-up people; a 429 is answered for `/api/open/` while `/__busy/on` is set. `--fresh` empties the database.
- Produces: `tests/e2e/helpers.ts` exports `as(page, name)`, `accessible(page)` (axe, WCAG 2.1 A and AA, no violations) and `noSidewaysScroll(page)`.

- [ ] **Step 1: Write the failing test:** `preview.spec.ts` opens `/` as Avery and sees the heading "Forms"; opens `/open/form?f=nothing` signed in as nobody and sees "There is no form here." and Slice OS's foot line.
- [ ] **Step 2: Run.** `npm run test:e2e`. Expected: FAIL, nothing is listening.
- [ ] **Step 3: Implement** the server and the smallest `home.tsx` and `open/form.tsx` that pass.
- [ ] **Step 4: Run.** Expected: pass.
- [ ] **Step 5: Commit.**

### Task 11: The list of forms and the builder

**Files:** Create `app/parts/api.js`, `app/parts/form.js`, `app/screens/edit.tsx`, `app/app.css`. Modify `app/screens/home.tsx`, `app/open/parts/questions.tsx`. Test: `tests/form.test.mjs`, `tests/e2e/build.spec.ts`.

**Interfaces:**
- Produces: `api.js` exports one function a route (`listForms`, `makeForm`, `readForm`, `saveForm`, `setState`, `setHelpers`, `deleteForm`, `readFill`, `sendFill`, `readAnswers`, `deleteAnswer`, `clearAnswers`, `listAll`, `closeAny`, `deleteAny`), each resolving to the route's JSON or rejecting with an `Error` whose message is the server's sentence.
- Produces: `form.js` exports `KINDS` (`[{ kind, label }]`: Short answer, Paragraph, Choose one, Choose any, Yes or no, Number, Scale, Date, Email address), `newId()`, `newQuestion(kind)`, `formId()` (the `f` in the address) and `linkFor(form, origin)` (`/fill?f=` for members, `/open/form?f=` for anyone).
- Produces: `Questions({ form, answers, onChange, problems, disabled })` in `open/parts/questions.tsx`: every question with a real label, radio buttons for one, checkboxes for any, each problem shown at its question and tied to it with `aria-describedby`, and the browser's own `required`, `type` and `maxLength` set as hints only.
- Screens: `home.tsx` lists the forms with a badge for the state, the count of answers and "New form" (a `Dialog`: title, who fills it in, and for members whether names are recorded). `edit.tsx` (`<Page fill>`) shows the questions on the left as the form will look (through `Questions`, disabled) and edits one question at a time in a `Dialog`; "Add a question", move up, move down, remove; a Settings section; the state with "Open this form" or "Close this form"; "Preview", which fills the form in a `Dialog` and saves nothing; "Delete this form", which says how many answers go with it and offers the CSV first. Saving is explicit, with one "Save" button, and leaving with changes not saved asks first, in the page.

- [ ] **Step 1: Write the failing tests:** `form.test.mjs` for `newQuestion` of each kind and `linkFor`. `build.spec.ts`: Avery makes "Fall retreat survey" for members with names, adds one question of each of the nine kinds, reorders two, saves, reloads and finds them as left; opening a form with no questions shows the server's sentence; the screen passes `accessible` and `noSidewaysScroll` at 1280 and 390 wide; screenshots are saved at both widths.
- [ ] **Step 2: Run.** Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run.** `npm test && npm run test:e2e`. Expected: all pass.
- [ ] **Step 5: Commit, push, open the pull request for Tasks 8 to 11, merge when the check passes.**

### Task 12: Filling in a form, as a member and as an outsider

**Files:** Create `app/screens/fill.tsx`, `app/open/app.css`. Modify `app/open/form.tsx`. Test: `tests/e2e/fill.spec.ts`.

**Interfaces:**
- Consumes: `Questions`, `readFill`, `sendFill`. The open screen uses `fetch("/api/open/forms/…")` directly, since `parts/api.js` is not under `open/`.
- `fill.tsx`: the form's title and description, who runs it, and before the questions one of two lines: "Your name is kept with your answer, and you can change it while the form is open." or, for an anonymous form, the four sentences the design requires (no name is kept with the answer; the app keeps that you answered, so you cannot answer twice; the answer cannot be changed afterwards; Slice OS shows the people who run this app who used it each day). After sending, the thank-you line.
- `open/form.tsx`: the title, "This form is run by [name] at Slice Consulting.", the owner's sentence on what happens to the answers, the questions, a hidden `website` field that is out of the tab order and hidden from assistive technology, "Send", then the thank-you line with "Send another answer". A refusal keeps what was typed.

- [ ] **Step 1: Write the failing tests:** Riley fills in Avery's named form, sees the thank-you line, opens it again, finds her answers and changes one; Sam fills in the anonymous form, reads the four sentences first, and on opening it again is told he has answered; a required question left empty shows "Answer this question." at that question and keeps the rest; a browser with no cookie opens a form for anyone, sends it, and sends another; with `/__busy/on` the open form shows Slice OS's sentence and keeps what was typed; a draft and a closed form each show their sentence; both screens pass `accessible` and `noSidewaysScroll` at 1280 and 390; the open screen asked for nothing under `/__slice/` but the kit.
- [ ] **Step 2: Run.** Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run.** Expected: all pass.
- [ ] **Step 5: Commit.**

### Task 13: Reading the answers, the CSV and the share panel

**Files:** Create `app/screens/answers.tsx`. Modify `app/screens/edit.tsx`, `app/app.css`. Test: `tests/e2e/answers.spec.ts`.

**Interfaces:**
- Consumes: `readAnswers` (called until `next` is null, with "Loading answers, 500 of 1,200" shown meanwhile), `summarize`, `toCsv`, `csvName`, `qrSvg`, `qrCells`, `linkFor`.
- `answers.tsx` (`<Page fill>`): `Tabs` for Summary and Table; the table scrolls sideways inside itself, never the page; a box filters rows by any text in them; a row opens a `Dialog` with the whole answer and "Delete this answer"; "Download CSV"; "Delete all answers", which asks first.
- The share panel in `edit.tsx`: the link, "Copy link", the QR code, "Download PNG" (1,024 pixels) and "Download SVG"; for a form for anyone, the sentence that people outside Slice reach it only after a Slice admin opens this app under Open pages.

- [ ] **Step 1: Write the failing tests:** with twelve seeded answers, the summary shows the count and each choice's number; the table has a row each; filtering by a name leaves that row; the downloaded CSV (Playwright's download) read back has thirteen lines and the cell `'=1+1` for the seeded answer `=1+1`; deleting an answer makes eleven; the downloaded PNG, decoded with `jsqr`, is the form's link; a seeded answer of `<img src=x onerror=alert(1)>` is on the page as that text and no dialog fired; `accessible` and `noSidewaysScroll` at both widths; screenshots saved.
- [ ] **Step 2: Run.** Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run.** Expected: all pass.
- [ ] **Step 5: Commit.**

### Task 14: Helpers, the people who run the app, and what the app says about itself

**Files:** Create `app/screens/all.tsx`, `app/guide.md`, `app/icon.svg`. Modify `app/app.json`, `app/screens/edit.tsx`, `scripts/dev-server.mjs`. Test: `tests/e2e/running.spec.ts`.

**Interfaces:**
- `app.json`: description "Make a form, share it by a link or a QR code, and read the answers."; sections Forms (`home`, `document`) and All forms (`all`, `list`, `"managers": true`); events `form_made` "Forms made", `form_opened` "Forms opened", `answer_sent` "Answers sent by members".
- Helpers in `edit.tsx`: a `Dialog` that reads `/__slice/organization`, lists this semester's people once each by member ID with `Person`, and saves the chosen ones with `setHelpers`. When Slice OS gives only the asker, it says so in a sentence.
- `all.tsx` checks `useMe().manager` and otherwise says the screen is for the people who run the app.
- `guide.md`: what Clipboard is for, the two kinds of form, what anonymous means and its limit, who can read answers (including that the people who run the app could by changing its code), and that a form for anyone needs a Slice admin to open the app.

- [ ] **Step 1: Write the failing tests:** Avery names Riley a helper, and Riley then finds the form in her list and reads its answers; Sam, a plain member, opens `/all` and is told who it is for; Avery, a manager, sees Sam's form there with its count, closes it, and has no link to its answers; `npm run check` passes with the icon and the guide in place.
- [ ] **Step 2: Run.** Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run.** `bash ci/run.sh`. Expected: every step passes.
- [ ] **Step 5: Commit.**

### Task 15: The repository as a stranger finds it

**Files:** Modify `README.md`, `AGENTS.md`. Create `docs/images/*.png` (from the browser tests, made-up people only), `docs/images/README.md`, `docs/sample/` (a sample form's JSON and the CSV it produces).

- [ ] **Step 1: Write the README:** what it is, status and limits (taken from the design's "Limits to know about" and "Not in version 1"), what is in the repository, running it on your computer, using it, the checks, publishing, contributing and reporting problems, license.
- [ ] **Step 2: From a clean clone in a temporary folder,** run the README's quickstart exactly as written and `bash ci/run.sh`. Expected: the preview opens and every check passes. Fix the README where it did not.
- [ ] **Step 3: Open the sample CSV** in a spreadsheet program and confirm accents, line breaks and the guarded cell show as the design says. Say which program was used.
- [ ] **Step 4: Commit, push, open the pull request for Tasks 12 to 15, merge when the check passes.** Confirm on GitHub that `main` has the commits and the images load in the README.

### Task 16: On Slice OS

Each step that changes something at Slice OS waits for the owner's word.

- [ ] **Step 1:** With the owner's go-ahead: `node scripts/slice.mjs create`, which reserves `clipboard` for good, then `npm run bundle` and `node scripts/slice.mjs publish --preview`. If Slice OS refuses because the owner has five apps, stop and tell him.
- [ ] **Step 2: The design's first confirmation, on the live site.** In a browser that is signed in nowhere, at phone width, open a members' form's link, sign in, and confirm it lands on that form with `?f=` intact. Slice OS's code carries the path and the query through sign-in; this checks it. Ask the owner to do the same from the form's QR code with his phone, off a printed page if he can.
- [ ] **Step 3:** As the owner, in the preview: make a members' form, fill it in, read the answer, download the CSV. A second member is needed to check that another member's form answers 404; say so if nobody was available.
- [ ] **Step 4:** With the owner's go-ahead, publish for real. He makes the app Public on its page in Slice OS.
- [ ] **Step 5:** Record in `AGENTS.md` what is live and what was checked. Forms for anyone are not checked here: they wait for migration 0017, the switch, and a Slice admin opening the app, and get the design's checks then, a printed QR code among them.
