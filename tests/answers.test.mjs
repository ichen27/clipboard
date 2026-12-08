import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { manager, member, startApp } from "./helpers/app.mjs";

const avery = member("m1", "Avery Alder");
const riley = member("m2", "Riley Reyes");
const sam = member("m3", "Sam Okafor");
const NONE = { error: "There is no form here." };

let app;
before(async () => {
  app = await startApp();
});
after(() => app.close());

const q = (id, kind, rest = {}) => ({ id, kind, label: `Question ${id}`, help: "", required: false, removed: false, ...rest });
async function open(sent = {}) {
  const form = (await app.ask(avery, "POST", "/api/forms", { title: "Fall retreat survey", audience: "members", named: true, ...sent })).body.form;
  await app.ask(avery, "PUT", `/api/forms/${form.id}`, {
    title: form.title,
    body: { description: "", purpose: "To plan it.", thanks: "", questions: [q("short1", "short"), q("long01", "long")] },
  });
  await app.ask(avery, "POST", `/api/forms/${form.id}/state`, { state: "open" });
  return form;
}
const fill = (form, answers, who) => app.ask(who, "POST", `/api/fill/${form.id}`, { answers });
const read = (form, after, who = avery) =>
  app.ask(who, "GET", `/api/forms/${form.id}/answers${after ? `?after=${encodeURIComponent(after)}` : ""}`);
/** Every page of a form's answers, and how many pages that took. */
async function all(form) {
  const answers = [];
  let pages = 0;
  for (let after = null; ; ) {
    const told = await read(form, after);
    assert.equal(told.status, 200);
    answers.push(...told.body.answers);
    pages += 1;
    if (!told.body.next) return { answers, pages };
    after = told.body.next;
  }
}
const seed = (form, count, body = "{}") =>
  app.db
    .prepare(
      `INSERT INTO answers (id, form_id, body) WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < ${count}) SELECT substr(?1, 1, 8) || '-' || printf('%05d', i), ?1, ?2 FROM n`,
    )
    .bind(form.id, body)
    .run();

test("the owner reads a named form's answers, each with who gave it and when", async () => {
  const form = await open();
  await fill(form, { short1: "From Riley" }, riley);
  await fill(form, { short1: "From Sam", long01: "More" }, sam);
  const told = await read(form);
  assert.equal(told.status, 200);
  assert.equal(told.body.next, null);
  const byName = Object.fromEntries(told.body.answers.map((one) => [one.by.name, one]));
  assert.deepEqual(byName["Riley Reyes"].by, { id: "m2", name: "Riley Reyes" });
  assert.deepEqual(byName["Sam Okafor"].answers, { short1: "From Sam", long01: "More" });
  assert.match(byName["Riley Reyes"].at, /^\d{4}-\d\d-\d\dT/);
  assert.equal(byName["Riley Reyes"].changed, null);
  assert.deepEqual(Object.keys(byName["Riley Reyes"]).sort(), ["answers", "at", "by", "changed", "id"]);
});

test("an anonymous form's answers say neither who nor when", async () => {
  const form = await open({ named: false });
  await fill(form, { short1: "Someone" }, riley);
  const [answer] = (await read(form)).body.answers;
  assert.deepEqual([answer.by, answer.at, answer.changed, answer.answers], [null, null, null, { short1: "Someone" }]);
});

test("1,200 answers come in three pages, none twice and none missing", async () => {
  const form = await open();
  await seed(form, 1200);
  const { answers, pages } = await all(form);
  assert.equal(pages, 3);
  assert.equal(answers.length, 1200);
  assert.equal(new Set(answers.map((one) => one.id)).size, 1200);
  assert.equal((await read(form)).body.answers.length, 500);
  assert.equal((await app.ask(avery, "GET", `/api/forms/${form.id}`)).body.form.answers, 1200);
});

test("a page stops early when its answers are large, and still none is missed", async () => {
  const form = await open();
  await seed(form, 40, JSON.stringify({ long01: "x".repeat(30_000) }));
  const first = await read(form);
  assert.ok(first.body.answers.length < 40, "one page did not carry 1.2 MB");
  assert.ok(first.body.answers.length >= 1);
  assert.ok(first.body.next);
  const { answers } = await all(form);
  assert.equal(new Set(answers.map((one) => one.id)).size, 40);
});

test("answers are for the form's owner and helpers, not for the people who run the app", async () => {
  const form = await open();
  await fill(form, { short1: "From Riley" }, riley);
  const [answer] = (await read(form)).body.answers;
  for (const who of [riley, manager("m7", "Jo Lindqvist")]) {
    for (const told of [
      await read(form, null, who),
      await app.ask(who, "DELETE", `/api/forms/${form.id}/answers/${answer.id}`),
      await app.ask(who, "DELETE", `/api/forms/${form.id}/answers`),
    ])
      assert.deepEqual([told.status, told.body], [404, NONE]);
  }
  await app.ask(avery, "PUT", `/api/forms/${form.id}/helpers`, { helpers: [{ id: "m3", name: "Sam Okafor" }] });
  assert.equal((await read(form, null, sam)).body.answers.length, 1);
});

test("deleting one answer of a named form lets that member answer again", async () => {
  const form = await open();
  const other = await open();
  await fill(form, { short1: "From Riley" }, riley);
  await fill(other, { short1: "On the other form" }, riley);
  const [answer] = (await read(form)).body.answers;
  const [elsewhere] = (await read(other)).body.answers;
  // An answer is deleted through its own form only.
  const wrong = await app.ask(avery, "DELETE", `/api/forms/${form.id}/answers/${elsewhere.id}`);
  assert.deepEqual([wrong.status, wrong.body], [404, { error: "There is no answer here." }]);
  assert.equal((await read(other)).body.answers.length, 1);

  const told = await app.ask(avery, "DELETE", `/api/forms/${form.id}/answers/${answer.id}`);
  assert.deepEqual([told.status, told.body], [200, { deleted: true }]);
  assert.equal((await read(form)).body.answers.length, 0);
  assert.equal((await app.ask(riley, "GET", `/api/fill/${form.id}`)).body.answered, false);
  assert.deepEqual((await fill(form, { short1: "Again" }, riley)).body, { sent: true });
});

test("deleting every answer of an anonymous form lets everyone answer again", async () => {
  const form = await open({ named: false });
  const other = await open({ named: false });
  await fill(form, { short1: "One" }, riley);
  await fill(form, { short1: "Two" }, sam);
  await fill(other, { short1: "Elsewhere" }, riley);
  const told = await app.ask(avery, "DELETE", `/api/forms/${form.id}/answers`);
  assert.deepEqual([told.status, told.body], [200, { deleted: true }]);
  assert.equal((await read(form)).body.answers.length, 0);
  assert.equal((await app.db.prepare("SELECT COUNT(*) AS n FROM answered WHERE form_id = ?").bind(form.id).first()).n, 0);
  assert.deepEqual((await fill(form, { short1: "Again" }, riley)).body, { sent: true });
  // The other form keeps its answer and its note.
  assert.equal((await read(other)).body.answers.length, 1);
  assert.equal((await fill(other, { short1: "Twice" }, riley)).status, 409);
});
