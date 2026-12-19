// The builder: a form's questions as they will look, and beside them what is true of the form:
// whether it is open, its settings, and the way to delete it. Nothing is kept until Save.
import { useEffect, useMemo, useState } from "react";
import {
  Badge,
  Button,
  Dialog,
  Empty,
  Field,
  Link,
  Notice,
  Page,
  Row,
  Rows,
  Select,
  TextArea,
  go,
  track,
} from "@slice/kit";
import { Questions, type Question, type Typed } from "../open/parts/questions.tsx";
import { useFormId } from "../parts/address.js";
import { downloadCsv } from "../parts/answers.js";
import { deleteForm, readForm, saveForm, setState } from "../parts/api.js";
import { Card } from "../parts/card.tsx";
import { KINDS, audienceWords, countWords, newChoice, newQuestion, stateBadge, stateWord } from "../parts/form.js";
import { Helpers } from "../parts/helpers.tsx";
import { Share } from "../parts/share.tsx";

type Form = {
  id: string;
  title: string;
  audience: "members" | "anyone";
  named: boolean;
  state: "draft" | "open" | "closed";
  body: { description: string; purpose: string; thanks: string; questions: Question[] };
  owner: { id: string; name: string };
  role: "owner" | "helper";
  answers: number;
  answeredScales: string[];
  helpers: { id: string; name: string }[];
};
/** What the builder is changing. Questions and choices that were removed are not in it. */
type Draft = {
  title: string;
  audience: "members" | "anyone";
  named: boolean;
  description: string;
  purpose: string;
  thanks: string;
  questions: Question[];
};

const draftOf = (form: Form): Draft => ({
  title: form.title,
  audience: form.audience,
  named: form.named,
  description: form.body.description,
  purpose: form.body.purpose,
  thanks: form.body.thanks,
  questions: form.body.questions
    .filter((question) => !question.removed)
    .map((question) =>
      question.choices ? { ...question, choices: question.choices.filter((choice) => !choice.removed) } : question,
    ),
});

/** A button's words, with more for a screen reader: which question it is about. */
const About = ({ children }: { children: string }) => <span className="cb-hidden"> {children}</span>;

// ---- One question, being written ----

