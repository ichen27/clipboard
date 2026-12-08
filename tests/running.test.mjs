import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { manager, member, startApp } from "./helpers/app.mjs";

const avery = member("m1", "Avery Alder");
const riley = member("m2", "Riley Reyes");
const sam = member("m3", "Sam Okafor");
const jo = manager("m7", "Jo Lindqvist");
const NONE = { error: "There is no form here." };

let app;
before(async () => {
  app = await startApp();
});
after(() => app.close());

const q = (id, kind, rest = {}) => ({ id, kind, label: `Question ${id}`, help: "", required: false, removed: false, ...rest });
const body = (questions, rest = {}) => ({ description: "", purpose: "", thanks: "", questions, ...rest });
const make = async (who = avery, sent = {}) =>
  (await app.ask(who, "POST", "/api/forms", { title: "Fall retreat survey", audience: "members", named: true, ...sent })).body.form;
const save = (form, questions, rest, who = avery) =>
  app.ask(who, "PUT", `/api/forms/${form.id}`, { title: form.title, body: body(questions, rest) });
const state = (form, to, who = avery) => app.ask(who, "POST", `/api/forms/${form.id}/state`, { state: to });
const ready = async (who = avery, sent = {}) => {
  const form = await make(who, sent);
  await save(form, [q("short1", "short")], { purpose: "We use your answers to plan the retreat." }, who);
  return form;
};

test("a form opens, closes, opens again and goes back to a draft", async () => {
  const form = await ready();
  for (const to of ["open", "closed", "open", "draft"]) {
    const told = await state(form, to);
    assert.deepEqual([told.status, told.body.form.state], [200, to]);
  }
  assert.equal((await state(form, "archived")).status, 400);
  assert.equal((await app.ask(avery, "POST", `/api/forms/${form.id}/state`, null)).status, 400);
});

test("a form with no questions cannot open", async () => {
  const form = await make();
  const told = await state(form, "open");
  assert.deepEqual([told.status, told.body], [409, { error: "Add a question before opening this form." }]);
  await save(form, [q("short1", "short", { removed: true })]);
  assert.equal((await state(form, "open")).status, 409);
});

test("a form for anyone cannot open until it says what happens to the answers", async () => {
  const form = await make(avery, { audience: "anyone" });
  await save(form, [q("short1", "short")]);
  const told = await state(form, "open");
  assert.deepEqual([told.status, told.body], [409, { error: "Write what happens to the answers before opening this form." }]);
  await save(form, [q("short1", "short")], { purpose: "We email you the details of info night." });
  assert.equal((await state(form, "open")).status, 200);
  // A members' form needs no such sentence.
  const members = await make();
  await save(members, [q("short1", "short")]);
  assert.equal((await state(members, "open")).status, 200);
});

test("a form for anyone cannot ask for a password", async () => {
  for (const label of ["Your password", "Slice PASSCODE", "pass word? no: Password1"]) {
    const form = await make(avery, { audience: "anyone" });
    await save(form, [q("short1", "short"), q("short2", "short", { label })], { purpose: "To sign you up." });
    const told = await state(form, "open");
    assert.equal(told.status, 409, label);
    assert.equal(told.body.error, "A form for anyone cannot ask for a password. Change question 2.");
  }
  // Members are signed in to Slice already; the tripwire is for pages anyone can open.
  const members = await make();
  await save(members, [q("short1", "short", { label: "Wi-Fi password at the venue" })]);
  assert.equal((await state(members, "open")).status, 200);
});

test("an open form cannot be saved into something that could not have opened", async () => {
  const form = await ready(avery, { audience: "anyone" });
  await state(form, "open");
  assert.equal((await save(form, [q("short1", "short")], { purpose: "" })).status, 409);
  assert.equal((await save(form, [], { purpose: "To sign you up." })).status, 409);
  assert.equal((await save(form, [q("short1", "short", { label: "Password" })], { purpose: "To sign you up." })).status, 409);
  assert.equal((await save(form, [q("short1", "short", { label: "Name" })], { purpose: "To sign you up." })).status, 200);
});

test("a helper can change the form and its state, and cannot name helpers or delete it", async () => {
  const form = await ready();
  const named = await app.ask(avery, "PUT", `/api/forms/${form.id}/helpers`, {
    helpers: [{ id: "m2", name: "Riley Reyes" }, { id: "m2", name: "Riley Reyes" }, { id: "m1", name: "Avery Alder" }],
  });
  assert.equal(named.status, 200);
  assert.deepEqual(named.body.form.helpers, [{ id: "m2", name: "Riley Reyes" }]);

  const hers = await app.ask(riley, "GET", `/api/forms/${form.id}`);
  assert.deepEqual([hers.status, hers.body.form.role], [200, "helper"]);
  assert.deepEqual((await app.ask(riley, "GET", "/api/forms")).body.forms.map(({ id, role }) => ({ id, role })), [
    { id: form.id, role: "helper" },
  ]);
  assert.equal((await save(form, [q("short1", "short"), q("long01", "long")], {}, riley)).status, 200);
  assert.equal((await state(form, "open", riley)).status, 200);

  const refused = { error: "Only the form's owner can do that." };
  const helpers = await app.ask(riley, "PUT", `/api/forms/${form.id}/helpers`, { helpers: [{ id: "m3", name: "Sam Okafor" }] });
  assert.deepEqual([helpers.status, helpers.body], [403, refused]);
  const deleted = await app.ask(riley, "DELETE", `/api/forms/${form.id}`);
  assert.deepEqual([deleted.status, deleted.body], [403, refused]);
  // Someone with no part in the form is told nothing about it.
  const stranger = await app.ask(sam, "PUT", `/api/forms/${form.id}/helpers`, { helpers: [] });
  assert.deepEqual([stranger.status, stranger.body], [404, NONE]);
  assert.deepEqual((await app.ask(sam, "DELETE", `/api/forms/${form.id}`)).body, NONE);
  assert.deepEqual((await state(form, "closed", sam)).body, NONE);
});

