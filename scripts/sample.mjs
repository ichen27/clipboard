// Writes docs/sample/: a made-up form, made-up answers to it, and the CSV file Clipboard writes
// for them, so the file can be opened in a spreadsheet without running the app.
// Usage: node scripts/sample.mjs     (tests/sample.test.mjs checks the folder is up to date)
import { mkdir, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { csvName, toCsv } from "../app/parts/csv.js";

const FOLDER = join(dirname(fileURLToPath(import.meta.url)), "..", "docs", "sample");
const choice = (id, label, removed = false) => ({ id, label, removed });
const q = (id, kind, label, more = {}) => ({ id, kind, label, help: "", required: false, removed: false, ...more });

export const form = {
  id: "3f0c9d2e-7b1a-4c55-9e0d-2a6f1b8c4d10",
  title: "Fall retreat survey",
  audience: "members",
  named: true,
  state: "open",
  body: {
    description: "Two minutes, so we can book the cabin and the cars.",
    purpose: "",
    thanks: "Thanks. See you there.",
    questions: [
      q("name0001", "short", "What should we call you?", { required: true }),
      q("day00001", "one", "Which day suits you?", { choices: [choice("dayfri01", "Friday"), choice("daysat01", "Saturday"), choice("daysun01", "Sunday", true)] }),
      q("acts0001", "any", "Which activities?", { choices: [choice("acthike1", "Hiking"), choice("actcook1", "Cooking, together"), choice("actgame1", "Board games")] }),
      q("come0001", "yesno", "Are you coming?"),
      q("seats001", "number", "Seats in your car", { min: 0, max: 8 }),
      q("rate0001", "scale", "How was last year?", { top: 5, low: "Poor", high: "Great" }),
      q("leave001", "date", "When can you leave?"),
      q("mail0001", "email", "Where do we write to you?"),
      q("else0001", "long", "Anything else?", { help: "Allergies, rides, ideas." }),
      q("shirt001", "short", "T-shirt size", { removed: true }),
    ],
  },
};

const answer = (at, minute, name, answers) => ({
  id: `a000000${at}`,
  at: `2026-12-07T19:${String(minute).padStart(2, "0")}:00.000Z`,
  changed: null,
  by: { id: `member-${name.split(" ")[0].toLowerCase()}`, name },
  answers,
});
export const answers = [
  answer(1, 3, "Riley Reyes", { name0001: "Riley", day00001: "daysat01", acts0001: ["acthike1", "actgame1"], come0001: true, seats001: 3, rate0001: 4, leave001: "2026-12-18", mail0001: "riley@example.test", else0001: "No nuts, please.\nI can drive.", shirt001: "M" }),
  answer(2, 9, "Sam Okafor", { name0001: "Sam", day00001: "dayfri01", acts0001: ["actcook1"], come0001: true, seats001: 0, rate0001: 5, else0001: 'Call it "the cabin weekend", not a retreat.' }),
  answer(3, 14, "Émilie Ångström", { name0001: "Émilie", day00001: "daysun01", come0001: false, rate0001: 2, else0001: "=1+1" }),
  answer(4, 21, "Jordan Kim", { name0001: "Jordan", day00001: "daysat01", acts0001: ["acthike1", "actcook1", "actgame1"], come0001: true, seats001: 2, rate0001: 3, mail0001: "jordan@example.test", else0001: "+1 315 555 0100 is my number, if plans change" }),
  answer(5, 30, "Priya Nair", { name0001: "Priya 🎉", come0001: true, seats001: 4.5, leave001: "2026-12-19" }),
];

/** The time as the sample writes it: in UTC, so the file is the same wherever it is made. */
export const when = (iso) => iso.slice(0, 16).replace("T", " ");
export const fileName = csvName(form.title, "2026-12-07");
export const files = () => ({
  "form.json": JSON.stringify(form, null, 2) + "\n",
  "answers.json": JSON.stringify(answers, null, 2) + "\n",
  [fileName]: toCsv(form, answers, { when }),
});

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  await mkdir(FOLDER, { recursive: true });
  for (const [name, text] of Object.entries(files())) await writeFile(join(FOLDER, name), text);
  console.log(`Wrote ${Object.keys(files()).join(", ")} to docs/sample/.`);
}
