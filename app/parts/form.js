// What the screens know about a form without asking the server: the kinds of question, a new
// question of each kind, the IDs questions and choices are given, and a form's link.
// Plain JavaScript with no imports, so the screens and the tests share it.

/** The nine kinds of question, in the order they are offered. */
export const KINDS = [
  { kind: "short", label: "Short answer" },
  { kind: "long", label: "Paragraph" },
  { kind: "one", label: "Choose one" },
  { kind: "any", label: "Choose any" },
  { kind: "yesno", label: "Yes or no" },
  { kind: "number", label: "Number" },
  { kind: "scale", label: "Scale" },
  { kind: "date", label: "Date" },
  { kind: "email", label: "Email address" },
];
export const kindWord = (kind) => KINDS.find((one) => one.kind === kind)?.label ?? "";

const LETTERS = "abcdefghijklmnopqrstuvwxyz0123456789";
/** An ID for a question or a choice: ten letters and digits, made here and never used twice on a form. */
export function newId() {
  const random = crypto.getRandomValues(new Uint8Array(10));
  // 252 is the largest multiple of 36 a byte holds, so no letter is likelier than another.
  return Array.from(random, (byte) => (byte < 252 ? LETTERS[byte % 36] : LETTERS[Math.floor(Math.random() * 36)])).join("");
}

export const newChoice = () => ({ id: newId(), label: "", removed: false });

/** An empty question of a kind, with what that kind needs. */
export function newQuestion(kind) {
  if (!KINDS.some((one) => one.kind === kind)) throw new Error(`There is no kind of question called "${kind}".`);
  return {
    id: newId(),
    kind,
    label: "",
    help: "",
    required: false,
    removed: false,
    ...(kind === "one" || kind === "any" ? { choices: [newChoice(), newChoice()] } : {}),
    ...(kind === "number" ? { min: null, max: null } : {}),
    ...(kind === "scale" ? { top: 5, low: "", high: "" } : {}),
  };
}

/** The form an address names: the f after the question mark. Empty when there is none. */
export function formId(search = window.location.search) {
  return new URLSearchParams(search).get("f") ?? "";
}

/** The address people are sent to fill a form in. */
export function linkFor(form, origin) {
  return `${origin}${form.audience === "anyone" ? "/open/form" : "/fill"}?f=${encodeURIComponent(form.id)}`;
}

export const stateWord = (state) => ({ draft: "Draft", open: "Open", closed: "Closed" })[state] ?? "";
/** Which of the kit's badges says a state. */
export const stateBadge = (state) => ({ draft: "pending", open: "active", closed: "neutral" })[state] ?? "neutral";
/** Who fills a form in, in a few words. */
export const audienceWords = (form) =>
  form.audience === "anyone" ? "For anyone with the link" : form.named ? "For members, with names" : "For members, anonymous";

/** 1 answer, 2 answers. */
export const countWords = (count, one, many = `${one}s`) => `${count.toLocaleString("en-US")} ${count === 1 ? one : many}`;
