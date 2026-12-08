# Clipboard, a form app for Slice OS: design

December 7, 2026. Status: written for the owner's approval. Nothing is built.

The owner asked for the design without a round of questions, so almost every choice here is the designer's call. The few things the owner said are quoted or marked as his. Anything he strikes changes the design before a plan is written.

## What it is for

A member of Slice Consulting makes a form, shares it by a link or a QR code, reads the answers in a table, and saves them as a CSV file.

The owner's words: "A form builder and QR code generator. Then that form would collect the data, the person would be able to view the data and save the csv." On who fills it in: "anyone could fill it in. But largest use case would be for internally. Like the eboard needs a survey on something."

So the main case is a survey of members, and the second is a form for people outside Slice, such as a sign-up sheet at an info night.

## What is decided already

Owner's decisions, December 7, 2026:

- It runs on Slice OS as a member app, and nowhere else.
- Its GitHub repository is public, under the MIT license.
- It gets a brand name, and the name is **Clipboard**: app ID `clipboard`, repository `clipboard`. Both were free when checked that day; neither is reserved yet.
- It is not announced.

## Goals

1. A member who has never built a form makes one and has a link to share in about two minutes.
2. A members' survey works the day the app is published. It needs nothing that is switched off.
3. Answers are read where they were collected: a summary, a table, one answer at a time.
4. The CSV opens correctly in Excel, Numbers and Google Sheets, including names with accents and answers with commas, quotes and line breaks.
5. A form for outsiders asks for nothing it does not need and says who is asking and why.

## Not in version 1

- Questions that appear depending on an earlier answer, and forms with several pages.
- File uploads, signatures, payments.
- Emailing anyone: no confirmation to the person who answered, no notice to the form's owner. A Slice app cannot send email.
- A form that closes itself on a date. The owner closes it by hand.
- A viewer for any CSV file from elsewhere. The owner asked for "a csv viewer and engine"; this design reads that as the answers table and the code that writes the file. A tool that opens any CSV would be its own app, by the rule that each tool is one app.
- The styled QR codes of the QR Code Generator (colors, sizes). This app draws a plain code for a form's link.
- Tools for a member's AI.

## What would make it a failure

- An answer is lost, or shown to someone who should not see it.
- A survey called anonymous lets its owner work out who said what.
- A CSV that runs a formula on the computer of the person who opens it, because an outsider typed one into a form.
- A form for outsiders that looks like Slice asking for a password.
- Something so heavy that the eboard keeps using what it uses today.

## Who can do what

The app is Public on Slice OS, so every member can open it and make forms.

| Who | What they can do |
| --- | --- |
| The form's owner (whoever made it) | Everything about that form: change it, open and close it, read and delete answers, download the CSV, name helpers, delete it |
| A helper (a member the owner names on that form) | Everything the owner can, except name helpers and delete the form |
| Any member | Fill in a members' form they have the link to |
| Anyone with the link | Fill in a form for anyone, once a Slice admin has opened the app to outsiders |
| The people who run the app (its owners and editors on Slice OS) | See a list of every form with its owner, kind, state and count; close or delete one. The app's screens do not show them other people's answers |

Two limits to say plainly in the app's guide. The people who run the app could read any answer by changing its code, and so could a Slice admin. And helpers are picked from the people Slice OS says hold a position or sit on a project team this semester, because an app is given no list of all members. That covers the eboard. A member who is neither cannot be named a helper in version 1.

## A form

A form has a title, a description, up to 50 questions, and four settings.

**Questions.** Nine kinds:

| Kind | What is kept |
| --- | --- |
| Short answer | Text, up to 500 characters |
| Paragraph | Text, up to 5,000 characters |
| Choose one | One of up to 30 choices |
| Choose any | Any of up to 30 choices |
| Yes or no | Yes or no |
| Number | A number, with an optional lowest and highest |
| Scale | A whole number from 1 to 5 or 1 to 10, with a label at each end |
| Date | A day |
| Email address | Text that looks like an address |

Each question has its wording, an optional line of help, and whether it must be answered.

**Settings.**

