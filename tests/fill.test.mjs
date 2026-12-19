import { toCsv } from "../app/parts/csv.js";
import { summarize } from "../app/parts/summary.js";
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { member, startApp } from "./helpers/app.mjs";

const avery = member("m1", "Avery Alder");
const riley = member("m2", "Riley Reyes");
const sam = member("m3", "Sam Okafor");
const NONE = { error: "There is no form here." };
const CHANGED = { error: "This form has changed. Load the page again." };

let app;
before(async () => {
  app = await startApp();
});
after(() => app.close());

const q = (id, kind, rest = {}) => ({ id, kind, label: `Question ${id}`, help: "", required: false, removed: false, ...rest });
const choices = (...labels) => labels.map((label, at) => ({ id: `c${at}aaaaa`, label, removed: false }));
const NINE = [
  q("short1", "short", { required: true }),
  q("long01", "long"),
  q("one001", "one", { choices: choices("Friday", "Saturday") }),
  q("any001", "any", { choices: choices("Hiking", "Cooking", "Board games") }),
  q("yesno1", "yesno"),
  q("number", "number", { min: 3, max: 10 }),
  q("scale1", "scale", { top: 5, low: "Not at all", high: "Very" }),
  q("date01", "date"),
  q("email1", "email"),
];
const save = (form, questions, rest = {}) =>
  app.ask(avery, "PUT", `/api/forms/${form.id}`, {
    title: form.title,
    body: { description: "About the retreat.", purpose: "To plan it.", thanks: "Thanks!", questions },
    ...rest,
  });
/** An open form of Avery's with the nine questions. */
async function open(sent = {}, questions = NINE) {
  const form = (await app.ask(avery, "POST", "/api/forms", { title: "Fall retreat survey", audience: "members", named: true, ...sent })).body.form;
  await save(form, questions);
  await app.ask(avery, "POST", `/api/forms/${form.id}/state`, { state: "open" });
  return form;
}
const fill = (form, answers, who = riley) => app.ask(who, "POST", `/api/fill/${form.id}`, { answers });
const rows = async (form) =>
  (await app.db.prepare("SELECT * FROM answers WHERE form_id = ? ORDER BY id").bind(form.id).all()).results;
const GOOD = {
  short1: "Riley",
  long01: "Line one\nLine two",
  one001: "c1aaaaa",
  any001: ["c0aaaaa", "c2aaaaa"],
  yesno1: false,
  number: 7.5,
  scale1: 4,
  date01: "2026-12-31",
  email1: "riley@example.test",
};

test("a member is shown an open members' form, without what was removed from it", async () => {
  const form = await open({}, [...NINE, q("gone01", "short", { removed: true })]);
  const told = await app.ask(riley, "GET", `/api/fill/${form.id}`);
  assert.equal(told.status, 200);
  assert.deepEqual(told.body, {
    form: {
      id: form.id,
      title: "Fall retreat survey",
      named: true,
      description: "About the retreat.",
      thanks: "Thanks!",
      owner: { name: "Avery Alder" },
      questions: NINE,
    },
    answered: false,
    mine: null,
  });
});

test("every kind of question takes a good answer", async () => {
  const form = await open();
  const told = await fill(form, { ...GOOD, short1: "  Riley  " });
  assert.deepEqual([told.status, told.body], [200, { sent: true }]);
  const [row] = await rows(form);
  assert.deepEqual(JSON.parse(row.body), GOOD);
});

test("every kind of question refuses a bad answer, at that question", async () => {
  const form = await open();
  for (const [id, value, message] of [
    ["short1", "x".repeat(501), "Keep this to 500 characters."],
    ["short1", 7, "That is not an answer to this question."],
    ["long01", "x".repeat(5001), "Keep this to 5,000 characters."],
    ["one001", "c9aaaaa", "Choose one of the choices."],
    ["one001", ["c0aaaaa"], "Choose one of the choices."],
    ["any001", ["c0aaaaa", "c9aaaaa"], "Choose one of the choices."],
    ["any001", "c0aaaaa", "Choose one of the choices."],
    ["yesno1", "yes", "Choose yes or no."],
    ["number", "seven", "Write a number."],
    ["number", 2, "Write a number from 3 to 10."],
    ["number", 11, "Write a number from 3 to 10."],
    ["scale1", 6, "Choose a number from 1 to 5."],
    ["scale1", 2.5, "Choose a number from 1 to 5."],
    ["date01", "31/12/2026", "Write a date."],
    ["date01", "2026-02-30", "Write a date."],
    ["email1", "riley at example", "Write an email address."],
  ]) {
    const told = await fill(form, { ...GOOD, [id]: value });
    assert.deepEqual([told.status, told.body], [200, { sent: false, problems: [{ question: id, message }] }], `${id}: ${JSON.stringify(value)}`);
  }
  assert.equal((await rows(form)).length, 0);
});

