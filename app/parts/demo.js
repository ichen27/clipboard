// The demo: a made-up form and made-up answers to it, kept only in the browser. Everyone here is
// made up, with example.com addresses. Nothing in it is ever sent to Slice OS.
// Tested in tests/demo.test.mjs, which also holds checkDemo to the server's own checks.

const choice = (id, label) => ({ id, label, removed: false });
const q = (id, kind, label, more = {}) => ({ id, kind, label, help: "", required: false, removed: false, ...more });

/** The form, as the answers screen and the fill screen are given one. */
export const DEMO_FORM = {
  id: "demo",
  title: "Spring retreat sign-up",
  audience: "members",
  named: true,
  state: "open",
  owner: { name: "Maya Chen" },
  body: {
    description: "Two minutes, so we can book the cabin and sort out the cars.",
    purpose: "Maya Chen, the events chair, uses this to book rooms and plan rides. Only she and her helpers see the answers.",
    thanks: "Thanks. See you at the lake.",
    questions: [
      q("name00", "short", "What should we call you?", { required: true }),
      q("night0", "one", "Which night can you come?", { required: true, choices: [choice("nfri00", "Friday"), choice("nsat00", "Saturday"), choice("nboth0", "Both nights")] }),
      q("acts00", "any", "What would you like to do?", { choices: [choice("ahike0", "Hiking"), choice("acook0", "Cooking together"), choice("agame0", "Board games"), choice("acanoe", "Canoeing")] }),
      q("drive0", "yesno", "Can you drive?"),
      q("seats0", "number", "Seats in your car, besides yours", { help: "Only if you can drive.", min: 0, max: 7 }),
      q("last00", "scale", "How was last year's retreat?", { top: 5, low: "Not great", high: "Loved it" }),
      q("leave0", "date", "When can you leave campus?"),
      q("mail00", "email", "Where should we send the packing list?"),
      q("note00", "long", "Anything we should know?", { help: "Allergies, rides, ideas." }),
    ],
  },
};

const two = (number) => String(number).padStart(2, "0");
/** A day counted from `day` (a Date), as 2026-12-31 in the person's own time zone. */
const dayFrom = (day, count) => {
  const date = new Date(day.getFullYear(), day.getMonth(), day.getDate() + count);
  return `${date.getFullYear()}-${two(date.getMonth() + 1)}-${two(date.getDate())}`;
};

// [name, hours before now, answers by question ID, with the leaving day counted from today]
const PEOPLE = [
  ["Jordan Ellis", 70, { name00: "Jordan", night0: "nboth0", acts00: ["ahike0", "acanoe"], drive0: true, seats0: 3, last00: 5, leave0: 11, mail00: "jordan.ellis@example.com" }],
  ["Priya Nair", 66, { name00: "Priya", night0: "nboth0", acts00: ["acook0", "agame0"], drive0: false, last00: 4, leave0: 11, mail00: "priya.nair@example.com", note00: "Vegetarian, and no nuts, please." }],
  ["Theo Grant", 52, { name00: "Theo", night0: "nsat00", acts00: ["ahike0"], drive0: true, seats0: 4, last00: 3, leave0: 12, mail00: "theo.grant@example.com", note00: "I can pick people up from the north dorms." }],
  ["Sam Okafor", 49, { name00: "Sam", night0: "nboth0", acts00: ["agame0", "acanoe"], drive0: false, last00: 5, leave0: 11 }],
  ["Riley Brooks", 30, { name00: "Riley", night0: "nfri00", acts00: ["acook0"], drive0: false, last00: 4, mail00: "riley.brooks@example.com" }],
  ["Nina Alvarez", 27, { name00: "Nina", night0: "nboth0", acts00: ["ahike0", "acook0", "acanoe"], drive0: true, seats0: 2, last00: 5, leave0: 11, mail00: "nina.alvarez@example.com" }],
  ["Marcus Bell", 20, { name00: "Marcus", night0: "nsat00", acts00: ["agame0"], drive0: false, last00: 2, leave0: 12, note00: "Last year the cabin was cold. Bring blankets?" }],
  ["Lena Park", 9, { name00: "Lena", night0: "nboth0", acts00: ["ahike0", "agame0"], drive0: true, seats0: 4, last00: 4, leave0: 11, mail00: "lena.park@example.com" }],
  ["Omar Siddiqui", 5, { name00: "Omar", night0: "nfri00", acts00: ["acanoe"], drive0: false, leave0: 11, mail00: "omar.siddiqui@example.com", note00: "First retreat. Allergic to nuts." }],
  ["Hana Kim", 2, { name00: "Hana", night0: "nboth0", acts00: ["acook0", "agame0"], drive0: false, last00: 5, leave0: 11 }],
];

