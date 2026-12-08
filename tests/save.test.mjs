import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { member, startApp } from "./helpers/app.mjs";

const avery = member("m1", "Avery Alder");
const riley = member("m2", "Riley Reyes");

let app;
before(async () => {
  app = await startApp();
});
after(() => app.close());

const make = async (sent = {}) =>
  (await app.ask(avery, "POST", "/api/forms", { title: "Fall retreat survey", audience: "members", named: true, ...sent }))
    .body.form;
const body = (questions, rest = {}) => ({
  description: "",
  purpose: "",
  thanks: "Thank you. Your answer was sent.",
  questions,
  ...rest,
});
const q = (id, kind, rest = {}) => ({ id, kind, label: `Question ${id}`, help: "", required: false, removed: false, ...rest });
const choices = (...labels) => labels.map((label, at) => ({ id: `c${at}aaaaa`, label, removed: false }));
const save = (form, sent, who = avery) => app.ask(who, "PUT", `/api/forms/${form.id}`, sent);

/** One question of each of the nine kinds. */
const NINE = [
  q("short1", "short", { required: true, help: "As it is on your ID." }),
  q("long01", "long"),
  q("one001", "one", { choices: choices("Friday", "Saturday") }),
  q("any001", "any", { choices: choices("Hiking", "Cooking", "Board games") }),
  q("yesno1", "yesno"),
  q("number", "number", { min: 0, max: 12 }),
  q("scale1", "scale", { top: 5, low: "Not at all", high: "Very" }),
  q("date01", "date"),
  q("email1", "email"),
];

test("a form with one question of each kind saves and reads back as it was sent", async () => {
  const form = await make();
  const sent = body(NINE, { description: "Tell us about the retreat." });
  const saved = await save(form, { title: "Fall retreat", body: sent });
  assert.equal(saved.status, 200);
  assert.equal(saved.body.form.title, "Fall retreat");
  const stored = {
    ...sent,
    questions: [
      NINE[0],
      NINE[1],
      NINE[2],
      NINE[3],
      NINE[4],
      NINE[5],
      NINE[6],
      NINE[7],
      NINE[8],
    ],
  };
  assert.deepEqual(saved.body.form.body, stored);
  assert.deepEqual((await app.ask(avery, "GET", `/api/forms/${form.id}`)).body.form.body, stored);
});

test("saving is for the form's owner and helpers", async () => {
  const form = await make();
  const told = await save(form, { title: "Mine now", body: body([]) }, riley);
  assert.deepEqual([told.status, told.body], [404, { error: "There is no form here." }]);
});

test("what is not part of a question is dropped, not kept", async () => {
  const form = await make();
  const saved = await save(form, {
    title: form.title,
    body: { ...body([{ ...q("short1", "short"), choices: choices("a", "b"), top: 5, extra: "x" }]), extra: 1 },
  });
  assert.equal(saved.status, 200);
  assert.deepEqual(saved.body.form.body, body([q("short1", "short")]));
});

test("a number may have no bounds, and an empty thank-you line becomes the usual one", async () => {
  const form = await make();
  const saved = await save(form, { title: form.title, body: body([q("number", "number")], { thanks: "  " }) });
  assert.deepEqual(saved.body.form.body, body([q("number", "number", { min: null, max: null })]));
});