test("a number's refusal names the bounds it has", async () => {
  const form = await open({}, [q("number", "number", { min: 3 }), q("numbe2", "number", { max: 10 }), q("numbe3", "number")]);
  const told = await fill(form, { number: 1, numbe2: 11, numbe3: 1e999 });
  assert.deepEqual(told.body.problems, [
    { question: "number", message: "Write a number of 3 or more." },
    { question: "numbe2", message: "Write a number of 10 or less." },
  ]);
});

test("every problem is told at once, and nothing is kept until there is none", async () => {
  const form = await open();
  const told = await fill(form, { short1: "   ", scale1: 9, email1: "nope" });
  assert.deepEqual(told.body, {
    sent: false,
    problems: [
      { question: "short1", message: "Answer this question." },
      { question: "scale1", message: "Choose a number from 1 to 5." },
      { question: "email1", message: "Write an email address." },
    ],
  });
  assert.equal((await rows(form)).length, 0);
  // What is not required may be left out, as nothing, an empty text or an empty list.
  assert.deepEqual((await fill(form, { short1: "Riley", long01: "", any001: [], one001: null })).body, { sent: true });
  assert.deepEqual(JSON.parse((await rows(form))[0].body), { short1: "Riley" });
});

test("on a named form the answer carries the member, and a second one replaces it", async () => {
  const form = await open();
  await fill(form, GOOD);
  const [first] = await rows(form);
  assert.deepEqual([first.member_id, first.member_name, first.changed], ["m2", "Riley Reyes", null]);
  assert.match(first.at, /^\d{4}-\d\d-\d\dT/);

  const again = await app.ask(riley, "GET", `/api/fill/${form.id}`);
  assert.deepEqual([again.body.answered, again.body.mine], [true, GOOD]);
  assert.deepEqual((await fill(form, { ...GOOD, short1: "Riley R." })).body, { sent: true });
  const kept = await rows(form);
  assert.equal(kept.length, 1);
  assert.deepEqual([kept[0].id, kept[0].at, JSON.parse(kept[0].body).short1], [first.id, first.at, "Riley R."]);
  assert.match(kept[0].changed, /^\d{4}-\d\d-\d\dT/);
  // Each member has their own.
  await fill(form, GOOD, sam);
  assert.equal((await rows(form)).length, 2);
});

test("on an anonymous form nothing kept links the member to the answer", async () => {
  const form = await open({ named: false });
  assert.deepEqual((await fill(form, GOOD)).body, { sent: true });
  const [row] = await rows(form);
  assert.deepEqual(
    [row.member_id, row.member_name, row.at, row.changed],
    [null, null, null, null],
  );
  assert.deepEqual(JSON.parse(row.body), GOOD);
  const notes = (await app.db.prepare("SELECT * FROM answered WHERE form_id = ?").bind(form.id).all()).results;
  assert.deepEqual(notes, [{ form_id: form.id, member_id: "m2" }]);
  // No table keeps the order its rows arrived in.
  const tables = (await app.db.prepare("SELECT name, sql FROM sqlite_master WHERE type = 'table' AND name IN ('answers', 'answered')").all()).results;
  assert.equal(tables.length, 2);
  for (const table of tables) assert.match(table.sql, /WITHOUT ROWID/, table.name);

  const again = await app.ask(riley, "GET", `/api/fill/${form.id}`);
  assert.deepEqual([again.body.answered, again.body.mine], [true, null]);
  const second = await fill(form, { ...GOOD, short1: "Again" });
  assert.deepEqual([second.status, second.body], [409, { error: "You have already answered this form." }]);
  assert.equal((await rows(form)).length, 1);
  assert.deepEqual((await app.ask(sam, "GET", `/api/fill/${form.id}`)).body.answered, false);
});

