# Clipboard

Make a form, share it by a link or a QR code, read the answers and save them as a CSV file. Clipboard is a member app for [Slice OS](https://sliceos.app), the app launcher of Slice Consulting, a student consulting firm.

It has two kinds of form: a **members' form**, answered once by each member after signing in to Slice, with names kept or anonymous; and a **form for anyone**, an open page that identifies nobody, for things like a sign-up sheet at an info night.

| Building a form | Reading the answers |
| --- | --- |
| ![The builder: questions on the left, status, share and settings on the right](docs/images/builder-desktop.png) | ![The summary: counts and averages for each question](docs/images/summary-desktop.png) |

More pictures, a sample form and the CSV it produces are in [docs/](docs/README.md).

## Status

**Live on Slice OS** at `https://clipboard.sliceos.app` since December 8, 2026 (version 2), and still private: members see it once it is shared on its page in Slice OS. Everything below works in the local preview and is covered by the checks. Little has been tried on the live site so far: in particular, that a member who follows a form's link on a phone and signs in lands back on that form.

Limits to know about:

- **Forms for anyone need Slice OS to open the door.** People outside Slice reach one only when open pages are switched on for Slice OS and a Slice admin has opened this app under Open pages. Until then they are asked to sign in. Members' forms need none of that.
- **Slice OS limits outsiders for the whole app, not for each form:** 120 answers a minute, 5,000 a day, and 64 KB an answer. One busy form can use up the day for the others.
- **Anonymous is only as strong as the crowd.** No name and no time is kept with an anonymous answer, but Slice OS shows the people who run an app who used it each day. If only a few people answer, someone who runs the app and owns the survey could work out who did. The form says so before a person answers.
- **Nothing checks that an outsider is a person.** A form for anyone collects some junk. A hidden field catches the simplest robots, and the owner can delete answers.
- **The people who run the app could read any answer by changing its code,** and so could a Slice admin. The app's screens do not show them other people's answers.
- A form has up to 50 questions and takes up to 5,000 answers. A member can have 50 forms.
- Helpers are picked from the people Slice OS says hold a position or sit on a project team this semester. A member who is neither cannot be named a helper.

When you remove a question, its column stays in the table and CSV, even if a member later edits another answer. A scale stays editable until someone rates it. For a different scale after that, add a new question. Summary flags any older ratings outside the current range and leaves them out of the average. Check the table or CSV for their original values.

Not in this version: questions that depend on an earlier answer, forms with several pages, file uploads, email of any kind, a closing date, a viewer for CSV files from elsewhere, and styled QR codes.

## What is in the repository

| Path | What it is |
| --- | --- |
| `app/` | The app's source, exactly as it is sent to Slice OS. `server.ts` holds every table and route, `screens/` the member screens, `open/` the screen for people outside Slice, `parts/` plain modules with tests of their own. `guide.md` is the guide members read. `screens/demo.tsx` and `parts/demo.js` are the demo: a made-up form and answers kept in the browser, never saved. |
| `scripts/` | Fetching Slice OS's build code, building the app with it, the local preview, the publisher, and the sample writer. |
| `tests/` | Tests for the server and the plain modules (`*.test.mjs`), and browser tests against the local preview (`e2e/`). |
| `docs/` | [Pictures](docs/images/README.md), a [sample form with its CSV](docs/sample/README.md), the [design](docs/superpowers/specs/2026-12-07-clipboard-design.md) and the [plan](docs/superpowers/plans/2026-12-07-clipboard.md) it was built from. |
| `ci/run.sh` | Every check, the same locally and in CI. |

## Run it on your computer

You need [Node.js](https://nodejs.org) 22 or newer, git, and a network connection the first time.

```sh
git clone https://github.com/ichen27/clipboard.git
cd clipboard
npm ci
npm run slice-os
npm run dev
```

Then open <http://127.0.0.1:4176/>.

`npm run slice-os` fetches Slice OS's own build code and kit from its public repository, at a pinned commit, into `.slice-os/`. `npm run dev` builds the app with that code and plays Slice OS's part: it serves the app under the same browser rules, runs `app/server.ts` on a local database kept in `.wrangler/`, and signs you in as a made-up member.

- You start as Avery Alder, who runs the app. Open `/__as/riley`, `/__as/sam` or `/__as/jordan` to be a plain member, and `/__as/nobody` to be someone who is not signed in.
- Open `/__busy/on` to see what a form for anyone says when Slice OS is limiting the app, and `/__busy/off` to stop.
- `npm run dev -- --fresh` starts with an empty database.

Nothing in the preview is real: the people are made up, and it does not talk to Slice OS.

## Using it

1. On **Forms**, choose **New form**, give it a title and say who fills it in.
2. Add questions in the builder: short answer, paragraph, choose one, choose any, yes or no, number, scale, date, email address. **Preview** shows the form as people will see it. **Save** keeps your changes.
3. **Open this form**, then share the link or the QR code from the **Share** card.
4. Read the **Answers**: a summary of each question, a table of every answer, and **Download CSV**.

The full guide, including what anonymous means and who can read answers, is [app/guide.md](app/guide.md).

The CSV is UTF-8 with a byte order mark, so Excel reads accents. Text someone typed that a spreadsheet would run as a formula (starting with `=`, `+`, `-` or `@`) is written with an apostrophe in front. [docs/sample/](docs/sample/README.md) has a file to try.

## Checks

```sh
bash ci/run.sh
```

That installs the tools, fetches Slice OS's code, runs the unit tests and the browser tests, builds the app the way Slice OS does when an app is published, and builds the publish bundle. The parts on their own:

```sh
npm test            # the server routes and the plain modules, on a local database
npm run test:e2e    # every screen in a real browser, with accessibility checks at desktop and phone widths
npm run check       # Slice OS's own build accepts the app
```

The browser tests need a browser once: `npx playwright install chromium`. `ci/run.sh` does that for you.

## Publishing

A member app is published through Slice OS's own tools, as the member who runs it. You need an active Slice membership.

```sh
node scripts/slice.mjs connect      # once: sign in to Slice in your browser and allow the connection
node scripts/slice.mjs create       # once: reserves the ID in slice.json; it is permanent
npm run bundle
node scripts/slice.mjs publish --preview   # only the people who run the app see a preview
node scripts/slice.mjs publish             # live for everyone the app is shared with
```

The connection is kept under `~/.config/clipboard/`, readable only by you, and never inside this repository. Disconnect it at any time under **AI connections** on your Slice account page.

Sharing the app, showing it to every member, opening it to people outside Slice, taking it offline and deleting it are done by a person on the app's page in Slice OS, not by this script.

To publish your own copy under another address, change `id` in `slice.json` first.

## Contributing and reporting problems

Open an issue at <https://github.com/ichen27/clipboard/issues> with what you did, what you expected and what happened, and the browser and device. Leave out real names and real answers. For a change, work on a branch, run `bash ci/run.sh`, and open a pull request; the `test` check has to pass. [AGENTS.md](AGENTS.md) has the rules the code keeps to.

## License

[MIT](LICENSE). The QR encoder in `app/parts/qrcodegen.js` is Project Nayuki's, also under the MIT license; that and the other notices are in [THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md).
