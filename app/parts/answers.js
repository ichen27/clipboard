// Reading every answer to a form, and handing the person a file.
import { readAnswers } from "./api.js";
import { csvName, toCsv } from "./csv.js";

/** Every answer to a form, a page at a time. `onProgress` is told how many are in so far. */
export async function loadAnswers(id, onProgress) {
  const all = [];
  let after = "";
  for (;;) {
    const page = await readAnswers(id, after);
    all.push(...page.answers);
    onProgress?.(all.length);
    if (!page.next) return all;
    after = page.next;
  }
}

/** Saves a file from the browser, by its name. `content` is text or a Blob. */
export function saveFile(name, type, content) {
  const address = URL.createObjectURL(content instanceof Blob ? content : new Blob([content], { type }));
  const link = document.createElement("a");
  link.href = address;
  link.download = name;
  document.body.append(link);
  link.click();
  link.remove();
  // Long enough for the browser to have started the download.
  setTimeout(() => URL.revokeObjectURL(address), 10_000);
}

/** Today in the person's own time zone, as 2026-12-07. */
export function today() {
  const now = new Date();
  const two = (number) => String(number).padStart(2, "0");
  return `${now.getFullYear()}-${two(now.getMonth() + 1)}-${two(now.getDate())}`;
}

/** Saves a form's answers as a CSV file. Reads them first unless they are given. */
export async function downloadCsv(form, answers) {
  const rows = answers ?? (await loadAnswers(form.id));
  saveFile(csvName(form.title, today()), "text/csv;charset=utf-8", toCsv(form, rows));
}
