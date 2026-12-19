// Clipboard's server code: every table and every address under /api/.
//
// The app keeps tables of its own and not the kit's lists, because a form's owner must read
// answers that other people added, which a list's rules cannot say. So nothing here is checked
// by Slice OS on the app's behalf: EVERY route decides for itself who is asking, with `roleOn`
// for a form's owner and helpers, `me.manager` for the people who run the app, and `outside`
// for people outside Slice. Slice OS says who is asking; nothing from the page is trusted.
import { refuse, serve } from "@slice/server";

// ---- What is kept ---------------------------------------------------------------------------

type Me = { id: string; name: string; manager: boolean; powers: string[] };
type Statement = {
  bind(...values: unknown[]): Statement;
  first<T>(): Promise<T | null>;
  all<T>(): Promise<{ results: T[] }>;
  run(): Promise<unknown>;
};
type Database = { prepare(sql: string): Statement; batch(statements: Statement[]): Promise<unknown> };
type Asked = {
  me: Me;
  outside: boolean;
  db: Database;
  params: Record<string, string>;
  body: unknown;
  url: URL;
};

type Kind = "short" | "long" | "one" | "any" | "yesno" | "number" | "scale" | "date" | "email";
type Choice = { id: string; label: string; removed: boolean };
type Question = {
  /** Made in the browser and never reused on the form: answers are kept by it. */
  id: string;
  kind: Kind;
  label: string;
  help: string;
  required: boolean;
  /** Taken off the form, but kept because answers were given to it. */
  removed: boolean;
  choices?: Choice[];
  min?: number | null;
  max?: number | null;
  top?: 5 | 10;
  low?: string;
  high?: string;
};
type Body = { description: string; purpose: string; thanks: string; questions: Question[] };
type FormRow = {
  id: string;
  owner_id: string;
  owner_name: string;
  title: string;
  audience: "members" | "anyone";
  named: number;
  state: "draft" | "open" | "closed";
  body: string;
  made: string;
  changed: string;
};

const MOST = {
  /** One answer, as the JSON it is kept as. Slice OS takes at most 64 KB from an outsider. */
  answerBytes: 32 * 1024,
  /** Answers one form takes. */
  answers: 5000,
  /** Answers in one page for the form's owner, and about how much text of theirs. */
  page: 500,
  pageBytes: 500 * 1024,
  short: 500,
  long: 5000,
  title: 200,
  forms: 50,
  /** Questions on a form, and questions kept in all, the removed ones included. */
  questions: 50,
  kept: 100,
  label: 200,
  help: 500,
  choices: 30,
  choicesKept: 60,
  choice: 100,
  description: 2000,
  line: 300,
  end: 40,
  helpers: 20,
};
const KINDS: readonly Kind[] = ["short", "long", "one", "any", "yesno", "number", "scale", "date", "email"];
/** An ID a question or a choice is kept by. It is a key in every answer, so it is kept plain. */
const ID = /^[a-z0-9]{6,12}$/;
const NONE = "There is no form here.";
const NOT_OPEN = "This form is not open yet.";
const CLOSED = "This form is closed.";
const ALREADY = "You have already answered this form.";
const FULL = "This form has all the answers it can take.";
const CHANGED = "This form has changed. Load the page again.";
const THANKS = "Thank you. Your answer was sent.";

// No table has a row ID, so none keeps the order its rows arrived in. On an anonymous form that
// order would link a member's note in `answered` to their answer in `answers`.
const TABLES = [
  `CREATE TABLE IF NOT EXISTS forms (
     id TEXT PRIMARY KEY, owner_id TEXT NOT NULL, owner_name TEXT NOT NULL, title TEXT NOT NULL,
     audience TEXT NOT NULL, named INTEGER NOT NULL, state TEXT NOT NULL, body TEXT NOT NULL,
     made TEXT NOT NULL, changed TEXT NOT NULL) WITHOUT ROWID`,
  `CREATE INDEX IF NOT EXISTS forms_owner ON forms (owner_id)`,
  `CREATE TABLE IF NOT EXISTS helpers (
     form_id TEXT NOT NULL, member_id TEXT NOT NULL, member_name TEXT NOT NULL,
     PRIMARY KEY (form_id, member_id)) WITHOUT ROWID`,
  `CREATE INDEX IF NOT EXISTS helpers_member ON helpers (member_id)`,
  `CREATE TABLE IF NOT EXISTS answers (
     id TEXT PRIMARY KEY, form_id TEXT NOT NULL, member_id TEXT, member_name TEXT,
     at TEXT, changed TEXT, body TEXT NOT NULL) WITHOUT ROWID`,
  `CREATE INDEX IF NOT EXISTS answers_form ON answers (form_id, id)`,
  `CREATE UNIQUE INDEX IF NOT EXISTS answers_member ON answers (form_id, member_id) WHERE member_id IS NOT NULL`,
  `CREATE TABLE IF NOT EXISTS answered (
     form_id TEXT NOT NULL, member_id TEXT NOT NULL,
     PRIMARY KEY (form_id, member_id)) WITHOUT ROWID`,
];

