import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { OUTSIDE, member, startApp } from "./helpers/app.mjs";

const avery = member("m1", "Avery Alder");
const riley = member("m2", "Riley Reyes");
const NONE = { error: "There is no form here." };

let app;
before(async () => {
  app = await startApp();
});
after(() => app.close());

const q = (id, kind, rest = {}) => ({ id, kind, label: `Question ${id}`, help: "", required: false, removed: false, ...rest });
const QUESTIONS = [q("name01", "short", { label: "Your name", required: true }), q("email1", "email", { label: "Email address" })];
async function make(sent = {}, to = "open") {
  const form = (await app.ask(avery, "POST", "/api/forms", { title: "Info night sign-up", audience: "anyone", ...sent })).body.form;
  await app.ask(avery, "PUT", `/api/forms/${form.id}`, {
    title: form.title,
    body: { description: "Thursday at 7.", purpose: "We email you the details of info night, and nothing else.", thanks: "See you there.", questions: QUESTIONS },
  });
  if (to !== "draft") await app.ask(avery, "POST", `/api/forms/${form.id}/state`, { state: "open" });
  if (to === "closed") await app.ask(avery, "POST", `/api/forms/${form.id}/state`, { state: "closed" });
  return form;
}
const send = (form, answers, rest = {}) => app.ask(OUTSIDE, "POST", `/api/open/forms/${form.id}/answers`, { answers, ...rest });
const answers = async (form) => (await app.ask(avery, "GET", `/api/forms/${form.id}/answers`)).body.answers;

test("someone outside Slice reads an open form for anyone: its questions and nothing else", async () => {
  const form = await make();
  await app.ask(avery, "PUT", `/api/forms/${form.id}/helpers`, { helpers: [{ id: "m2", name: "Riley Reyes" }] });
  await send(form, { name01: "Earlier Visitor", email1: "earlier@example.test" });
  const told = await app.ask(OUTSIDE, "GET", `/api/open/forms/${form.id}`);
  assert.equal(told.status, 200);
  assert.deepEqual(told.body, {
    form: {
      id: form.id,
      title: "Info night sign-up",
      description: "Thursday at 7.",
      purpose: "We email you the details of info night, and nothing else.",
      thanks: "See you there.",
      owner: { name: "Avery Alder" },
      questions: QUESTIONS,
    },
  });
  const text = JSON.stringify(told.body);
  for (const kept of ["m1", "m2", "Riley", "Earlier", "earlier@example.test"]) assert.ok(!text.includes(kept), kept);
});

test("they send an answer, which is kept with a time and nobody's name, and can send another", async () => {
  const form = await make();
  const told = await send(form, { name01: "  Dana Whitfield ", email1: "dana@example.test" });
  assert.deepEqual([told.status, told.body], [200, { sent: true }]);
  assert.deepEqual((await send(form, { name01: "Dana Whitfield" })).body, { sent: true });
  const kept = await answers(form);
  assert.equal(kept.length, 2);
  for (const one of kept) {
    assert.equal(one.by, null);
    assert.match(one.at, /^\d{4}-\d\d-\d\dT/);
  }
  assert.ok(kept.some((one) => one.answers.email1 === "dana@example.test" && one.answers.name01 === "Dana Whitfield"));
  // The app notes who answered only on a members' anonymous form.
  assert.equal((await app.db.prepare("SELECT COUNT(*) AS n FROM answered WHERE form_id = ?").bind(form.id).first()).n, 0);
});

test("an answer with a problem is told which question, and nothing is kept", async () => {
  const form = await make();
  const told = await send(form, { email1: "not an address" });
  assert.deepEqual(told.body, {
    sent: false,
    problems: [
      { question: "name01", message: "Answer this question." },
      { question: "email1", message: "Write an email address." },
    ],
  });
  assert.equal((await answers(form)).length, 0);
});

