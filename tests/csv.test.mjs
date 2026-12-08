import assert from "node:assert/strict";
import { test } from "node:test";
import { answerText, csvName, localTime, plainName, toCsv } from "../app/parts/csv.js";

/** Reads a CSV file back the way a spreadsheet does (RFC 4180): rows of cells. */
function readCsv(text) {
  assert.equal(text.charCodeAt(0), 0xfeff, "starts with a byte order mark");
  const rows = [];
  let row = [];
  let cell = "";
  let quoted = false;
  for (let at = 1; at < text.length; at += 1) {
    const char = text[at];
    if (quoted) {
      if (char === '"' && text[at + 1] === '"') (cell += '"'), (at += 1);
      else if (char === '"') quoted = false;
      else cell += char;
    } else if (char === '"') quoted = true;
    else if (char === ",") row.push(cell), (cell = "");
    else if (char === "\r" && text[at + 1] === "\n") {
      row.push(cell);
      rows.push(row);
      [row, cell] = [[], ""];
      at += 1;
    } else cell += char;
  }
  assert.deepEqual([row, cell], [[], ""], "the file ends with a line ending");
  return rows;
}

const q = (id, kind, label, rest = {}) => ({ id, kind, label, help: "", required: false, removed: false, ...rest });
const choice = (id, label, removed = false) => ({ id, label, removed });
const form = (questions, rest = {}) => ({ title: "Fall retreat survey", audience: "members", named: true, body: { questions }, ...rest });
const answer = (answers, by = "Riley Reyes", at = "2026-12-07T19:03:11.000Z") => ({
  id: "a1",
  at,
  changed: null,
  by: by ? { id: "m2", name: by } : null,
  answers,
});
const when = (iso) => iso.slice(0, 16).replace("T", " ");
const cells = (questions, answers, rest) => readCsv(toCsv(form(questions, rest), answers, { when }));

test("a named members' form has a column for when, for who, and for each question", () => {
  const rows = cells(
    [q("name01", "short", "Your name"), q("come01", "yesno", "Are you coming?")],
    [answer({ name01: "Riley", come01: true }), answer({ come01: false }, "Sam Okafor", "2026-12-06T10:00:00.000Z")],
  );
  assert.deepEqual(rows, [
    ["When", "Who", "Your name", "Are you coming?"],
    ["2026-12-06 10:00", "Sam Okafor", "", "No"],
    ["2026-12-07 19:03", "Riley Reyes", "Riley", "Yes"],
  ]);
});

test("an anonymous form has neither when nor who, and a form for anyone has no who", () => {
  const questions = [q("name01", "short", "Your name")];
  assert.deepEqual(cells(questions, [{ id: "a", at: null, changed: null, by: null, answers: { name01: "Someone" } }], { named: false }), [
    ["Your name"],
    ["Someone"],
  ]);
  assert.deepEqual(cells(questions, [answer({ name01: "Dana" }, null)], { audience: "anyone", named: false }), [
    ["When", "Your name"],
    ["2026-12-07 19:03", "Dana"],
  ]);
});

test("text that would break a file comes back as it was typed", () => {
  const typed = [
    "Plain",
    "One, two",
    'She said "hello"',
    "Line one\nLine two",
    "Windows\r\nline",
    "Émilie Ångström 🎉",
    "שלום עולם",
    "  spaces kept  ",
    "x".repeat(5000),
    '",\r\n"',
  ];
  const rows = cells([q("long01", "long", "Anything")], typed.map((text) => answer({ long01: text })));
  assert.deepEqual(rows.slice(1).map((row) => row[2]), typed);
});

test("typed text a spreadsheet would run is kept as text", () => {
  const typed = ["=1+1", "+1 315 555 0100", "-2+3", "@SUM(A1)", "\t=1+1", "\r=1+1", '=HYPERLINK("https://example.test","x")'];
  const rows = cells([q("short1", "short", "Anything")], typed.map((text) => answer({ short1: text }, text)));
  assert.deepEqual(rows.slice(1).map((row) => row[2]), typed.map((text) => `'${text}`));
  // A name is typed text too.
  assert.deepEqual(rows.slice(1).map((row) => row[1]), typed.map((text) => `'${text}`));
  // And so is what the owner wrote: a question, and a choice.
  const owned = cells(
    [q("one001", "one", "=cmd", { choices: [choice("c1aaaaa", "-1 or less"), choice("c2aaaaa", "More")] })],
    [answer({ one001: "c1aaaaa" })],
  );
  assert.deepEqual([owned[0][2], owned[1][2]], ["'=cmd", "'-1 or less"]);
});