function QuestionEditor({
  start,
  kindFixed,
  scaleFixed,
  onDone,
  onCancel,
}: {
  start: Question;
  kindFixed: boolean;
  scaleFixed: boolean;
  onDone: (question: Question) => void;
  onCancel: () => void;
}) {
  const [question, setQuestion] = useState(start);
  const [lowest, setLowest] = useState(start.min == null ? "" : String(start.min));
  const [highest, setHighest] = useState(start.max == null ? "" : String(start.max));
  const [error, setError] = useState("");
  const set = (change: Partial<Question>) => setQuestion({ ...question, ...change });
  const choices = question.choices ?? [];
  const setChoice = (at: number, label: string) =>
    set({ choices: choices.map((choice, index) => (index === at ? { ...choice, label } : choice)) });

  function changeKind(kind: string) {
    const fresh = newQuestion(kind) as Question;
    setQuestion({
      ...fresh,
      id: question.id,
      label: question.label,
      help: question.help,
      required: question.required,
      // Choices already written carry over between the two kinds that have them.
      ...(fresh.choices && question.choices ? { choices: question.choices } : {}),
    });
  }

  function done() {
    const label = question.label.trim();
    if (!label) return setError("Write the question.");
    const next: Question = { ...question, label, help: question.help.trim() };
    if (next.kind === "one" || next.kind === "any") {
      const written = choices.map((choice) => ({ ...choice, label: choice.label.trim() })).filter((choice) => choice.label);
      if (written.length < 2) return setError("Write at least two choices.");
      next.choices = written;
    }
    if (next.kind === "number") {
      const bound = (text: string) => (text.trim() === "" ? null : Number(text));
      const [min, max] = [bound(lowest), bound(highest)];
      if ((min !== null && !Number.isFinite(min)) || (max !== null && !Number.isFinite(max)))
        return setError("The lowest and highest must be numbers.");
      if (min !== null && max !== null && min > max) return setError("The lowest number is above the highest.");
      next.min = min;
      next.max = max;
    }
    if (next.kind === "scale") {
      next.low = (next.low ?? "").trim();
      next.high = (next.high ?? "").trim();
    }
    onDone(next);
  }

  return (
    <form
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        done();
      }}
    >
      {error && <Notice kind="error">{error}</Notice>}
      {kindFixed ? (
        <Rows>
          <Row label="Kind">{KINDS.find((one) => one.kind === question.kind)?.label}</Row>
        </Rows>
      ) : (
        <Select
          label="Kind"
          value={question.kind}
          onChange={changeKind}
          options={KINDS.map((one) => ({ value: one.kind, label: one.label }))}
        />
      )}
      {kindFixed && <p className="cb-fine">A question's kind cannot change once the form has answers.</p>}
      <Field label="Question" value={question.label} onChange={(label) => set({ label })} maxLength={200} autoFocus />
      <TextArea
        label="Help"
        value={question.help}
        onChange={(help) => set({ help })}
        maxLength={500}
        rows={2}
        note="Optional. A line under the question."
      />
      {(question.kind === "one" || question.kind === "any") && (
        <>
          {choices.map((choice, at) => (
            <div className="cb-choice" key={choice.id}>
              <Field label={`Choice ${at + 1}`} value={choice.label} onChange={(label) => setChoice(at, label)} maxLength={100} />
              <Button kind="secondary" onClick={() => set({ choices: choices.filter((_, index) => index !== at) })}>
                Remove<About>{`choice ${at + 1}`}</About>
              </Button>
            </div>
          ))}
          <div className="cb-actions cb-actions-tight">
            <Button kind="secondary" disabled={choices.length >= 30} onClick={() => set({ choices: [...choices, newChoice()] })}>
              Add a choice
            </Button>
          </div>
        </>
      )}
      {question.kind === "number" && (
        <div className="cb-pair">
          <Field label="Lowest" value={lowest} onChange={setLowest} inputMode="decimal" note="Optional." />
          <Field label="Highest" value={highest} onChange={setHighest} inputMode="decimal" note="Optional." />
        </div>
      )}
      {question.kind === "scale" && (
        <>
          {scaleFixed ? (
            <p className="cb-fine">This question has ratings from 1 to {question.top}. Add a new question for a different scale.</p>
          ) : (
            <Select
              label="Goes from 1 to"
              value={String(question.top ?? 5)}
              onChange={(top) => set({ top: top === "10" ? 10 : 5 })}
              options={["5", "10"]}
            />
          )}
          <div className="cb-pair">
            <Field label="What 1 means" value={question.low ?? ""} onChange={(low) => set({ low })} maxLength={40} note="Optional." />
            <Field
              label={`What ${question.top ?? 5} means`}
              value={question.high ?? ""}
              onChange={(high) => set({ high })}
              maxLength={40}
              note="Optional."
            />
          </div>
        </>
      )}
      <label className="cb-check">
        <input type="checkbox" checked={question.required} onChange={(event) => set({ required: event.target.checked })} />
        <span>People must answer this</span>
      </label>
      <div className="cb-actions">
        <Button type="submit">Done</Button>
        <Button kind="secondary" onClick={onCancel}>
          Cancel
        </Button>
      </div>
    </form>
  );
}

// ---- Trying the form ----

function Preview({ draft }: { draft: Draft }) {
  const [answers, setAnswers] = useState<Typed>({});
  const [sent, setSent] = useState(false);
  return (
    <form
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        setSent(true);
      }}
    >
      <p className="cb-fine">This is how the form looks to someone filling it in. Nothing you type here is kept.</p>
      {draft.description && <p className="cb-words">{draft.description}</p>}
      <Questions
        form={draft}
        answers={answers}
        onChange={(next) => {
          setAnswers(next);
          setSent(false);
        }}
      />
      <div className="cb-actions">
        <Button type="submit">Send</Button>
      </div>
      {sent && <Notice>This is a preview. Nothing was sent.</Notice>}
    </form>
  );
}

// ---- Deleting the form ----