1. **Who fills it in:** members of Slice, or anyone with the link. Chosen when the form is made, and fixed once it has answers.
2. **Names** (members' forms only): recorded, or anonymous. Fixed once it has answers.
3. **What happens to the answers** (forms for anyone only): one sentence the owner must write before the form can open, shown above the questions with "This form is run by [owner's name] at Slice Consulting."
4. **The thank-you line** shown after sending.

**States.** Draft, open, closed. Only an open form takes answers, and anyone who follows the link to one that is not open is told so in a sentence. A closed form can be opened again. The owner can try a draft with Preview, which saves nothing.

**Deleting a form** deletes its answers with it. The app says how many there are and offers the CSV first.

**Changing a form that has answers.** Every question and every choice has an ID of its own that never changes, and answers are kept by ID. So the owner can always reword, reorder, add a question, add a choice, rename a choice, and remove a question or a choice. What is removed leaves the form, but its past answers stay, and stay in the CSV, marked "(removed)". The one thing refused is changing a question's kind once it has answers.

## Filling one in

**A members' form** is a screen of the app, behind the Slice sign-in. Each member answers once.

- With names recorded, the answer carries the member's name, and they can change it while the form is open.
- Anonymous, the answer is kept with no member on it. To stop a second answer, the app keeps a separate note that this member has answered that form. Neither the note nor the answer has a time on it, and neither table keeps the order things arrived in, so nothing kept links the two. The owner is shown how many answered, never who. An anonymous answer cannot be changed afterwards. The form says all of this to the person before they answer, including that Slice OS itself shows the people who run the app who used it each day.

**A form for anyone** is an open screen. Nobody is identified there, a signed-in member included. The same person can answer more than once. It carries the foot line Slice OS adds to every open page.

In both, the answer is checked in one place, the app's server code: required questions, lengths, that a choice is one of the form's choices, that a number is a number. A refusal names the question and says what to fix, the page shows it at that question, and what was typed stays. The page uses the browser's own hints (required, email, number) for convenience only.

A form for anyone refuses to open if a question's wording contains "password" or "passcode". That is a tripwire against a mistake, not protection against someone determined.

## Sharing

The owner's Share panel shows the form's link, a Copy button, and a QR code of the link with Download PNG and Download SVG. The code is plain black on white, drawn in the browser with the same encoder the QR Code Generator uses (Project Nayuki's, MIT license, credited in the repository).

A form's ID is long and random, made by the server, so a link cannot be guessed and forms cannot be listed from outside.

For a form for anyone, the panel says that people outside Slice reach it only after a Slice admin opens this app under **Open pages**, and that until then they are asked to sign in. The app has no way to tell whether that has happened, so the note is always there.

## Reading the answers

One screen per form, using the whole window, with two views:

- **Summary:** how many answered and, except on an anonymous form, when the last one came in, then each question: bars with counts for choices and yes or no, the average and spread for a scale, lowest, average and highest for a number, and the latest few for text.
- **Table:** a row for each answer, a column for each question, with When (not on an anonymous form), and Who on a named members' form. A box filters the rows. A row opens the whole answer, with a button to delete it.

**Download CSV** saves every answer, removed questions included. **Delete all answers** clears test answers before a form goes out.

### The CSV

Written in the browser by one small module with tests of its own:

- UTF-8 with a byte order mark, so Excel reads accents correctly. Lines end in CR LF.
- A cell with a comma, a quote or a line break is quoted, and a quote inside it doubled (RFC 4180).
- A cell of text that someone typed (an answer, a name, a choice's wording) and that starts with `=`, `+`, `-`, `@`, a tab or a line break gets a leading apostrophe, so a spreadsheet shows it as text and does not run it. The apostrophe can show in the cell, as it will on a phone number typed as `+1 315…`. Numbers the app checked itself, a negative one included, are written as they are.
- "Choose any" answers are joined with "; ". Choices print their current wording.
- The file is named after the form and the day.

## How it is built

A Slice OS app in the app format, with server code.

- **Member screens:** the list of forms (home), the builder, the answers, filling in a members' form, and a list of every form for the people who run the app. The builder and the answers use the full window.
- **Open screen:** one, for filling in a form for anyone. The form's ID is in the address after `?f=`.
- **Shared pieces:** the code that draws a form's questions lives under `open/`, because an open screen may import only from there, and the member screens import it from there too.
- **Data:** tables of the app's own in its database (forms, answers, the answered notes, helpers), reached only through the app's server routes. The kit's ready-made lists do not fit: their rules go by who added an entry, and here the owner of a form must read answers other people added. So every route checks for itself who is asking, and those checks are the main thing the tests must cover.
- **Routes for outsiders,** under `/api/open/`: read one open form for anyone by its ID, and send one answer to it. Nothing else. They return the form's questions and never an answer.
- **Answers load 500 at a time** until all are in; the summary and the CSV wait for the last page. A form stops taking answers at 5,000, and a member can have 50 forms.
- **The repository** follows the QR Code Generator's: the app's source as it is sent, a local preview, checks, tests, and a script that publishes as the owner.

## Limits to know about

- **Forms for anyone need three things that are not done:** migration 0017 applied, open pages switched on for Slice OS, and a Slice admin opening this app. Members' forms need none of them.
- **Slice OS limits outsiders per app, not per form:** 120 answers a minute and 5,000 a day across every form in the app, and one answer of at most 64 KB. One busy or abused form can use up the day for the others.
- **Anonymous is only as strong as the crowd.** Slice OS shows the people who run an app who used it each day. Someone who both runs this app and owns an anonymous survey could watch its count go up by one on a day one member used the app, and know whose answer it was. With thirty people answering in an afternoon that tells them nothing; with three it does. The form says so before a person answers.
- **Nothing checks that an outsider is a person.** A form for anyone will collect some junk. A hidden field catches the simplest robots, and the owner can delete answers.
- **Server code gets 50 ms of work a request,** which is why the summary and the CSV are made in the browser.
- **A member can have 5 apps on Slice OS.** This one counts toward the owner's five.

## How it will be checked

- Tests, written first, for every server route's check of who is asking, for the checks on an answer, and for the CSV module, with made-up people.
- A real browser at phone and desktop widths: making a form, filling it in as a member, reading the answers, and opening the downloaded CSV in a spreadsheet.
- A form for anyone tried signed in as a preview, which Slice OS answers exactly as it will answer an outsider. With real outsiders only once open pages are on.
- A printed QR code scanned with a phone.

## To confirm before building on it

Three things the design leans on and nobody has tried:

1. A member who is not signed in follows a link to a form on a phone, signs in, and lands on that form, with the `?f=` part intact.
2. A member screen may import a file under `open/`.
3. Server code can be run in the repository's tests against a local database, the way Slice OS's own tests run the builder's guide's example.

If the first fails, forms shared by QR code at a meeting do not work for members, and the address has to carry the ID another way.

## Still the owner's to decide

Nothing. The owner approved this design on December 7, 2026, without striking anything, so anonymous members' surveys are in version 1. They remain its most delicate part.