const made = new WeakSet<object>();
/** Makes the tables the first time this instance is handed a database. */
async function ready(db: Database) {
  if (made.has(db)) return;
  await db.batch(TABLES.map((sql) => db.prepare(sql)));
  made.add(db);
}

// ---- Small checks ---------------------------------------------------------------------------

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

/** What was sent, as an object, or a refusal. */
function sentObject(body: unknown): Record<string, unknown> {
  if (!isObject(body)) throw refuse(400, "Send the form as JSON.");
  return body;
}

/** Text of 1 to `most` characters once trimmed, or a refusal in `sentence`. */
function needText(value: unknown, most: number, sentence: string): string {
  if (typeof value !== "string") throw refuse(400, sentence);
  const text = value.trim();
  if (text.length < 1 || text.length > most) throw refuse(400, sentence);
  return text;
}

const now = () => new Date().toISOString();

/** Text of up to `most` characters once trimmed; nothing sent is no text. */
function someText(value: unknown, most: number, sentence: string): string {
  if (value === undefined || value === null) return "";
  if (typeof value !== "string") throw refuse(400, sentence);
  const text = value.trim();
  if (text.length > most) throw refuse(400, sentence);
  return text;
}

// ---- A form's questions ---------------------------------------------------------------------

/** One question as it is kept: only what its kind has, whatever else was sent. */
function checkQuestion(sent: unknown, at: number): Question {
  const where = `Question ${at}: `;
  const no = (sentence: string) => refuse(400, where + sentence);
  if (!isObject(sent)) throw no("it is not a question.");
  if (typeof sent.id !== "string" || !ID.test(sent.id)) throw no("its ID is not one a form can keep.");
  if (!KINDS.includes(sent.kind as Kind)) throw no("choose a kind of question.");
  const question: Question = {
    id: sent.id,
    kind: sent.kind as Kind,
    label: needText(sent.label, MOST.label, `${where}write the question, in up to ${MOST.label} characters.`),
    help: someText(sent.help, MOST.help, `${where}keep the help to ${MOST.help} characters.`),
    required: sent.required === true,
    removed: sent.removed === true,
  };
  if (question.kind === "one" || question.kind === "any") {
    if (!Array.isArray(sent.choices)) throw no("write at least two choices.");
    if (sent.choices.length > MOST.choicesKept) throw no(`a question can have up to ${MOST.choices} choices.`);
    const seen = new Set<string>();
    question.choices = sent.choices.map((choice: unknown) => {
      if (!isObject(choice) || typeof choice.id !== "string" || !ID.test(choice.id) || seen.has(choice.id))
        throw no("one of its choices cannot be kept.");
      seen.add(choice.id);
      return {
        id: choice.id,
        label: needText(choice.label, MOST.choice, `${where}write each choice, in up to ${MOST.choice} characters.`),
        removed: choice.removed === true,
      };
    });
    const offered = question.choices.filter((choice) => !choice.removed).length;
    if (!question.removed && offered < 2) throw no("write at least two choices.");
    if (offered > MOST.choices) throw no(`a question can have up to ${MOST.choices} choices.`);
  }
  if (question.kind === "number") {
    const bound = (value: unknown) => {
      if (value === undefined || value === null) return null;
      if (typeof value !== "number" || !Number.isFinite(value)) throw no("its lowest and highest must be numbers.");
      return value;
    };
    question.min = bound(sent.min);
    question.max = bound(sent.max);
    if (question.min !== null && question.max !== null && question.min > question.max)
      throw no("the lowest number is above the highest.");
  }
  if (question.kind === "scale") {
    if (sent.top !== 5 && sent.top !== 10) throw no("a scale goes to 5 or to 10.");
    question.top = sent.top;
    question.low = someText(sent.low, MOST.end, `${where}keep each end's label to ${MOST.end} characters.`);
    question.high = someText(sent.high, MOST.end, `${where}keep each end's label to ${MOST.end} characters.`);
  }
  return question;
}

/**
 * A form's questions and settings as they will be kept, from what was sent and what is kept now.
 * Once a form has answers, nothing an answer may point at is ever dropped: a question or a
 * choice that was left out stays, marked removed, so the answers given to it still read.
 */