/** The made-up answers, as the server gives them to the form's owner, with times counted back from `now`. */
export function demoAnswers(now = new Date()) {
  return PEOPLE.map(([name, hours, answers], at) => ({
    id: `demo${two(at + 1)}`,
    at: new Date(now.getTime() - hours * 60 * 60 * 1000).toISOString(),
    changed: null,
    by: { id: `demo-${name.split(" ")[0].toLowerCase()}`, name },
    answers: { ...answers, ...(answers.leave0 === undefined ? {} : { leave0: dayFrom(now, answers.leave0) }) },
  }));
}

// ---- Checking an answer, as checkAnswers in server.ts does ----

const DAY = /^(\d{4})-(\d{2})-(\d{2})$/;
function isDay(text) {
  const parts = DAY.exec(text);
  if (!parts) return false;
  const [year, month, day] = [Number(parts[1]), Number(parts[2]), Number(parts[3])];
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
}
const MOST = { short: 500, long: 5000 };

function checkAnswer(question, value) {
  const offered = (id) => (question.choices ?? []).some((one) => one.id === id && !one.removed);
  switch (question.kind) {
    case "short":
    case "long": {
      if (typeof value !== "string") return { problem: "That is not an answer to this question." };
      const text = value.trim();
      const most = MOST[question.kind];
      return text.length > most ? { problem: `Keep this to ${most.toLocaleString("en-US")} characters.` } : { keep: text };
    }
    case "email": {
      const text = typeof value === "string" ? value.trim() : "";
      return typeof value === "string" && text.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(text) ? { keep: text } : { problem: typeof value === "string" ? "Write an email address." : "That is not an answer to this question." };
    }
    case "date":
      return typeof value === "string" && isDay(value) ? { keep: value } : { problem: "Write a date." };
    case "yesno":
      return typeof value === "boolean" ? { keep: value } : { problem: "Choose yes or no." };
    case "one":
      return offered(value) ? { keep: value } : { problem: "Choose one of the choices." };
    case "any":
      return Array.isArray(value) && value.every(offered) ? { keep: [...new Set(value)] } : { problem: "Choose one of the choices." };
    case "number": {
      if (typeof value !== "number" || !Number.isFinite(value)) return { problem: "Write a number." };
      const { min = null, max = null } = question;
      if ((min !== null && value < min) || (max !== null && value > max))
        return { problem: min !== null && max !== null ? `Write a number from ${min} to ${max}.` : min !== null ? `Write a number of ${min} or more.` : `Write a number of ${max} or less.` };
      return { keep: value };
    }
    case "scale": {
      const top = question.top ?? 5;
      return typeof value === "number" && Number.isInteger(value) && value >= 1 && value <= top ? { keep: value } : { problem: `Choose a number from 1 to ${top}.` };
    }
  }
  return { problem: "That is not an answer to this question." };
}
const isEmpty = (value) => value === undefined || value === null || (typeof value === "string" && value.trim() === "") || (Array.isArray(value) && value.length === 0);

/** The answers as the server would keep them, or every problem with them at once, as checkAnswers in server.ts. */
export function checkDemo(questions, sent) {
  const answers = {};
  const problems = [];
  for (const question of questions.filter((one) => !one.removed)) {
    const value = sent[question.id];
    if (isEmpty(value)) {
      if (question.required) problems.push({ question: question.id, message: "Answer this question." });
      continue;
    }
    const { keep, problem } = checkAnswer(question, value);
    if (problem) problems.push({ question: question.id, message: problem });
    else if (keep !== undefined && !isEmpty(keep)) answers[question.id] = keep;
    else if (question.required) problems.push({ question: question.id, message: "Answer this question." });
  }
  return problems.length > 0 ? { problems } : { answers };
}