test("two answers from one member arriving together leave one", async () => {
  const named = await open();
  const both = await Promise.all([fill(named, { short1: "One" }), fill(named, { short1: "Two" })]);
  assert.deepEqual(both.map((told) => told.body), [{ sent: true }, { sent: true }]);
  assert.equal((await rows(named)).length, 1);

  const anonymous = await open({ named: false });
  const pair = await Promise.all([fill(anonymous, { short1: "One" }), fill(anonymous, { short1: "Two" })]);
  assert.deepEqual(pair.map((told) => told.status).sort(), [200, 409]);
  assert.equal((await rows(anonymous)).length, 1);
});

test("an answer to a form that changed a moment ago is refused, and nothing is kept", async () => {
  const form = await open();
  await fill(form, GOOD, sam);
  // Avery takes a question and a choice off the form while Riley has the old one open.
  const saved = await save(form, NINE.filter((one) => one.id !== "long01").map((one) =>
    one.id === "one001" ? { ...one, choices: choices("Friday") .concat({ id: "cnewaaa", label: "Sunday", removed: false }) } : one,
  ));
  assert.equal(saved.status, 200);
  for (const answers of [
    { ...GOOD },
    { short1: "Riley", long01: "Still here?" },
    { short1: "Riley", one001: "c1aaaaa" },
    { short1: "Riley", never1: "x" },
  ]) {
    const told = await fill(form, answers);
    assert.deepEqual([told.status, told.body], [409, CHANGED], JSON.stringify(answers));
  }
  assert.equal((await rows(form)).length, 1);
  assert.deepEqual((await fill(form, { short1: "Riley", one001: "cnewaaa" })).body, { sent: true });
});

test("answers that are the wrong shape or size are refused", async () => {
  const form = await open();
  for (const sent of [{ answers: ["Riley"] }, { answers: "Riley" }, {}, null, "Riley"]) {
    const told = await app.ask(riley, "POST", `/api/fill/${form.id}`, sent);
    assert.equal(told.status, 400, JSON.stringify(sent));
  }
  assert.equal((await fill(form, { short1: { nested: { deep: "x" } } })).body.sent, false);
  const big = await fill(form, { short1: "Riley", long01: "x".repeat(33 * 1024) });
  assert.deepEqual([big.status, big.body], [413, { error: "That answer is too long to keep." }]);
  assert.equal((await rows(form)).length, 0);
});

test("a form takes 5,000 answers and no more", async () => {
  const form = await open();
  await app.db
    .prepare(
      "INSERT INTO answers (id, form_id, body) WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < 4999) SELECT 'seed-' || i, ?, '{}' FROM n",
    )
    .bind(form.id)
    .run();
  assert.deepEqual((await fill(form, GOOD)).body, { sent: true });
  const full = await fill(form, GOOD, sam);
  assert.deepEqual([full.status, full.body], [409, { error: "This form has all the answers it can take." }]);
  // Someone who has answered can still change their answer.
  assert.deepEqual((await fill(form, { ...GOOD, short1: "Changed" })).body, { sent: true });
});

test("a form that is not an open members' form says so", async () => {
  const draft = (await app.ask(avery, "POST", "/api/forms", { title: "Draft", audience: "members", named: true })).body.form;
  await save(draft, NINE);
  const closed = await open();
  await app.ask(avery, "POST", `/api/forms/${closed.id}/state`, { state: "closed" });
  const anyone = await open({ audience: "anyone" });
  for (const [form, status, error] of [
    [draft, 409, "This form is not open yet."],
    [closed, 410, "This form is closed."],
    [anyone, 404, NONE.error],
    [{ id: "nothing" }, 404, NONE.error],
  ]) {
    for (const told of [await app.ask(riley, "GET", `/api/fill/${form.id}`), await fill(form, GOOD)])
      assert.deepEqual([told.status, told.body], [status, { error }]);
  }
});

test("once a form has answers, what they point at is kept", async () => {
  const form = await open();
  await fill(form, GOOD);
  const saved = await save(form, [NINE[0], { ...NINE[2], choices: choices("Friday") }, ...NINE.slice(3)]);
  assert.equal(saved.status, 400, "one choice left is not a question");
  const kept = await save(form, [
    NINE[0],
    { ...NINE[2], choices: [{ id: "c0aaaaa", label: "Fri", removed: false }, { id: "cnewaaa", label: "Sunday", removed: false }] },
    ...NINE.slice(3),
  ]);
  assert.equal(kept.status, 200);
  const { questions } = kept.body.form.body;
  assert.deepEqual(questions.map((one) => [one.id, one.removed]), [
    ["short1", false], ["one001", false], ["any001", false], ["yesno1", false], ["number", false],
    ["scale1", false], ["date01", false], ["email1", false], ["long01", true],
  ]);
  assert.deepEqual(questions[1].choices, [
    { id: "c0aaaaa", label: "Fri", removed: false },
    { id: "cnewaaa", label: "Sunday", removed: false },
    { id: "c1aaaaa", label: "Saturday", removed: true },
  ]);
});

