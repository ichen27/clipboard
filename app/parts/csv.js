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
function localTime(iso) {
  const at = new Date(iso);
  if (Number.isNaN(at.getTime())) return "";
  const two = (number) => String(number).padStart(2, "0");
  return `${at.getFullYear()}-${two(at.getMonth() + 1)}-${two(at.getDate())} ${two(at.getHours())}:${two(at.getMinutes())}`;
}

/** What one question's answer looks like in a cell. */
function written(question, answer) {
  if (answer === undefined || answer === null) return "";
  const wording = (id) => (question.choices ?? []).find((choice) => choice.id === id)?.label;
  switch (question.kind) {
    case "one":
      return typed(wording(answer) ?? "");
    case "any": {
      const chosen = Array.isArray(answer) ? answer : [];
      // In the form's order, whatever order they were ticked in.
      const labels = (question.choices ?? []).filter((choice) => chosen.includes(choice.id)).map((choice) => choice.label);
      return typed(labels.join("; "));
    }
    case "yesno":
      return answer === true ? "Yes" : answer === false ? "No" : "";
    case "number":
    case "scale":
      return typeof answer === "number" && Number.isFinite(answer) ? String(answer) : typed(answer);
    default:
      return typed(answer);
  }
}

/** Oldest first where the answers carry a time; an anonymous form's answers stay as they came. */
function inOrder(answers) {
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
  const all = form.body?.questions ?? [];
  const questions = [...all.filter((question) => !question.removed), ...all.filter((question) => question.removed)];

  const head = [
    ...(anonymous ? [] : ["When"]),
    ...(who ? ["Who"] : []),
    ...questions.map((question) => typed(question.removed ? `${question.label} (removed)` : question.label)),
  ];
  const rows = inOrder(answers).map((answer) => [
    ...(anonymous ? [] : [answer.at ? when(answer.at) : ""]),
    ...(who ? [typed(answer.by?.name ?? "")] : []),
    ...questions.map((question) => written(question, (answer.answers ?? {})[question.id])),
  ]);
  return MARK + [head, ...rows].map((row) => row.map(cell).join(",") + END).join("");
}

/** The file's name: the form's title in plain letters, then the day. */
export function csvName(title, day) {
  const plain = String(title ?? "")
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+/, "")
    .slice(0, 60)
    .replace(/-+$/, "");
  return `${plain || "form"}-answers-${day}.csv`;
}