test("numbers the app checked are written bare, a negative one included", () => {
  const rows = cells(
    [q("number", "number", "Change"), q("scale1", "scale", "How was it?", { top: 5 }), q("date01", "date", "When?")],
    [answer({ number: -5, scale1: 4, date01: "2026-12-31" }), answer({ number: 0.25 })],
  );
  assert.deepEqual(rows.slice(1).map((row) => row.slice(2)), [["-5", "4", "2026-12-31"], ["0.25", "", ""]]);
});

test("choices print the wording they have now, and several are joined", () => {
  const questions = [
    q("one001", "one", "Which day?", { choices: [choice("c1aaaaa", "Fri"), choice("c2aaaaa", "Saturday", true)] }),
    q("any001", "any", "Which activities?", { choices: [choice("c1aaaaa", "Hiking"), choice("c2aaaaa", "Cooking, together"), choice("c3aaaaa", "Games")] }),
  ];
  const rows = cells(questions, [
    answer({ one001: "c1aaaaa", any001: ["c3aaaaa", "c1aaaaa"] }),
    answer({ one001: "c2aaaaa", any001: ["c2aaaaa"] }),
    answer({ one001: "cgoneaa", any001: [] }),
  ]);
  assert.deepEqual(rows.slice(1).map((row) => row.slice(2)), [
    ["Fri", "Hiking; Games"],
    ["Saturday", "Cooking, together"],
    ["", ""],
  ]);
});

test("a removed question's column is last and says so", () => {
  const rows = cells(
    [q("gone01", "short", "Old question", { removed: true }), q("name01", "short", "Your name")],
    [answer({ gone01: "Before", name01: "Riley" })],
  );
  assert.deepEqual(rows, [
    ["When", "Who", "Your name", "Old question (removed)"],
    ["2026-12-07 19:03", "Riley Reyes", "Riley", "Before"],
  ]);
});

test("a form with no answers is its header alone", () => {
  assert.deepEqual(cells([q("name01", "short", "Your name")], []), [["When", "Who", "Your name"]]);
});

test("the time is written in the reader's own time zone unless told otherwise", () => {
  const text = toCsv(form([q("name01", "short", "Your name")]), [answer({ name01: "Riley" })]);
  assert.match(readCsv(text)[1][0], /^2026-12-0[78] \d\d:\d\d$/);
});

test("the file is named after the form and the day", () => {
  assert.equal(csvName("Fall info night!", "2026-12-07"), "fall-info-night-answers-2026-12-07.csv");
  assert.equal(csvName("  Émilie's   survey / 2026  ", "2026-12-07"), "emilie-s-survey-2026-answers-2026-12-07.csv");
  assert.equal(csvName("!!!", "2026-12-07"), "form-answers-2026-12-07.csv");
  assert.equal(csvName("../../etc/passwd", "2026-12-07"), "etc-passwd-answers-2026-12-07.csv");
  assert.equal(csvName("x".repeat(200), "2026-12-07"), `${"x".repeat(60)}-answers-2026-12-07.csv`);
});

test("an answer in words, as the table shows it, has no guard on it", () => {
  const day = q("one001", "one", "Which day?", { choices: [choice("c1aaaaa", "-1 or less"), choice("c2aaaaa", "More")] });
  assert.equal(answerText(day, "c1aaaaa"), "-1 or less");
  assert.equal(answerText(day, "cgoneaa"), "");
  assert.equal(answerText(q("any001", "any", "Which?", { choices: [choice("c1aaaaa", "A"), choice("c2aaaaa", "B")] }), ["c2aaaaa", "c1aaaaa"]), "A; B");
  assert.equal(answerText(q("come01", "yesno", "Coming?"), false), "No");
  assert.equal(answerText(q("number", "number", "Seats"), -5), "-5");
  assert.equal(answerText(q("short1", "short", "Anything"), "=1+1"), "=1+1");
  assert.equal(answerText(q("short1", "short", "Anything"), undefined), "");
});

test("a file's name from a title, and a time in local words", () => {
  assert.equal(plainName("Fall info night!"), "fall-info-night");
  assert.equal(plainName("!!!"), "form");
  assert.match(localTime("2026-12-07T19:03:11.000Z"), /^2026-12-0[78] \d\d:\d\d$/);
  assert.equal(localTime("not a time"), "");
});
