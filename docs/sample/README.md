# A sample form and its CSV

A made-up form with five made-up answers, and the file **Download CSV** writes for them. Open the CSV in Excel, Numbers or Google Sheets to see how Clipboard's files behave without running the app.

| File | What it is |
| --- | --- |
| [fall-retreat-survey-answers-2026-12-07.csv](fall-retreat-survey-answers-2026-12-07.csv) | The CSV: UTF-8 with a byte order mark, lines ending CR LF, quoted as RFC 4180 says. |
| [form.json](form.json) | The form as the app's server sends it to the answers screen: nine questions of the nine kinds, and one that was removed. |
| [answers.json](answers.json) | The five answers, as the server sends them. |

What to look for in the spreadsheet:

- **Accents and emoji** read correctly: Émilie Ångström, and the 🎉 in the last row.
- **A comma, a quote and a line break** stay inside their cell: "Cooking, together", the cabin weekend line, and Riley's two-line note.
- **Typed text that looks like a formula is text.** Émilie typed `=1+1` and Jordan's note starts with `+1 315`; each cell starts with an apostrophe and nothing is worked out. Some spreadsheets show the apostrophe and some hide it.
- **Numbers are numbers:** the seats and the scale can be summed.
- **A choice that was removed still prints:** Sunday is no longer offered, and Émilie's answer keeps it.
- **A question that was removed is the last column,** marked "(removed)", with the answers given before it went.

The times are written in UTC here so the file is the same wherever it is made; the app writes them in the reader's own time zone.

To write the files again after changing `app/parts/csv.js`:

```sh
node scripts/sample.mjs
```

`tests/sample.test.mjs` fails when this folder is out of date.