function checkBody(sent: unknown, kept: Body, hasAnswers: boolean): Body {
  if (!isObject(sent)) throw refuse(400, "Send the form's questions and settings.");
  if (!Array.isArray(sent.questions)) throw refuse(400, "Send the form's questions as a list.");
  if (sent.questions.length > MOST.kept) throw refuse(400, `A form can have up to ${MOST.questions} questions.`);
  const seen = new Set<string>();
  let questions = sent.questions.map((item: unknown, index: number) => {
    const question = checkQuestion(item, index + 1);
    if (seen.has(question.id)) throw refuse(400, `Question ${index + 1}: it has the same ID as another question.`);
    seen.add(question.id);
    return question;
  });
  if (hasAnswers) {
    for (const was of kept.questions) {
      const is = questions.find((question) => question.id === was.id);
      if (!is) questions.push({ ...was, removed: true });
      else if (is.choices && was.choices && is.kind === was.kind)
        for (const choice of was.choices)
          if (!is.choices.some((one) => one.id === choice.id)) is.choices.push({ ...choice, removed: true });
    }
  } else {
    questions = questions
      .filter((question) => !question.removed)
      .map((question) =>
        question.choices ? { ...question, choices: question.choices.filter((choice) => !choice.removed) } : question,
      );
  }
  if (questions.filter((question) => !question.removed).length > MOST.questions)
    throw refuse(400, `A form can have up to ${MOST.questions} questions.`);
  if (questions.length > MOST.kept)
    throw refuse(400, "This form has had too many questions to keep another. Make a new form.");
  return {
    description: someText(sent.description, MOST.description, "Keep the description to 2,000 characters."),
    purpose: someText(sent.purpose, MOST.line, `Keep what happens to the answers to ${MOST.line} characters.`),
    thanks: someText(sent.thanks, MOST.line, `Keep the thank-you line to ${MOST.line} characters.`) || THANKS,
    questions,
  };
}

/**
 * Why a form cannot be open as it stands, or null when it can. Asked when a form is opened, and
 * again when an open form is saved, so an open form is never one that could not have opened.
 */
function cannotOpen(audience: FormRow["audience"], body: Body): string | null {
  const asked = body.questions.filter((question) => !question.removed);
  if (asked.length === 0) return "Add a question before opening this form.";
  if (audience !== "anyone") return null;
  if (!body.purpose) return "Write what happens to the answers before opening this form.";
  // A tripwire against a mistake, not a protection: anyone can open such a page, and it sits
  // at Slice's address.
  const at = asked.findIndex((question) => /pass(word|code)/i.test(`${question.label} ${question.help}`));
  return at < 0 ? null : `A form for anyone cannot ask for a password. Change question ${at + 1}.`;
}

// ---- An answer ------------------------------------------------------------------------------

type Answers = Record<string, string | number | boolean | string[]>;
type Problem = { question: string; message: string };

const DAY = /^(\d{4})-(\d{2})-(\d{2})$/;
/** Whether text is a day that exists, written as 2026-12-31. */
function isDay(text: string): boolean {
  const parts = DAY.exec(text);
  if (!parts) return false;
  const [year, month, day] = [Number(parts[1]), Number(parts[2]), Number(parts[3])];
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
}

/** What is wrong with one answer, or the answer as it is kept. `undefined` is no answer. */
function checkAnswer(question: Question, value: unknown): { keep?: Answers[string]; problem?: string } {
  const wrong = { problem: "That is not an answer to this question." };
  const offered = (id: unknown): boolean | "removed" => {
    const choice = question.choices?.find((one) => one.id === id);
    return choice ? (choice.removed ? "removed" : true) : false;
  };
  switch (question.kind) {
    case "short":
    case "long": {
      if (typeof value !== "string") return wrong;
      const most = question.kind === "short" ? MOST.short : MOST.long;
      const text = value.trim();
      return text.length > most ? { problem: `Keep this to ${most.toLocaleString("en-US")} characters.` } : { keep: text };
    }
    case "email": {
      if (typeof value !== "string") return wrong;
      const text = value.trim();
      return text.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(text)
        ? { keep: text }
        : { problem: "Write an email address." };
    }
    case "date":
      return typeof value === "string" && isDay(value) ? { keep: value } : { problem: "Write a date." };
    case "yesno":
      return typeof value === "boolean" ? { keep: value } : { problem: "Choose yes or no." };
    case "one": {
      const is = offered(value);
      if (is === "removed") throw refuse(409, CHANGED);
      return is ? { keep: value as string } : { problem: "Choose one of the choices." };
    }
    case "any": {
      if (!Array.isArray(value)) return { problem: "Choose one of the choices." };
      const chosen = [...new Set(value)];
      for (const id of chosen) {
        const is = offered(id);
        if (is === "removed") throw refuse(409, CHANGED);
        if (!is) return { problem: "Choose one of the choices." };
      }
      return { keep: chosen as string[] };
    }
    case "number": {
      if (typeof value !== "number" || !Number.isFinite(value)) return { problem: "Write a number." };
      const { min = null, max = null } = question;
      if ((min !== null && value < min) || (max !== null && value > max))
        return {
          problem:
            min !== null && max !== null
              ? `Write a number from ${min} to ${max}.`
              : min !== null
                ? `Write a number of ${min} or more.`
                : `Write a number of ${max} or less.`,
        };
      return { keep: value };
    }
    case "scale": {
      const top = question.top ?? 5;
      return typeof value === "number" && Number.isInteger(value) && value >= 1 && value <= top
        ? { keep: value }
        : { problem: `Choose a number from 1 to ${top}.` };
    }
  }
}

