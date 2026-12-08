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

type Body = { description: string; purpose: string; thanks: string; questions: unknown[] };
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

const MOST = { title: 200, forms: 50 };
const NONE = "There is no form here.";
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
async function needRole(db: Database, me: Me, id: string, only?: Role) {
  const form = await formRow(db, id);
  const role = await roleOn(db, me, form);
  if (!form || !role || (only && role !== only)) throw refuse(404, NONE);
  return { form, role };
}

/** A form as its owner and helpers are shown it. */
async function shown(db: Database, form: FormRow, role: Role) {
  const [count, helpers] = await Promise.all([
    db.prepare("SELECT COUNT(*) AS n FROM answers WHERE form_id = ?").bind(form.id).first<{ n: number }>(),
    db
      .prepare("SELECT member_id AS id, member_name AS name FROM helpers WHERE form_id = ? ORDER BY member_name")
      .bind(form.id)
      .all<{ id: string; name: string }>(),
  ]);
  return {
    id: form.id,
    title: form.title,
    audience: form.audience,
    named: form.named === 1,
    state: form.state,
    body: JSON.parse(form.body) as Body,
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
  },
});
