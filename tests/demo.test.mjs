// The demo's made-up form and answers, held to the server's own rules, its check of an answer
// held to the server's, and the "Try this" steps held to what the summary and table show.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { after, before, test } from "node:test";
import { member, startApp } from "./helpers/app.mjs";
import { DEMO_FORM, checkDemo, demoAnswers } from "../app/parts/demo.js";
import { answerText, columns } from "../app/parts/csv.js";
import { summarize } from "../app/parts/summary.js";

const maya = member("demo-maya", "Maya Chen");
const answers = demoAnswers(new Date("2026-12-08T15:00:00.000Z"));
const questions = DEMO_FORM.body.questions;

let app;
let id;
before(async () => {
  app = await startApp();
  id = (await app.ask(maya, "POST", "/api/forms", { title: DEMO_FORM.title, audience: DEMO_FORM.audience, named: DEMO_FORM.named })).body.form.id;
  const saved = await app.ask(maya, "PUT", `/api/forms/${id}`, { title: DEMO_FORM.title, body: DEMO_FORM.body });
  assert.equal(saved.status, 200, JSON.stringify(saved.body));
  await app.ask(maya, "POST", `/api/forms/${id}/state`, { state: "open" });
});
after(() => app.close());

test("the server takes the demo's form, and keeps every demo answer exactly as the demo shows it", async () => {
  for (const answer of answers) {
    const sent = await app.ask(member(answer.by.id, answer.by.name), "POST", `/api/fill/${id}`, { answers: answer.answers });
    assert.deepEqual(sent.body, { sent: true }, answer.by.name);
  }
  const kept = (await app.ask(maya, "GET", `/api/forms/${id}/answers`)).body.answers;
  const byName = (list) => Object.fromEntries(list.map((one) => [one.by.name, one.answers]));
  assert.deepEqual(byName(kept), byName(answers));
});

test("the demo checks an answer as the server does, problem for problem", async () => {
  const riley = member("demo-riley-2", "Riley Two");
  const tries = [
    {},
    { name00: "Riley" },
    { name00: "  ", night0: "nfri00" },
    { name00: "Riley", night0: "nobody" },
    { name00: "Riley", night0: "nfri00", acts00: ["ahike0", "nope00"] },
    { name00: "Riley", night0: "nfri00", seats0: 9, last00: 6, leave0: "2027-02-30", mail00: "riley at example" },
    { name00: "Riley", night0: "nfri00", seats0: -1, last00: 2.5, drive0: "yes" },
    { name00: "x".repeat(501), night0: "nsat00", note00: "y".repeat(5001) },
    { name00: "Riley", night0: "nboth0", acts00: ["acook0", "acook0"], seats0: 0, mail00: " riley@example.com " },
  ];
  for (const sent of tries) {
    const server = (await app.ask(riley, "POST", `/api/fill/${id}`, { answers: sent })).body;
    const demo = checkDemo(questions, sent);
    if (server.sent) {
      assert.ok(demo.answers, JSON.stringify(sent));
      const kept = (await app.ask(maya, "GET", `/api/forms/${id}/answers`)).body.answers.find((one) => one.by.name === "Riley Two");
      assert.deepEqual(demo.answers, kept.answers);
    } else assert.deepEqual(demo.problems, server.problems, JSON.stringify(sent));
  }
});

test("nothing in the demo can reach a real person", () => {
  for (const answer of answers) {
    if (answer.answers.mail00) assert.match(answer.answers.mail00, /^[a-z.]+@example\.com$/);
    assert.match(answer.by.id, /^demo-/);
  }
});

test("the Try this steps: the most chosen night, the drivers' seats, and who said nuts", () => {
  const told = summarize({ ...DEMO_FORM, answers: answers.length }, answers);
  assert.equal(told.count, 10);
  const nights = told.questions.find((one) => one.id === "night0").counts;
  const top = [...nights].sort((a, b) => b.count - a.count)[0];
  assert.deepEqual([top.label, top.count], ["Both nights", 6]);
  const drivers = answers.filter((one) => one.answers.drive0);
  assert.deepEqual([drivers.length, drivers.reduce((sum, one) => sum + (one.answers.seats0 ?? 0), 0)], [4, 13]);
  const cols = columns(DEMO_FORM);
  const nuts = answers.filter((one) => cols.some((question) => answerText(question, one.answers[question.id]).toLowerCase().includes("nuts")));
  assert.deepEqual(nuts.map((one) => one.by.name), ["Priya Nair", "Omar Siddiqui"]);
  // Leaving the name empty is what the form says is missing.
  assert.deepEqual(checkDemo(questions, { night0: "nfri00" }).problems, [{ question: "name00", message: "Answer this question." }]);
});

test("the demo is a section of the app", async () => {
  const app = JSON.parse(await readFile(new URL("../app/app.json", import.meta.url), "utf8"));
  assert.ok(app.sections.some((each) => each.screen === "demo"));
  assert.ok(app.sections.length <= 5);
});
