import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { manager, member, startApp } from "./helpers/app.mjs";

const avery = member("m1", "Avery Alder");
const riley = member("m2", "Riley Reyes");
const NONE = { error: "There is no form here." };

let app;
before(async () => {
  app = await startApp();
});
after(() => app.close());

const make = async (who, sent = {}) =>
  (await app.ask(who, "POST", "/api/forms", { title: "Fall retreat survey", audience: "members", named: true, ...sent }))
    .body.form;

test("a member makes a form and reads it back as its owner", async () => {
  const made = await app.ask(avery, "POST", "/api/forms", {
    title: "  Fall retreat survey ",
    audience: "members",
    named: true,
  });
  assert.equal(made.status, 200);
  const { form } = made.body;
  assert.match(form.id, /^[0-9a-f-]{36}$/);
  const read = await app.ask(avery, "GET", `/api/forms/${form.id}`);
  assert.equal(read.status, 200);
  assert.deepEqual(read.body.form, {
    id: form.id,
    title: "Fall retreat survey",
    audience: "members",
    named: true,
    state: "draft",
    body: { description: "", purpose: "", thanks: "Thank you. Your answer was sent.", questions: [] },
    owner: { id: "m1", name: "Avery Alder" },
    role: "owner",
    answers: 0,
    answeredScales: [],
    helpers: [],
    made: form.made,
    changed: form.changed,
  });
  assert.deepEqual(form, read.body.form);
});

test("a form for anyone never records names", async () => {
  const form = await make(avery, { audience: "anyone", named: true });
  assert.equal(form.named, false);
});

test("the list shows a member their own forms, newest change first, and nobody else's", async () => {
  const sam = member("m9", "Sam Okafor");
  const first = await make(sam, { title: "First" });
  // Two forms made in the same millisecond would have no order between them.
  await new Promise((resolve) => setTimeout(resolve, 5));
  const second = await make(sam, { title: "Second" });
  const list = await app.ask(sam, "GET", "/api/forms");
  assert.equal(list.status, 200);
  assert.deepEqual(
    list.body.forms.map(({ id, title, role, answers, state }) => ({ id, title, role, answers, state })),
    [
      { id: second.id, title: "Second", role: "owner", answers: 0, state: "draft" },
      { id: first.id, title: "First", role: "owner", answers: 0, state: "draft" },
    ],
  );
  assert.deepEqual((await app.ask(member("m10", "Noor Haddad"), "GET", "/api/forms")).body, { forms: [] });
});

test("another member, one of the people who run the app, and a made-up ID all get the same answer", async () => {
  const form = await make(avery);
  for (const [who, id] of [
    [riley, form.id],
    [manager("m7", "Jo Lindqvist"), form.id],
    [avery, "3f0c9d2e-7b1a-4c55-9e0d-2a6f1b8c4d10"],
    [avery, "nothing"],
  ]) {
    const told = await app.ask(who, "GET", `/api/forms/${id}`);
    assert.deepEqual([told.status, told.body], [404, NONE]);
  }
});

test("a form that is not a form is refused in a sentence", async () => {
  for (const sent of [
    { title: "", audience: "members", named: true },
    { title: "   ", audience: "members", named: true },
    { title: "x".repeat(201), audience: "members", named: true },
    { title: 7, audience: "members", named: true },
    { title: "Survey", audience: "everyone", named: true },
    { title: "Survey", named: true },
    ["Survey"],
    "Survey",
    null,
  ]) {
    const told = await app.ask(avery, "POST", "/api/forms", sent);
    assert.equal(told.status, 400, JSON.stringify(sent));
    assert.match(told.body.error, /\.$/);
  }
  assert.equal((await app.ask(avery, "POST", "/api/forms", { title: "x".repeat(200), audience: "members" })).status, 200);
});

test("a member can have 50 forms and no more", async () => {
  const kim = member("m50", "Kim Tran");
  const first = await make(kim);
  const now = new Date().toISOString();
  await app.db.batch(
    Array.from({ length: 49 }, (_, at) =>
      app.db
        .prepare(
          "INSERT INTO forms (id, owner_id, owner_name, title, audience, named, state, body, made, changed) VALUES (?, 'm50', 'Kim Tran', 'Seeded', 'members', 1, 'draft', ?, ?, ?)",
        )
        .bind(`seed-${at}`, JSON.stringify(first.body), now, now),
    ),
  );
  const told = await app.ask(kim, "POST", "/api/forms", { title: "One more", audience: "members", named: true });
  assert.equal(told.status, 409);
  assert.match(told.body.error, /50 forms/);
  // Another member's count is their own.
  assert.equal((await app.ask(riley, "POST", "/api/forms", { title: "Mine", audience: "members", named: true })).status, 200);
});
