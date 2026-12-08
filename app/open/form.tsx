// Where someone outside Slice fills in a form for anyone. Nobody is identified here, a member
// included, and this screen talks to the app only through its two open routes.
import { useEffect, useRef, useState } from "react";
import { Button, Notice, Page, Section } from "@slice/kit";
import { Questions, toSend, type Problem, type Question, type Typed } from "./parts/questions.tsx";

type OpenForm = {
  id: string;
  title: string;
  description: string;
  purpose: string;
  thanks: string;
  owner: { name: string };
  questions: Question[];
};

const NONE = "There is no form here.";
const NO_ANSWER = "That did not go through. Check your connection and try again.";

export default function Form() {
  const [id] = useState(() => new URLSearchParams(window.location.search).get("f") ?? "");
  const [form, setForm] = useState<OpenForm | null>(null);
  // What stands where the form would be: there is none, or it is closed.
  const [instead, setInstead] = useState("");
  const [typed, setTyped] = useState<Typed>({});
  const [website, setWebsite] = useState("");
  const [problems, setProblems] = useState<Problem[]>([]);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const questions = useRef<HTMLDivElement>(null);

  async function load() {
    setError("");
    if (!id) return setInstead(NONE);
    setBusy(true);
    try {
      const answer = await fetch(`/api/open/forms/${encodeURIComponent(id)}`);
      const told = await answer.json().catch(() => null);
      if (answer.ok && told?.form) setForm(told.form);
      else if (answer.status === 404 || answer.status === 410) setInstead(told?.error ?? NONE);
      else setError(told?.error ?? NO_ANSWER);
    } catch {
      setError(NO_ANSWER);
    }
    setBusy(false);
  }
  useEffect(() => {
    void load();
  }, []);

  // After a refusal, the first question that needs another look is where the person is put.
  useEffect(() => {
    if (problems.length) questions.current?.querySelector<HTMLElement>('[aria-invalid="true"]:not(fieldset), [aria-invalid="true"] input')?.focus();
  }, [problems]);

  if (instead) return <Page title={instead} />;
  if (!form)
    return (
      <Page title="Form">
        {error ? (
          <>
            <Notice kind="error">{error}</Notice>
            <Button onClick={() => void load()} disabled={busy}>
              Try again
            </Button>
          </>
        ) : (
          <p>Loading the form…</p>
        )}
      </Page>
    );

  async function send() {
    setBusy(true);
    setError("");
    setProblems([]);
    try {
      const answer = await fetch(`/api/open/forms/${encodeURIComponent(form!.id)}/answers`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ answers: toSend(form!.questions, typed), website }),
      });
      const told = await answer.json().catch(() => null);
      if (answer.ok && told?.sent) setSent(true);
      else if (answer.ok && Array.isArray(told?.problems)) {
        setProblems(told.problems);
        setError("Some answers need another look. They are marked below.");
      } else if (answer.status === 404 || answer.status === 410) setInstead(told?.error ?? NONE);
      // What was typed stays on the page, so it can be sent again.
      else setError(told?.error ?? "That did not go through. Try again in a minute.");
    } catch {
      setError(NO_ANSWER);
    }
    setBusy(false);
  }

  return (
    <Page title={form.title}>
      <Section>
        {form.description && <p className="cb-words">{form.description}</p>}
        <p className="cb-fine">This form is run by {form.owner.name} at Slice Consulting.</p>
        {sent ? (
          <>
            <Notice>{form.thanks || "Thank you. Your answer was sent."}</Notice>
            <div className="cb-actions">
              <Button
                kind="secondary"
                onClick={() => {
                  setTyped({});
                  setSent(false);
                }}
              >
                Send another answer
              </Button>
            </div>
          </>
        ) : (
          <form
            noValidate
            onSubmit={(event) => {
              event.preventDefault();
              void send();
            }}
          >
            <p className="cb-words">{form.purpose}</p>
            {error && <Notice kind="error">{error}</Notice>}
            <div ref={questions}>
              <Questions form={form} answers={typed} onChange={setTyped} problems={problems} />
            </div>
            {/* For robots only: out of sight, out of the tab order, and not read out. */}
            <div className="cb-trap" aria-hidden="true">
              <input
                type="text"
                name="website"
                tabIndex={-1}
                autoComplete="off"
                value={website}
                onChange={(event) => setWebsite(event.target.value)}
              />
            </div>
            <div className="cb-actions">
              <Button type="submit" disabled={busy}>
                Send
              </Button>
            </div>
          </form>
        )}
      </Section>
    </Page>
  );
}