test("a helper who is removed has no part in the form at once", async () => {
  const form = await ready();
  await app.ask(avery, "PUT", `/api/forms/${form.id}/helpers`, { helpers: [{ id: "m2", name: "Riley Reyes" }] });
  assert.equal((await app.ask(riley, "GET", `/api/forms/${form.id}`)).status, 200);
  await app.ask(avery, "PUT", `/api/forms/${form.id}/helpers`, { helpers: [] });
  const told = await app.ask(riley, "GET", `/api/forms/${form.id}`);
  assert.deepEqual([told.status, told.body], [404, NONE]);
  assert.equal((await save(form, [q("short1", "short")], {}, riley)).status, 404);
});

test("helpers are a list of up to 20 members, each with an ID and a name", async () => {
  const form = await ready();
  const put = (helpers) => app.ask(avery, "PUT", `/api/forms/${form.id}/helpers`, { helpers });
  const people = (n) => Array.from({ length: n }, (_, at) => ({ id: `h${at}`, name: `Helper ${at}` }));
  assert.equal((await put(people(20))).status, 200);
  assert.equal((await put(people(21))).status, 400);
  assert.equal((await put([{ id: "m2" }])).status, 400);
  assert.equal((await put([{ id: "", name: "Riley Reyes" }])).status, 400);
  assert.equal((await put("m2")).status, 400);
  assert.equal((await app.ask(avery, "PUT", `/api/forms/${form.id}/helpers`, null)).status, 400);
});

test("deleting a form deletes everything kept for it", async () => {
  const form = await ready();
  const other = await ready();
  await app.ask(avery, "PUT", `/api/forms/${form.id}/helpers`, { helpers: [{ id: "m2", name: "Riley Reyes" }] });
  for (const id of [form.id, other.id])
    await app.db.batch([
      app.db.prepare("INSERT INTO answers (id, form_id, body) VALUES (?, ?, '{}')").bind(`a-${id}`, id),
      app.db.prepare("INSERT INTO answered (form_id, member_id) VALUES (?, 'm3')").bind(id),
    ]);
  const told = await app.ask(avery, "DELETE", `/api/forms/${form.id}`);
  assert.deepEqual([told.status, told.body], [200, { deleted: true }]);
  const left = async (table, column, id) =>
    (await app.db.prepare(`SELECT COUNT(*) AS n FROM ${table} WHERE ${column} = ?`).bind(id).first()).n;
  for (const [table, column] of [["forms", "id"], ["helpers", "form_id"], ["answers", "form_id"], ["answered", "form_id"]])
    assert.equal(await left(table, column, form.id), 0, table);
  // Another form's rows are untouched.
  assert.equal(await left("answers", "form_id", other.id), 1);
  assert.equal(await left("answered", "form_id", other.id), 1);
  assert.deepEqual((await app.ask(avery, "GET", `/api/forms/${form.id}`)).body, NONE);
});

test("the list of every form is for the people who run the app", async () => {
  const form = await ready(sam);
  for (const [method, path] of [["GET", "/api/all"], ["POST", `/api/all/${form.id}/close`], ["DELETE", `/api/all/${form.id}`]]) {
    const told = await app.ask(avery, method, path);
    assert.deepEqual([told.status, told.body], [403, { error: "This is for the people who run the app." }]);
  }
  assert.equal((await app.ask(sam, "GET", `/api/forms/${form.id}`)).status, 200);
});

test("the people who run the app see every form, can close or delete one, and are shown no answers", async () => {
  const form = await ready(sam, { title: "Sam's survey" });
  await state(form, "open", sam);
  const all = await app.ask(jo, "GET", "/api/all");
  assert.equal(all.status, 200);
  const listed = all.body.forms.find((one) => one.id === form.id);
  assert.deepEqual(listed, {
    id: form.id,
    title: "Sam's survey",
    owner: { id: "m3", name: "Sam Okafor" },
    audience: "members",
    named: true,
    state: "open",
    answers: 0,
    changed: listed.changed,
  });
  // Running the app is no part in a form.
  const read = await app.ask(jo, "GET", `/api/forms/${form.id}`);
  assert.deepEqual([read.status, read.body], [404, NONE]);
  assert.equal((await app.ask(jo, "GET", "/api/forms")).body.forms.length, 0);

  const closed = await app.ask(jo, "POST", `/api/all/${form.id}/close`);
  assert.deepEqual([closed.status, closed.body], [200, { closed: true }]);
  assert.equal((await app.ask(sam, "GET", `/api/forms/${form.id}`)).body.form.state, "closed");
  const deleted = await app.ask(jo, "DELETE", `/api/all/${form.id}`);
  assert.deepEqual([deleted.status, deleted.body], [200, { deleted: true }]);
  assert.deepEqual((await app.ask(sam, "GET", `/api/forms/${form.id}`)).body, NONE);
  assert.deepEqual((await app.ask(jo, "DELETE", "/api/all/nothing")).body, NONE);
  assert.deepEqual((await app.ask(jo, "POST", "/api/all/nothing/close")).body, NONE);
});