function DeleteForm({ form, onClose }: { form: Form; onClose: () => void }) {
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const run = async (doing: string, work: () => Promise<void>) => {
    setBusy(doing);
    setError("");
    try {
      await work();
    } catch (problem) {
      setError((problem as Error).message);
    }
    setBusy("");
  };
  return (
    <>
      {error && <Notice kind="error">{error}</Notice>}
      <p>
        {form.answers === 0
          ? "This form has no answers. Deleting it cannot be undone."
          : `Deleting this form also deletes its ${countWords(form.answers, "answer")}. This cannot be undone.`}
      </p>
      {form.answers > 0 && (
        <p>
          <Button kind="secondary" disabled={Boolean(busy)} onClick={() => run("csv", () => downloadCsv(form))}>
            {busy === "csv" ? "Reading the answers…" : "Download the answers as CSV first"}
          </Button>
        </p>
      )}
      <div className="cb-actions">
        <Button
          disabled={Boolean(busy)}
          onClick={() =>
            run("delete", async () => {
              await deleteForm(form.id);
              go("/");
            })
          }
        >
          Delete the form
        </Button>
        <Button kind="secondary" onClick={onClose}>
          Keep it
        </Button>
      </div>
    </>
  );
}

// ---- Leaving with changes that are not saved ----

/**
 * While there are changes that are not saved, a click on any link to another of the app's
 * screens is held, and the screen asks first. Answers where the person was going, or null.
 */
function useHeldLink(dirty: boolean): [string | null, () => void] {
  const [to, setTo] = useState<string | null>(null);
  useEffect(() => {
    if (!dirty) return;
    const click = (event: MouseEvent) => {
      if (event.defaultPrevented || event.button !== 0) return;
      if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      const link = event.target instanceof Element ? event.target.closest("a[href]") : null;
      if (!(link instanceof HTMLAnchorElement) || link.target === "_blank" || link.hasAttribute("download")) return;
      const address = new URL(link.href, window.location.href);
      // A link to somewhere else loads another page, which the browser asks about itself.
      if (address.origin !== window.location.origin) return;
      event.preventDefault();
      event.stopPropagation();
      setTo(address.pathname + address.search);
    };
    const unload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
    };
    document.addEventListener("click", click, true);
    window.addEventListener("beforeunload", unload);
    return () => {
      document.removeEventListener("click", click, true);
      window.removeEventListener("beforeunload", unload);
    };
  }, [dirty]);
  return [to, () => setTo(null)];
}

// ---- The screen ----

const NONE = "There is no form here.";
const STATE_SAYS = {
  draft: "Nobody can fill this form in yet.",
  open: "This form is taking answers.",
  closed: "This form is closed. It takes no answers until it is opened again.",
} as const;

