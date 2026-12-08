// Writes a form's answers as a CSV file a spreadsheet opens cleanly.
// Plain JavaScript with no imports, so the screens and the tests share it.

const MARK = "﻿";
const END = "\r\n";

/** Text a person typed. A spreadsheet runs a cell that starts like a formula, so it gets a quote in front. */
function typed(text) {
  const kept = String(text ?? "");
  return /^[=+\-@\t\r]/.test(kept) ? `'${kept}` : kept;
}

/** One cell, quoted when it holds a comma, a quote or a line break (RFC 4180). */
function cell(text) {
  return /[",\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
}

/** The time in the reader's own time zone, as 2026-12-07 14:03. */
export function localTime(iso) {
  const at = new Date(iso);
  if (Number.isNaN(at.getTime())) return "";
  const two = (number) => String(number).padStart(2, "0");
  return `${at.getFullYear()}-${two(at.getMonth() + 1)}-${two(at.getDate())} ${two(at.getHours())}:${two(at.getMinutes())}`;
}

/** One question's answer in words, as the table shows it: a choice by its wording, Yes or No. */
export function answerText(question, answer) {
  if (answer === undefined || answer === null) return "";
  const wording = (id) => (question.choices ?? []).find((choice) => choice.id === id)?.label;
  switch (question.kind) {
    case "one":
      return wording(answer) ?? "";
    case "any": {
      const chosen = Array.isArray(answer) ? answer : [];
      // In the form's order, whatever order they were ticked in.
      return (question.choices ?? [])
        .filter((choice) => chosen.includes(choice.id))
        .map((choice) => choice.label)
        .join("; ");
    }
    case "yesno":
      return answer === true ? "Yes" : answer === false ? "No" : "";
    default:
      return String(answer);
  }
}

/** What one question's answer looks like in a cell of the file. */
function written(question, answer) {
  // A number the app checked itself is written as it is, a negative one included.
  const checked = (question.kind === "number" || question.kind === "scale") && typeof answer === "number" && Number.isFinite(answer);
  const text = answerText(question, answer);
  return checked || question.kind === "yesno" ? text : typed(text);
}

/** A form's questions in the order its columns go: the ones it has now, then the removed ones. */
export function columns(form) {
  const all = form.body?.questions ?? [];
  return [...all.filter((question) => !question.removed), ...all.filter((question) => question.removed)];
}
/** A column's heading: the question's wording, marked when the question was removed. */
export const heading = (question) => (question.removed ? `${question.label} (removed)` : question.label);

/** Oldest first where the answers carry a time; an anonymous form's answers stay as they came. */
export function inOrder(answers) {
  return answers
    .map((answer, place) => ({ answer, place }))
    .sort((a, b) => (a.answer.at && b.answer.at ? a.answer.at.localeCompare(b.answer.at) : 0) || a.place - b.place)
    .map((one) => one.answer);
}

/**
 * The whole file as text.
 * `form` is a form as the app's server sends it; `answers` are its answers.
 * `options.when` turns an answer's time into the cell's text (the reader's local time unless given).
 */
export function toCsv(form, answers, options = {}) {
  const when = options.when ?? localTime;
  const anonymous = form.audience === "members" && !form.named;
  const who = form.audience === "members" && Boolean(form.named);
  const questions = columns(form);

  const head = [
    ...(anonymous ? [] : ["When"]),
    ...(who ? ["Who"] : []),
    ...questions.map((question) => typed(heading(question))),
  ];
  const rows = inOrder(answers).map((answer) => [
    ...(anonymous ? [] : [answer.at ? when(answer.at) : ""]),
    ...(who ? [typed(answer.by?.name ?? "")] : []),
    ...questions.map((question) => written(question, (answer.answers ?? {})[question.id])),
  ]);
  return MARK + [head, ...rows].map((row) => row.map(cell).join(",") + END).join("");
}

/** A title in plain letters, for a file's name: "Fall info night!" is fall-info-night. */
export function plainName(title) {
  const plain = String(title ?? "")
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+/, "")
    .slice(0, 60)
    .replace(/-+$/, "");
  return plain || "form";
}

/** The file's name: the form's title in plain letters, then the day. */
export const csvName = (title, day) => `${plainName(title)}-answers-${day}.csv`;