test("a members' form, a draft and a made-up ID are all no form to an outsider; a closed one says so", async () => {
  const members = (await app.ask(avery, "POST", "/api/forms", { title: "Members only", audience: "members", named: true })).body.form;
  await app.ask(avery, "PUT", `/api/forms/${members.id}`, { title: members.title, body: { questions: QUESTIONS } });
  await app.ask(avery, "POST", `/api/forms/${members.id}/state`, { state: "open" });
  const draft = await make({}, "draft");
  const closed = await make({}, "closed");
  for (const id of [members.id, draft.id, "3f0c9d2e-7b1a-4c55-9e0d-2a6f1b8c4d10", "nothing"]) {
    for (const told of [
      await app.ask(OUTSIDE, "GET", `/api/open/forms/${id}`),
      await send({ id }, { name01: "Dana Whitfield" }),
    ])
      assert.deepEqual([told.status, told.body], [404, NONE], id);
  }
  for (const told of [await app.ask(OUTSIDE, "GET", `/api/open/forms/${closed.id}`), await send(closed, { name01: "Dana Whitfield" })])
    assert.deepEqual([told.status, told.body], [410, { error: "This form is closed." }]);
  assert.equal((await answers(members)).length, 0);
});

test("a robot that fills in the field no person sees is thanked, and nothing is kept", async () => {
  const form = await make();
  const told = await send(form, { name01: "Buy now" }, { website: "https://spam.example.test" });
  assert.deepEqual([told.status, told.body], [200, { sent: true }]);
  assert.equal((await answers(form)).length, 0);
  assert.deepEqual((await send(form, { name01: "Dana Whitfield" }, { website: "" })).body, { sent: true });
  assert.equal((await answers(form)).length, 1);
});

test("an outsider reaches nothing but the two open addresses", async () => {
  const form = await make();
  for (const [method, path, body] of [
    ["GET", "/api/forms"],
    ["GET", `/api/forms/${form.id}`],
    ["GET", `/api/forms/${form.id}/answers`],
    ["PUT", `/api/forms/${form.id}`, { title: "Mine", body: { questions: [] } }],
    ["POST", `/api/forms/${form.id}/state`, { state: "closed" }],
    ["DELETE", `/api/forms/${form.id}`],
    ["DELETE", `/api/forms/${form.id}/answers`],
    ["GET", `/api/fill/${form.id}`],
    ["POST", `/api/fill/${form.id}`, { answers: {} }],
    ["GET", "/api/all"],
    ["DELETE", `/api/all/${form.id}`],
  ]) {
    const told = await app.ask(OUTSIDE, method, path, body);
    assert.equal(told.status, 403, `${method} ${path}`);
  }
  assert.equal((await app.ask(avery, "GET", `/api/forms/${form.id}`)).body.form.state, "open");
});

test("a member's own request to an open address is refused: there they are asked as an outsider or not at all", async () => {
  const form = await make();
  assert.equal((await app.ask(riley, "GET", `/api/open/forms/${form.id}`)).status, 403);
  assert.equal((await app.ask(riley, "POST", `/api/open/forms/${form.id}/answers`, { answers: { name01: "Riley" } })).status, 403);
  assert.equal((await answers(form)).length, 0);
});

test("a body that is the wrong shape or size is refused with a sentence", async () => {
  const form = await make();
  for (const [sent, status] of [
    [{ answers: { name01: "Dana", email1: `${"x".repeat(70 * 1024)}@example.test` } }, 413],
    ["just text", 400],
    [{ answers: "Dana" }, 400],
    [{ answers: [["name01", "Dana"]] }, 400],
    [{}, 400],
    [null, 400],
  ]) {
    const told = await app.ask(OUTSIDE, "POST", `/api/open/forms/${form.id}/answers`, sent);
    assert.equal(told.status, status, JSON.stringify(sent).slice(0, 60));
    assert.match(told.body.error, /\.$/);
  }
  assert.equal((await answers(form)).length, 0);
});

test("a form for anyone takes 5,000 answers and no more", async () => {
  const form = await make();
  await app.db
    .prepare(
      "INSERT INTO answers (id, form_id, body) WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < 5000) SELECT 'full-' || i, ?, '{}' FROM n",
    )
    .bind(form.id)
    .run();
  const told = await send(form, { name01: "Dana Whitfield" });
  assert.deepEqual([told.status, told.body], [409, { error: "This form has all the answers it can take." }]);
});