export default function Edit() {
  const id = useFormId();
  const [form, setForm] = useState<Form | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [error, setError] = useState("");
  const [said, setSaid] = useState("");
  const [busy, setBusy] = useState(false);
  const [editing, setEditing] = useState<{ question: Question; at: number | null } | null>(null);
  const [previewing, setPreviewing] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const take = (next: Form) => {
    setForm(next);
    setDraft(draftOf(next));
  };
  useEffect(() => {
    let showing = true;
    setForm(null);
    setDraft(null);
    setError("");
    if (!id) return setError(NONE);
    readForm(id).then(
      (told: { form: Form }) => showing && take(told.form),
      (problem: Error) => showing && setError(problem.message),
    );
    return () => {
      showing = false;
    };
  }, [id]);

  const dirty = useMemo(
    () => Boolean(form && draft && JSON.stringify(draft) !== JSON.stringify(draftOf(form))),
    [form, draft],
  );
  const [heldLink, letGo] = useHeldLink(dirty);

  if (!form || !draft)
    return (
      <Page title="Form">
        {error ? <Notice kind="error">{error}</Notice> : <p>Loading the form…</p>}
        <p>
          <Link to="/">Your forms</Link>
        </p>
      </Page>
    );

  const change = (next: Partial<Draft>) => {
    setDraft({ ...draft, ...next });
    setSaid("");
  };
  const questions = draft.questions;
  const kept = new Set(form.body.questions.map((question) => question.id));

  /** Saves what is on the screen. Answers whether it was kept. */
  async function save(): Promise<boolean> {
    setBusy(true);
    setError("");
    setSaid("");
    try {
      const told = await saveForm(form!.id, {
        title: draft!.title.trim(),
        audience: draft!.audience,
        named: draft!.named,
        body: {
          description: draft!.description,
          purpose: draft!.purpose,
          thanks: draft!.thanks,
          questions: draft!.questions,
        },
      });
      take(told.form);
      setSaid("Saved.");
      return true;
    } catch (problem) {
      setError((problem as Error).message);
      return false;
    } finally {
      setBusy(false);
    }
  }

  async function turn(state: "open" | "closed") {
    setBusy(true);
    setError("");
    setSaid("");
    try {
      const told = await setState(form!.id, state);
      take(told.form);
      if (state === "open") track("form_opened");
    } catch (problem) {
      setError((problem as Error).message);
    }
    setBusy(false);
  }

  function move(at: number, by: -1 | 1) {
    const next = [...questions];
    [next[at], next[at + by]] = [next[at + by], next[at]];
    change({ questions: next });
  }

  function remove(at: number) {
    const gone = questions[at];
    change({ questions: questions.filter((_, index) => index !== at) });
    if (form!.answers > 0 && kept.has(gone.id))
      setSaid("Question removed. The answers already given to it stay in the table and the CSV, marked (removed).");
  }

  const fixed = form.answers > 0;
  return (
    <Page
      fill
      title={draft.title.trim() || "Untitled form"}
      actions={
        <>
          <Button kind="secondary" onClick={() => setPreviewing(true)}>
            Preview
          </Button>
          <Button disabled={!dirty || busy} onClick={() => void save()}>
            Save
          </Button>
        </>
      }
    >
      <p className="cb-back">
        <Link to="/">Your forms</Link>
      </p>
      {form.role === "helper" && <p className="cb-fine">This form is {form.owner.name}'s. You help with it.</p>}
      {error && <Notice kind="error">{error}</Notice>}
      {said && <Notice>{said}</Notice>}
      <div className="cb-build">
        <div>
          <Card title="Questions">
            {questions.length === 0 ? (
              <Empty title="No questions yet">
                <p>Add the first question. A form can have up to 50.</p>
              </Empty>
            ) : (
              <Questions
                form={draft}
                answers={{}}
                onChange={() => {}}
                disabled
                tools={(question, at) => (
                  <>
                    <Button kind="secondary" onClick={() => setEditing({ question, at })}>
                      Edit<About>{`question ${at + 1}`}</About>
                    </Button>
                    <Button kind="secondary" disabled={at === 0} onClick={() => move(at, -1)}>
                      Move up<About>{`question ${at + 1}`}</About>
                    </Button>
                    <Button kind="secondary" disabled={at === questions.length - 1} onClick={() => move(at, 1)}>
                      Move down<About>{`question ${at + 1}`}</About>
                    </Button>
                    <Button kind="secondary" onClick={() => remove(at)}>
                      Remove<About>{`question ${at + 1}`}</About>
                    </Button>
                  </>
                )}
              />
            )}
            <div className="cb-actions">
              <Button
                kind="secondary"
                disabled={questions.length >= 50}
                onClick={() => setEditing({ question: newQuestion("short") as Question, at: null })}
              >
                Add a question
              </Button>
            </div>
          </Card>
        </div>

        <div>
          <Card title="Status">
            <p className="cb-status">
              <Badge kind={stateBadge(form.state)}>{stateWord(form.state)}</Badge>
              <span>{countWords(form.answers, "answer")}</span>
            </p>
            <p>{STATE_SAYS[form.state]}</p>
            <div className="cb-actions">
              {form.state === "open" ? (
                <Button kind="secondary" disabled={busy} onClick={() => void turn("closed")}>
                  Close this form
                </Button>
              ) : (
                <Button kind="secondary" disabled={busy || dirty} onClick={() => void turn("open")}>
                  Open this form
                </Button>
              )}
            </div>
            {dirty && form.state !== "open" && <p className="cb-fine cb-after">Save your changes before opening the form.</p>}
            <p className="cb-after">
              <Link to={`/answers?f=${encodeURIComponent(form.id)}`}>Read the answers</Link>
            </p>
          </Card>

          <Share form={form} />

          <Card title="Settings">
            <Field label="Title" value={draft.title} onChange={(title) => change({ title })} maxLength={200} />
            <TextArea
              label="Description"
              value={draft.description}
              onChange={(description) => change({ description })}
              maxLength={2000}
              rows={3}
              note="Optional. Shown under the title."
            />
            {draft.audience === "anyone" && (
              <TextArea
                label="What happens to the answers"
                value={draft.purpose}
                onChange={(purpose) => change({ purpose })}
                maxLength={300}
                rows={2}
                note="One sentence, shown above the questions. The form cannot open without it."
              />
            )}
            <Field
              label="Thank-you line"
              value={draft.thanks}
              onChange={(thanks) => change({ thanks })}
              maxLength={300}
              note="Shown after an answer is sent. Left empty, it says: Thank you. Your answer was sent."
            />
            {fixed ? (
              <>
                <Rows>
                  <Row label="Who fills it in">{audienceWords(form)}</Row>
                </Rows>
                <p className="cb-fine">This cannot change now that the form has answers.</p>
              </>
            ) : (
              <>
                <Select
                  label="Who fills it in"
                  value={draft.audience}
                  onChange={(audience) =>
                    change(audience === "anyone" ? { audience: "anyone", named: false } : { audience: "members", named: true })
                  }
                  options={[
                    { value: "members", label: "Members of Slice" },
                    { value: "anyone", label: "Anyone with the link" },
                  ]}
                />
                {draft.audience === "members" && (
                  <Select
                    label="Names"
                    value={draft.named ? "named" : "anonymous"}
                    onChange={(names) => change({ named: names === "named" })}
                    options={[
                      { value: "named", label: "Keep each member's name with their answer" },
                      { value: "anonymous", label: "Anonymous: keep no names" },
                    ]}
                  />
                )}
                <p className="cb-fine">Both are fixed once the form has its first answer.</p>
              </>
            )}
          </Card>

          {form.role === "owner" && <Helpers form={form} onChanged={(helpers) => setForm({ ...form, helpers })} />}

          {form.role === "owner" && (
            <Card title="Delete">
              <p>Deleting a form deletes its answers with it.</p>
              <div className="cb-actions">
                <Button kind="secondary" onClick={() => setDeleting(true)}>
                  Delete this form
                </Button>
              </div>
            </Card>
          )}
        </div>
      </div>

      <Dialog
        open={editing !== null}
        title={editing?.at == null ? "New question" : `Question ${editing.at + 1}`}
        onClose={() => setEditing(null)}
      >
        {editing && (
          <QuestionEditor
            start={editing.question}
            kindFixed={fixed && kept.has(editing.question.id)}
            scaleFixed={form.answeredScales.includes(editing.question.id)}
            onCancel={() => setEditing(null)}
            onDone={(question) => {
              change({
                questions:
                  editing.at === null
                    ? [...questions, question]
                    : questions.map((one, index) => (index === editing.at ? question : one)),
              });
              setEditing(null);
            }}
          />
        )}
      </Dialog>

      <Dialog open={previewing} title="Preview" onClose={() => setPreviewing(false)}>
        {previewing && <Preview draft={draft} />}
      </Dialog>

      <Dialog open={deleting} title="Delete this form" onClose={() => setDeleting(false)}>
        {deleting && <DeleteForm form={form} onClose={() => setDeleting(false)} />}
      </Dialog>

      <Dialog open={heldLink !== null} title="You have changes that are not saved" onClose={letGo}>
        {heldLink !== null && (
          <>
            <p>Save them before you leave this form, or leave without them.</p>
            <div className="cb-actions">
              <Button
                disabled={busy}
                onClick={async () => {
                  const to = heldLink;
                  letGo();
                  if (await save()) go(to);
                }}
              >
                Save and leave
              </Button>
              <Button
                kind="secondary"
                onClick={() => {
                  const to = heldLink;
                  letGo();
                  go(to);
                }}
              >
                Leave without saving
              </Button>
              <Button kind="secondary" onClick={letGo}>
                Stay here
              </Button>
            </div>
          </>
        )}
      </Dialog>
    </Page>
  );
}
