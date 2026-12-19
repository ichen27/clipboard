import assert from "node:assert/strict";
import { test } from "node:test";
import { summarize } from "../app/parts/summary.js";

const q = (id, kind, label, rest = {}) => ({ id, kind, label, help: "", required: false, removed: false, ...rest });
const choice = (id, label, removed = false) => ({ id, label, removed });
const QUESTIONS = [
  q("day001", "one", "Which day?", { choices: [choice("cfriaaa", "Friday"), choice("csataaa", "Saturday"), choice("csunaaa", "Sunday", true)] }),
  q("act001", "any", "Which activities?", { choices: [choice("chikeaa", "Hiking"), choice("ccookaa", "Cooking")] }),
  q("come01", "yesno", "Are you coming?"),
  q("rate01", "scale", "How was last year?", { top: 5 }),
  q("seats1", "number", "Seats in your car"),
  q("note01", "long", "Anything else?"),
  q("gone01", "short", "Old question", { removed: true }),
];
const form = { title: "Fall retreat survey", audience: "members", named: true, body: { questions: QUESTIONS } };
/** Twelve answers, a minute apart, the last one given latest. */
const TWELVE = Array.from({ length: 12 }, (_, at) => ({
  id: `a${at}`,
  at: `2026-12-07T10:${String(at).padStart(2, "0")}:00.000Z`,
  changed: null,
  by: { id: `m${at}`, name: `Member ${at}` },
  answers: {
    ...(at < 7 ? { day001: "cfriaaa" } : at < 10 ? { day001: "csataaa" } : at < 11 ? { day001: "csunaaa" } : {}),
    ...(at % 2 === 0 ? { act001: ["chikeaa", "ccookaa"] } : at % 3 === 0 ? { act001: ["ccookaa"] } : {}),
    ...(at < 9 ? { come01: at < 6 } : {}),
    ...(at < 10 ? { rate01: (at % 5) + 1 } : {}),
    ...(at < 4 ? { seats1: [0, 3, 4, 1.5][at] } : {}),
    ...(at >= 4 ? { note01: `Note ${at}` } : {}),
    gone01: "Before",
  },
}));

test("the summary counts, averages and lists what twelve people answered", () => {
  const told = summarize(form, TWELVE);
  assert.equal(told.count, 12);
  assert.equal(told.last, "2026-12-07T10:11:00.000Z");
  assert.deepEqual(told.questions.map((one) => [one.id, one.kind, one.label, one.answered]), [
    ["day001", "one", "Which day?", 11],
    ["act001", "any", "Which activities?", 8],
    ["come01", "yesno", "Are you coming?", 9],
    ["rate01", "scale", "How was last year?", 10],
    ["seats1", "number", "Seats in your car", 4],
    ["note01", "long", "Anything else?", 8],
  ]);
  const [day, act, come, rate, seats, note] = told.questions;
  // A removed choice is listed only because someone chose it.
  assert.deepEqual(day.counts, [
    { id: "cfriaaa", label: "Friday", count: 7 },
    { id: "csataaa", label: "Saturday", count: 3 },
    { id: "csunaaa", label: "Sunday", count: 1 },
  ]);
  assert.deepEqual(act.counts, [
    { id: "chikeaa", label: "Hiking", count: 6 },
    { id: "ccookaa", label: "Cooking", count: 8 },
  ]);
  assert.deepEqual(come.counts, [
    { id: "yes", label: "Yes", count: 6 },
    { id: "no", label: "No", count: 3 },
  ]);
  assert.deepEqual(rate.counts.map((one) => one.count), [2, 2, 2, 2, 2]);
  assert.deepEqual(rate.counts.map((one) => one.label), ["1", "2", "3", "4", "5"]);
  assert.equal(rate.average, 3);
  assert.deepEqual([seats.lowest, seats.average, seats.highest], [0, 2.125, 4]);
  assert.deepEqual(note.latest, ["Note 11", "Note 10", "Note 9", "Note 8", "Note 7"]);
});

test("a form with no answers has a summary of nothing", () => {
  const told = summarize(form, []);
  assert.deepEqual([told.count, told.last], [0, null]);
  const [day, , , rate, seats, note] = told.questions;
  assert.deepEqual(day.counts, [
    { id: "cfriaaa", label: "Friday", count: 0 },
    { id: "csataaa", label: "Saturday", count: 0 },
  ]);
  assert.deepEqual([rate.average, seats.lowest, seats.average, seats.highest], [null, null, null, null]);
  assert.deepEqual(note.latest, []);
});

test("an anonymous form's answers have no time, and its summary says no last time", () => {
  const anonymous = TWELVE.map((one) => ({ ...one, at: null, by: null }));
  const told = summarize({ ...form, named: false }, anonymous);
  assert.deepEqual([told.count, told.last], [12, null]);
  assert.equal(told.questions[5].latest.length, 5);
});

test("an answer that no longer fits its question is passed over, not counted wrongly", () => {
  const odd = [
    { id: "a", at: null, changed: null, by: null, answers: { day001: "cnever1", act001: "chikeaa", come01: "yes", rate01: 9, seats1: "four" } },
  ];
  const told = summarize(form, odd);
  const [day, act, come, rate, seats] = told.questions;
  assert.deepEqual(day.counts.map((one) => one.count), [0, 0]);
  assert.deepEqual(act.counts.map((one) => one.count), [0, 0]);
  assert.deepEqual(come.counts.map((one) => one.count), [0, 0]);
  assert.deepEqual(rate.counts.map((one) => one.count), [0, 0, 0, 0, 0]);
  assert.equal(rate.outside, 1, "an old out-of-range rating is flagged for the owner");
  assert.equal(seats.highest, null);
});