const isEmpty = (value: unknown) =>
  value === undefined ||
  value === null ||
  (typeof value === "string" && value.trim() === "") ||
  (Array.isArray(value) && value.length === 0);

/**
 * The answers as they will be kept, or every problem with them at once. This is the one place
 * an answer is checked: a page shows what this says and decides nothing itself.
 *
 * An answer that names a question or a choice the form no longer has is refused outright: the
 * person is looking at a form that changed while they had it open.
 */
function checkAnswers(body: Body, sent: unknown): { answers: Answers } | { problems: Problem[] } {
  if (!isObject(sent)) throw refuse(400, "Send your answers as JSON.");
  if (new TextEncoder().encode(JSON.stringify(sent)).length > MOST.answerBytes)
    throw refuse(413, "That answer is too long to keep.");
  const asked = body.questions.filter((question) => !question.removed);
  for (const id of Object.keys(sent))
    if (!asked.some((question) => question.id === id)) throw refuse(409, CHANGED);
  const answers: Answers = {};
  const problems: Problem[] = [];
  for (const question of asked) {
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

/** A form as the person filling it in is shown it: only what is on it now. */
function toFill(form: FormRow) {
  const body = JSON.parse(form.body) as Body;
  return {
    body,
    shown: {
      id: form.id,
      title: form.title,
      description: body.description,
      thanks: body.thanks,
      owner: { name: form.owner_name },
      questions: body.questions
        .filter((question) => !question.removed)
        .map((question) =>
          question.choices ? { ...question, choices: question.choices.filter((choice) => !choice.removed) } : question,
        ),
    },
  };
}

/** The form to fill in, when it is one for `audience` and open. Otherwise the refusal that says why. */
async function needOpen(db: Database, id: string, audience: FormRow["audience"]): Promise<FormRow> {
  const form = await formRow(db, id);
  // A form for the other audience is, to this person, no form: its address does not say more.
  if (!form || form.audience !== audience) throw refuse(404, NONE);
  if (form.state === "draft") throw audience === "members" ? refuse(409, NOT_OPEN) : refuse(404, NONE);
  if (form.state === "closed") throw refuse(410, CLOSED);
  return form;
}

const answerCount = async (db: Database, id: string) =>
  (await db.prepare("SELECT COUNT(*) AS n FROM answers WHERE form_id = ?").bind(id).first<{ n: number }>())?.n ?? 0;

// ---- Who may do what to a form --------------------------------------------------------------

type Role = "owner" | "helper";

/** What the person asking is on this form, or null: not its owner, not one of its helpers. */
async function roleOn(db: Database, me: Me, form: FormRow | null): Promise<Role | null> {
  if (!form) return null;
  if (form.owner_id === me.id) return "owner";
  const helps = await db
    .prepare("SELECT 1 AS yes FROM helpers WHERE form_id = ? AND member_id = ?")
    .bind(form.id, me.id)
    .first();
  return helps ? "helper" : null;
}

const formRow = (db: Database, id: string) =>
  db.prepare("SELECT * FROM forms WHERE id = ?").bind(id).first<FormRow>();

/**
 * The form and the asker's role on it. A form that does not exist and a form the asker has no
 * part in get the same refusal, so an ID cannot be tested by guessing.
 */
async function needRole(db: Database, me: Me, id: string) {
  const form = await formRow(db, id);
  const role = await roleOn(db, me, form);
  if (!form || !role) throw refuse(404, NONE);
  return { form, role };
}

/** As `needRole`, for what only the owner may do. A helper knows the form, so is told why not. */
async function needOwner(db: Database, me: Me, id: string) {
  const { form, role } = await needRole(db, me, id);
  if (role !== "owner") throw refuse(403, "Only the form's owner can do that.");
  return form;
}

/** Only the people who run the app: its owners and editors on Slice OS. */
function needManager(me: Me) {
  if (!me.manager) throw refuse(403, "This is for the people who run the app.");
}

/** Everything kept for one form, deleted together. */
const deleteForm = (db: Database, id: string) =>
  db.batch(
    ["answers", "answered", "helpers"]
      .map((table) => db.prepare(`DELETE FROM ${table} WHERE form_id = ?`).bind(id))
      .concat(db.prepare("DELETE FROM forms WHERE id = ?").bind(id)),
  );

/** A form as its owner and helpers are shown it. */
async function shown(db: Database, form: FormRow, role: Role) {
  const body = JSON.parse(form.body) as Body;
  const scales = body.questions.filter((q) => !q.removed && q.kind === "scale").map((q) => q.id);
  const [count, helpers, ratings] = await Promise.all([
    db.prepare("SELECT COUNT(*) AS n FROM answers WHERE form_id = ?").bind(form.id).first<{ n: number }>(),
    db
      .prepare("SELECT member_id AS id, member_name AS name FROM helpers WHERE form_id = ? ORDER BY member_name")
      .bind(form.id)
      .all<{ id: string; name: string }>(),
    // A skipped rating stays editable even if other questions already have answers.
    scales.length
      ? db
          .prepare(
            `SELECT q.value AS id FROM json_each(?) q WHERE EXISTS (
               SELECT 1 FROM answers WHERE form_id = ? AND json_extract(body, '$."' || q.value || '"') IS NOT NULL
             )`,
          )
          .bind(JSON.stringify(scales), form.id)
          .all<{ id: string }>()
      : { results: [] },
  ]);
  return {
    id: form.id,
    title: form.title,
    audience: form.audience,
    named: form.named === 1,
    state: form.state,
    body,
    answeredScales: ratings.results.map((one) => one.id),
    owner: { id: form.owner_id, name: form.owner_name },
    role,
    answers: count?.n ?? 0,
    helpers: helpers.results,
    made: form.made,
    changed: form.changed,
  };
}

// ---- The addresses --------------------------------------------------------------------------

export default serve({
  data: {},
  api: {
    /** The asker's own forms and those they help with, the latest change first. */
    "GET /api/forms": async ({ me, db }: Asked) => {
      await ready(db);
      const { results } = await db
        .prepare(
          `SELECT f.id, f.title, f.audience, f.named, f.state, f.changed, f.owner_id,
                  (SELECT COUNT(*) FROM answers a WHERE a.form_id = f.id) AS answers
             FROM forms f
            WHERE f.owner_id = ?1
               OR EXISTS (SELECT 1 FROM helpers h WHERE h.form_id = f.id AND h.member_id = ?1)
            ORDER BY f.changed DESC, f.id`,
        )
        .bind(me.id)
        .all<FormRow & { answers: number }>();
      return {
        forms: results.map((form) => ({
          id: form.id,
          title: form.title,
          audience: form.audience,
          named: form.named === 1,
          state: form.state,
          answers: form.answers,
          changed: form.changed,
          role: form.owner_id === me.id ? "owner" : "helper",
        })),
      };
    },

    /** A new form, as a draft with no questions. Whoever makes it owns it. */
    "POST /api/forms": async ({ me, db, body }: Asked) => {
      await ready(db);
      const sent = sentObject(body);
      const title = needText(sent.title, MOST.title, `Give the form a title of up to ${MOST.title} characters.`);
      if (sent.audience !== "members" && sent.audience !== "anyone")
        throw refuse(400, "Choose who fills the form in: members of Slice, or anyone with the link.");
      const has = await db.prepare("SELECT COUNT(*) AS n FROM forms WHERE owner_id = ?").bind(me.id).first<{ n: number }>();
      if ((has?.n ?? 0) >= MOST.forms)
        throw refuse(409, `You have ${MOST.forms} forms, which is the most one member can have. Delete one first.`);
      const at = now();
      const form: FormRow = {
        id: crypto.randomUUID(),
        owner_id: me.id,
        owner_name: me.name,
        title,
        audience: sent.audience,
        // Nobody is identified on a form for anyone, so there is no name to record.
        named: sent.audience === "members" && sent.named !== false ? 1 : 0,
        state: "draft",
        body: JSON.stringify({ description: "", purpose: "", thanks: THANKS, questions: [] } satisfies Body),
        made: at,
        changed: at,
      };
      await db
        .prepare(
          "INSERT INTO forms (id, owner_id, owner_name, title, audience, named, state, body, made, changed) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
        )
        .bind(form.id, form.owner_id, form.owner_name, form.title, form.audience, form.named, form.state, form.body, form.made, form.changed)
        .run();
      return { form: await shown(db, form, "owner") };
    },

    /** One form, for its owner and helpers. */
    "GET /api/forms/:id": async ({ me, db, params }: Asked) => {
      await ready(db);
      const { form, role } = await needRole(db, me, params.id);
      return { form: await shown(db, form, role) };
    },

    /** Saves a form's title, questions and settings, for its owner and helpers. */
    "PUT /api/forms/:id": async ({ me, db, params, body }: Asked) => {
      await ready(db);
      const { form, role } = await needRole(db, me, params.id);
      const sent = sentObject(body);
      const title = needText(sent.title, MOST.title, `Give the form a title of up to ${MOST.title} characters.`);
      const has = await db.prepare("SELECT 1 AS yes FROM answers WHERE form_id = ? LIMIT 1").bind(form.id).first();
      const kept = JSON.parse(form.body) as Body;
      const next = checkBody(sent.body, kept, has !== null);
      if (has) {
        // An answer is read by its question's kind, so a kind is fixed once an answer holds it.
        for (const [at, question] of next.questions.entries()) {
          const was = kept.questions.find((one) => one.id === question.id);
          if (!was) continue;
          const scaleChanged = was.kind === "scale" && question.kind === "scale" && was.top !== question.top;
          if (was.kind === question.kind && !scaleChanged) continue;
          const held = await db
            .prepare("SELECT 1 AS yes FROM answers WHERE form_id = ? AND json_extract(body, ?) IS NOT NULL LIMIT 1")
            .bind(form.id, `$."${question.id}"`)
            .first();
          if (held && scaleChanged)
            throw refuse(409, `Question ${at + 1} already has ratings. Add a new question for a different scale.`);
          if (held) throw refuse(409, `Question ${at + 1} already has answers, so its kind cannot change.`);
        }
      }

      let { audience, named } = form;
      if (sent.audience !== undefined) {
        if (sent.audience !== "members" && sent.audience !== "anyone")
          throw refuse(400, "Choose who fills the form in: members of Slice, or anyone with the link.");
        audience = sent.audience;
      }
      if (sent.named !== undefined) named = sent.named === true ? 1 : 0;
      if (audience === "anyone") named = 0;
      if (has && audience !== form.audience)
        throw refuse(409, "This form has answers, so who fills it in cannot change.");
      if (has && named !== form.named)
        throw refuse(409, "This form has answers, so whether names are kept cannot change.");
      if (form.state === "open") {
        const why = cannotOpen(audience, next);
        if (why) throw refuse(409, `${why} The form is open, so close it first or keep it as it was.`);
      }

      const changed = now();
      await db
        .prepare("UPDATE forms SET title = ?, body = ?, audience = ?, named = ?, changed = ? WHERE id = ?")
        .bind(title, JSON.stringify(next), audience, named, changed, form.id)
        .run();
      return { form: await shown(db, { ...form, title, body: JSON.stringify(next), audience, named, changed }, role) };
    },

    /** Opens a form, closes it, or makes it a draft again, for its owner and helpers. */
    "POST /api/forms/:id/state": async ({ me, db, params, body }: Asked) => {
      await ready(db);
      const { form, role } = await needRole(db, me, params.id);
      const to = sentObject(body).state;
      if (to !== "draft" && to !== "open" && to !== "closed")
        throw refuse(400, "A form is a draft, open or closed.");
      if (to === "open") {
        const why = cannotOpen(form.audience, JSON.parse(form.body) as Body);
        if (why) throw refuse(409, why);
      }
      const changed = now();
      await db.prepare("UPDATE forms SET state = ?, changed = ? WHERE id = ?").bind(to, changed, form.id).run();
      return { form: await shown(db, { ...form, state: to, changed }, role) };
    },

    /** Names the members who help with a form: they can do all its owner can but this and deleting it. */
    "PUT /api/forms/:id/helpers": async ({ me, db, params, body }: Asked) => {
      await ready(db);
      const form = await needOwner(db, me, params.id);
      const sent = sentObject(body).helpers;
      if (!Array.isArray(sent) || sent.length > MOST.helpers)
        throw refuse(400, `Name up to ${MOST.helpers} helpers.`);
      const helpers = new Map<string, string>();
      for (const one of sent) {
        if (!isObject(one)) throw refuse(400, "A helper is a member, by their ID and name.");
        const id = needText(one.id, 100, "A helper is a member, by their ID and name.");
        const name = needText(one.name, 200, "A helper is a member, by their ID and name.");
        // The owner is the owner already.
        if (id !== form.owner_id) helpers.set(id, name);
      }
      await db.batch([
        db.prepare("DELETE FROM helpers WHERE form_id = ?").bind(form.id),
        ...[...helpers].map(([id, name]) =>
          db.prepare("INSERT INTO helpers (form_id, member_id, member_name) VALUES (?, ?, ?)").bind(form.id, id, name),
        ),
      ]);
      return { form: await shown(db, form, "owner") };
    },

    /** Deletes a form and every answer to it. Only its owner can. */
    "DELETE /api/forms/:id": async ({ me, db, params }: Asked) => {
      await ready(db);
      const form = await needOwner(db, me, params.id);
      await deleteForm(db, form.id);
      return { deleted: true };
    },

    // ---- The answers, for the form's owner and helpers ----

    /**
     * A page of a form's answers, in the order of their IDs, which are random. `next` is what
     * to send as `after` for the page that follows, or null when this was the last.
     */
    "GET /api/forms/:id/answers": async ({ me, db, params, url }: Asked) => {
      await ready(db);
      const { form } = await needRole(db, me, params.id);
      const { results } = await db
        .prepare(
          "SELECT id, member_id, member_name, at, changed, body FROM answers WHERE form_id = ? AND id > ? ORDER BY id LIMIT ?",
        )
        .bind(form.id, url.searchParams.get("after") ?? "", MOST.page + 1)
        .all<{ id: string; member_id: string | null; member_name: string | null; at: string | null; changed: string | null; body: string }>();
      const answers = [];
      let bytes = 0;
      for (const row of results.slice(0, MOST.page)) {
        // A page of long answers stops early, so no answer to Slice OS is too large to send.
        if (answers.length > 0 && bytes + row.body.length > MOST.pageBytes) break;
        bytes += row.body.length;
        answers.push({
          id: row.id,
          at: row.at,
          changed: row.changed,
          by: row.member_id === null ? null : { id: row.member_id, name: row.member_name ?? "" },
          answers: JSON.parse(row.body) as Answers,
        });
      }
      return { answers, next: answers.length < results.length ? answers[answers.length - 1].id : null };
    },

    /** Deletes one answer. On a named form that member can then answer again. */
    "DELETE /api/forms/:id/answers/:answer": async ({ me, db, params }: Asked) => {
      await ready(db);
      const { form } = await needRole(db, me, params.id);
      const there = await db.prepare("SELECT 1 AS yes FROM answers WHERE form_id = ? AND id = ?").bind(form.id, params.answer).first();
      if (!there) throw refuse(404, "There is no answer here.");
      await db.prepare("DELETE FROM answers WHERE form_id = ? AND id = ?").bind(form.id, params.answer).run();
      return { deleted: true };
    },

    /** Deletes every answer to a form, and the notes of who answered, so everyone can answer again. */
    "DELETE /api/forms/:id/answers": async ({ me, db, params }: Asked) => {
      await ready(db);
      const { form } = await needRole(db, me, params.id);
      await db.batch([
        db.prepare("DELETE FROM answers WHERE form_id = ?").bind(form.id),
        db.prepare("DELETE FROM answered WHERE form_id = ?").bind(form.id),
      ]);
      return { deleted: true };
    },

    // ---- A member fills in a members' form ----

    /** The form as the member will fill it in, and whether they have answered. */
    "GET /api/fill/:id": async ({ me, db, params }: Asked) => {
      await ready(db);
      const form = await needOpen(db, params.id, "members");
      const { shown } = toFill(form);
      let answered = false;
      let mine: Answers | null = null;
      if (form.named === 1) {
        const kept = await db
          .prepare("SELECT body FROM answers WHERE form_id = ? AND member_id = ?")
          .bind(form.id, me.id)
          .first<{ body: string }>();
        answered = kept !== null;
        mine = kept ? (JSON.parse(kept.body) as Answers) : null;
      } else {
        // On an anonymous form the app knows that this member answered, and not which answer.
        answered =
          (await db.prepare("SELECT 1 AS yes FROM answered WHERE form_id = ? AND member_id = ?").bind(form.id, me.id).first()) !==
          null;
      }
      return { form: { ...shown, named: form.named === 1 }, answered, mine };
    },

    /** One member's answer. Each member answers a form once. */
    "POST /api/fill/:id": async ({ me, db, params, body }: Asked) => {
      await ready(db);
      const form = await needOpen(db, params.id, "members");
      const { body: definition, shown } = toFill(form);
      const checked = checkAnswers(definition, sentObject(body).answers);
      if ("problems" in checked) return { sent: false, problems: checked.problems };
      const kept = JSON.stringify(checked.answers);

      if (form.named === 1) {
        const mine = await db.prepare("SELECT 1 AS yes FROM answers WHERE form_id = ? AND member_id = ?").bind(form.id, me.id).first();
        if (!mine && (await answerCount(db, form.id)) >= MOST.answers) throw refuse(409, FULL);
        // A JSON merge patch replaces every visible answer. Null clears an optional field.
        // Removed questions stay untouched in the stored row, even with simultaneous edits.
        const patch = JSON.stringify(Object.fromEntries(
          shown.questions.map(({ id }) => [id, checked.answers[id] ?? null]),
        ));
        const saved = await db
          .prepare(
            `INSERT INTO answers (id, form_id, member_id, member_name, at, changed, body) VALUES (?, ?, ?, ?, ?, NULL, ?)
             ON CONFLICT (form_id, member_id) WHERE member_id IS NOT NULL
             DO UPDATE SET body = json_patch(answers.body, ?), member_name = excluded.member_name, changed = excluded.at
             WHERE length(CAST(json_patch(answers.body, ?) AS BLOB)) <= ?
             RETURNING id`,
          )
          .bind(crypto.randomUUID(), form.id, me.id, me.name, now(), kept, patch, patch, MOST.answerBytes)
          .first();
        if (!saved) throw refuse(413, "That answer is too long to keep, including answers to removed questions.");
        return { sent: true };
      }

      if ((await answerCount(db, form.id)) >= MOST.answers) throw refuse(409, FULL);
      try {
        // Both rows or neither. The note that this member answered has no time and no link to
        // the answer, and the answer has no member and no time.
        await db.batch([
          db.prepare("INSERT INTO answered (form_id, member_id) VALUES (?, ?)").bind(form.id, me.id),
          db.prepare("INSERT INTO answers (id, form_id, body) VALUES (?, ?, ?)").bind(crypto.randomUUID(), form.id, kept),
        ]);
      } catch (error) {
        if (error instanceof Error && /UNIQUE|constraint/i.test(error.message)) throw refuse(409, ALREADY);
        throw error;
      }
      return { sent: true };
    },

    // ---- People outside Slice fill in a form for anyone ----
    //
    // Slice OS answers these two addresses, and no others, for someone who is not signed in,
    // and only once a Slice admin has opened this app. Nobody is identified here, a member
    // included, so nothing is returned but the form's own questions, and an answer is never
    // read back.

    "GET /api/open/forms/:id": async ({ outside, db, params }: Asked) => {
      if (!outside) throw refuse(403, "This address is for people outside Slice.");
      await ready(db);
      const form = await needOpen(db, params.id, "anyone");
      const { shown, body } = toFill(form);
      return { form: { ...shown, purpose: body.purpose } };
    },

    "POST /api/open/forms/:id/answers": async ({ outside, db, params, body }: Asked) => {
      if (!outside) throw refuse(403, "This address is for people outside Slice.");
      await ready(db);
      const form = await needOpen(db, params.id, "anyone");
      const sent = sentObject(body);
      const checked = checkAnswers(toFill(form).body, sent.answers);
      // A field no person is shown. What fills it in is a robot, which is told all went well.
      if (typeof sent.website === "string" && sent.website !== "") return { sent: true };
      if ("problems" in checked) return { sent: false, problems: checked.problems };
      if ((await answerCount(db, form.id)) >= MOST.answers) throw refuse(409, FULL);
      await db
        .prepare("INSERT INTO answers (id, form_id, at, body) VALUES (?, ?, ?, ?)")
        .bind(crypto.randomUUID(), form.id, now(), JSON.stringify(checked.answers))
        .run();
      return { sent: true };
    },

    // ---- For the people who run the app: every form, and no answers ----

    "GET /api/all": async ({ me, db }: Asked) => {
      needManager(me);
      await ready(db);
      const { results } = await db
        .prepare(
          `SELECT f.id, f.title, f.owner_id, f.owner_name, f.audience, f.named, f.state, f.changed,
                  (SELECT COUNT(*) FROM answers a WHERE a.form_id = f.id) AS answers
             FROM forms f ORDER BY f.changed DESC, f.id`,
        )
        .all<FormRow & { answers: number }>();
      return {
        forms: results.map((form) => ({
          id: form.id,
          title: form.title,
          owner: { id: form.owner_id, name: form.owner_name },
          audience: form.audience,
          named: form.named === 1,
          state: form.state,
          answers: form.answers,
          changed: form.changed,
        })),
      };
    },

    /** Closes any form: how the people who run the app stop one that should not be taking answers. */
    "POST /api/all/:id/close": async ({ me, db, params }: Asked) => {
      needManager(me);
      await ready(db);
      const form = await formRow(db, params.id);
      if (!form) throw refuse(404, NONE);
      await db.prepare("UPDATE forms SET state = 'closed', changed = ? WHERE id = ?").bind(now(), form.id).run();
      return { closed: true };
    },

    "DELETE /api/all/:id": async ({ me, db, params }: Asked) => {
      needManager(me);
      await ready(db);
      const form = await formRow(db, params.id);
      if (!form) throw refuse(404, NONE);
      await deleteForm(db, form.id);
      return { deleted: true };
    },
  },
});