test("each limit is kept, at the limit and one past it", async () => {
  const form = await make();
  const ok = async (questions, rest) => (await save(form, { title: form.title, body: body(questions, rest) })).status;
  const many = (n) => Array.from({ length: n }, (_, at) => q(`q${String(at).padStart(5, "0")}`, "short"));

  assert.equal(await ok(many(50)), 200);
  assert.equal(await ok(many(51)), 400);
  assert.equal(await ok([q("short1", "short", { label: "x".repeat(200) })]), 200);
  assert.equal(await ok([q("short1", "short", { label: "x".repeat(201) })]), 400);
  assert.equal(await ok([q("short1", "short", { label: "  " })]), 400);
  assert.equal(await ok([q("short1", "short", { help: "x".repeat(500) })]), 200);
  assert.equal(await ok([q("short1", "short", { help: "x".repeat(501) })]), 400);
  const thirty = Array.from({ length: 30 }, (_, at) => ({ id: `c${String(at).padStart(5, "0")}`, label: `Choice ${at}`, removed: false }));
  assert.equal(await ok([q("one001", "one", { choices: thirty })]), 200);
  assert.equal(await ok([q("one001", "one", { choices: [...thirty, { id: "c00030", label: "One more", removed: false }] })]), 400);
  assert.equal(await ok([q("one001", "one", { choices: choices("Only one") })]), 400);
  assert.equal(await ok([q("one001", "one", { choices: choices("Yes", "x".repeat(100)) })]), 200);
  assert.equal(await ok([q("one001", "one", { choices: choices("Yes", "x".repeat(101)) })]), 400);
  assert.equal(await ok([], { description: "x".repeat(2000) }), 200);
  assert.equal(await ok([], { description: "x".repeat(2001) }), 400);
  assert.equal(await ok([], { purpose: "x".repeat(300) }), 200);
  assert.equal(await ok([], { purpose: "x".repeat(301) }), 400);
  assert.equal(await ok([], { thanks: "x".repeat(301) }), 400);
  assert.equal(await ok([q("scale1", "scale", { top: 10, low: "x".repeat(40), high: "" })]), 200);
  assert.equal(await ok([q("scale1", "scale", { top: 10, low: "x".repeat(41), high: "" })]), 400);
});

test("a question that makes no sense is refused in a sentence that says which", async () => {
  const form = await make();
  const told = async (questions) => (await save(form, { title: form.title, body: body(questions) })).body.error;

  assert.equal(await told([q("short1", "short"), q("one001", "one", { choices: choices("Only one") })]), "Question 2: write at least two choices.");
  assert.equal(await told([q("number", "number", { min: 5, max: 1 })]), "Question 1: the lowest number is above the highest.");
  assert.equal(await told([q("scale1", "scale", { top: 7 })]), "Question 1: a scale goes to 5 or to 10.");
  assert.equal(await told([q("short1", "essay")]), "Question 1: choose a kind of question.");
  assert.match(await told([q("short1", "short"), q("short1", "long")]), /^Question 2: /);
  assert.match(await told([q("Bad ID!", "short")]), /^Question 1: /);
  assert.match(await told([q("one001", "one", { choices: [{ id: "c1aaaaa", label: "A", removed: false }, { id: "c1aaaaa", label: "B", removed: false }] })]), /^Question 1: /);
  assert.match(await told(["a question"]), /^Question 1: /);
});

test("a body that is the wrong shape or size is refused, never an error of the server's", async () => {
  const form = await make();
  const thousand = Array.from({ length: 1000 }, (_, at) => q(`q${String(at).padStart(5, "0")}`, "short"));
  for (const sent of [
    { title: form.title, body: body(thousand) },
    { title: form.title, body: body("questions") },
    { title: form.title, body: { questions: [] , description: 7 } },
    { title: form.title, body: "body" },
    { title: form.title },
    { title: "", body: body([]) },
    [],
    null,
  ]) {
    const told = await save(form, sent);
    assert.equal(told.status, 400, JSON.stringify(sent).slice(0, 80));
    assert.match(told.body.error, /\.$/);
  }
});

test("on a form with no answers, a question that is left out is gone", async () => {
  const form = await make();
  await save(form, { title: form.title, body: body([q("short1", "short"), q("long01", "long")]) });
  const saved = await save(form, { title: form.title, body: body([q("long01", "long"), q("gone01", "short", { removed: true })]) });
  assert.deepEqual(saved.body.form.body.questions, [q("long01", "long")]);
});

test("who fills a form in, and whether names are kept, can change while it has no answers", async () => {
  const form = await make();
  const saved = await save(form, { title: form.title, body: body([]), audience: "anyone", named: true });
  assert.deepEqual([saved.body.form.audience, saved.body.form.named], ["anyone", false]);
  const back = await save(form, { title: form.title, body: body([]), audience: "members", named: false });
  assert.deepEqual([back.body.form.audience, back.body.form.named], ["members", false]);
  assert.equal((await save(form, { title: form.title, body: body([]), audience: "everyone" })).status, 400);
});