test("once a question has answers its kind cannot change, and the form's audience and names are fixed", async () => {
  const form = await open();
  await fill(form, { short1: "Riley", scale1: 3 });
  const kind = await save(form, NINE.map((one) => (one.id === "scale1" ? q("scale1", "number") : one)));
  assert.deepEqual([kind.status, kind.body], [409, { error: "Question 7 already has answers, so its kind cannot change." }]);
  // Nobody answered the date, so it can still become something else.
  assert.equal((await save(form, NINE.map((one) => (one.id === "date01" ? q("date01", "short") : one)))).status, 200);
  const audience = await save(form, NINE, { audience: "anyone" });
  assert.deepEqual([audience.status, audience.body], [409, { error: "This form has answers, so who fills it in cannot change." }]);
  const names = await save(form, NINE, { named: false });
  assert.deepEqual([names.status, names.body], [409, { error: "This form has answers, so whether names are kept cannot change." }]);
  // Sending what the form already is changes nothing, so it is not refused.
  assert.equal((await save(form, NINE, { audience: "members", named: true })).status, 200);
});

test("editing a named answer preserves removed questions and clears omitted visible answers", async () => {
  const questions = [q("idea01", "short"), q("notes1", "short"), q("extra1", "short"), q("yesno1", "yesno")];
  const form = await open({}, questions);
  await fill(form, { idea01: "Breakfast", notes1: "Pancakes", extra1: "Coffee", yesno1: false });
  const saved = (await save(form, questions.slice(1, 3))).body.form;
  const reopened = (await app.ask(riley, "GET", `/api/fill/${form.id}`)).body;
  assert.deepEqual(reopened.form.questions.map((one) => one.id), ["notes1", "extra1"]);
  assert.deepEqual((await fill(form, { notes1: "Waffles" })).body, { sent: true });
  const { answers } = (await app.ask(avery, "GET", `/api/forms/${form.id}/answers`)).body;
  assert.deepEqual(answers.map((row) => row.answers), [{ idea01: "Breakfast", notes1: "Waffles", yesno1: false }]);
  assert.match(toCsv(saved, answers), /,Waffles,,Breakfast,No\r\n$/);
  assert.equal((await fill(form, { idea01: "Change a removed answer" })).status, 409);
});

test("an edit over the saved size limit leaves the original named answer intact", async () => {
  const old = Array.from({ length: 6 }, (_, i) => q(`large${i}`, "long"));
  const form = await open({}, old);
  const original = Object.fromEntries(old.map((question) => [question.id, "a".repeat(5000)]));
  assert.deepEqual((await fill(form, original)).body, { sent: true });
  await save(form, [q("newone", "long")]);
  assert.equal((await fill(form, { newone: "b".repeat(5000) })).status, 413);
  assert.deepEqual(JSON.parse((await rows(form))[0].body), original);
});

test("a scale can change until its own first rating, then its range and past ratings stay together", async () => {
  for (const [top, other, vote] of [[10, 5, 9], [5, 10, 4]]) {
    const questions = (max) => [q("short1", "short"), q("scale1", "scale", { top: max })];
    const form = await open({}, questions(other));
    await fill(form, { short1: "No rating yet" });
    assert.equal((await save(form, questions(top))).status, 200);
    await fill(form, { scale1: vote }, sam);
    const refused = await save(form, questions(other));
    assert.equal(refused.status, 409);
    assert.match(refused.body.error, /new question/);
    const current = (await save(form, [q("short1", "short", { label: "Updated" }), questions(top)[1]])).body.form;
    assert.deepEqual(current.answeredScales, ["scale1"]);
    const { answers } = (await app.ask(avery, "GET", `/api/forms/${form.id}/answers`)).body;
    const rating = summarize(current, answers).questions[1];
    assert.deepEqual([rating.answered, rating.average, rating.outside], [1, vote, 0]);
    assert.ok(toCsv(current, answers).includes(`,${vote}\r\n`));
  }
});
