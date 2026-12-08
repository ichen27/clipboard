// Where a member fills in a members' form. The link to it is what the form's owner shares.
import { useEffect, useRef, useState } from "react";
import { Button, Notice, Page, Section, track } from "@slice/kit";
import { Questions, toSend, toTyped, type Problem, type Question, type Typed } from "../open/parts/questions.tsx";
import { useFormId } from "../parts/address.js";
import { readFill, sendFill } from "../parts/api.js";

type Fill = {
  form: { id: string; title: string; named: boolean; description: string; thanks: string; owner: { name: string }; questions: Question[] };
  answered: boolean;
  mine: Record<string, unknown> | null;
};

const NONE = "There is no form here.";
/** What a person is told before answering an anonymous form. The design requires all four. */
const ANONYMOUS = [
  "No name is kept with your answer.",
  "The app keeps that you answered, so you cannot answer twice.",
  "Your answer cannot be changed after you send it.",
  "Slice OS shows the people who run this app who used it each day, so if only a few people answer, they could work out who did.",
];

export default function FillIn() {
  const id = useFormId();
  const [fill, setFill] = useState<Fill | null>(null);
  // What stands where the form would be: there is none, it is not open yet, it is closed.
  const [instead, setInstead] = useState("");
  const [typed, setTyped] = useState<Typed>({});
  const [problems, setProblems] = useState<Problem[]>([]);
  const [error, setError] = useState("");
  const [sending, setSending] = useState(false);
  const [sent, setSent] = useState(false);
  const questions = useRef<HTMLDivElement>(null);

  function load() {
    setFill(null);
    setInstead("");
    setError("");
    setProblems([]);
    setSent(false);
    if (!id) return setInstead(NONE);
    readFill(id).then(
      (told: Fill) => {
        setFill(told);
        setTyped(told.mine ? toTyped(told.form.questions, told.mine) : {});
      },
      (problem: Error & { status?: number }) =>
        problem.status && [404, 409, 410].includes(problem.status) ? setInstead(problem.message) : setError(problem.message),
    );
  }
  useEffect(load, [id]);

  // After a refusal, the first question that needs another look is where the person is put.
  useEffect(() => {
    if (problems.length) questions.current?.querySelector<HTMLElement>('[aria-invalid="true"]:not(fieldset), [aria-invalid="true"] input')?.focus();
  }, [problems]);

  if (instead) return <Page title={instead} />;
  if (!fill)
    return <Page title="Form">{error ? <Notice kind="error">{error}</Notice> : <p>Loading the form…</p>}</Page>;

  const { form } = fill;
  const thanks = form.thanks || "Thank you. Your answer was sent.";

  async function send() {
    setSending(true);
    setError("");
    setProblems([]);
    try {
      const told = await sendFill(form.id, toSend(form.questions, typed));
      if (told.sent) {
        track("answer_sent");
        setSent(true);
      } else {
        setProblems(told.problems);
        setError("Some answers need another look. They are marked below.");
      }
    } catch (problem) {
      // What was typed stays on the page, so it can be sent again.
      setError((problem as Error).message);
    }
    setSending(false);
  }

  return (
    <Page title={form.title}>
      <Section>
        {form.description && <p className="cb-words">{form.description}</p>}
        <p className="cb-fine">This form is run by {form.owner.name}.</p>
        {sent ? (
          <>
            <Notice>{thanks}</Notice>
            {form.named && (
              <div className="cb-actions">
                <Button kind="secondary" onClick={load}>
                  Change your answer
                </Button>
              </div>
            )}
          </>
        ) : !form.named && fill.answered ? (
          <Notice>You have already answered this form.</Notice>
        ) : (
          <form
            noValidate
            onSubmit={(event) => {
              event.preventDefault();
              void send();
            }}
          >
            {form.named ? (
              <p className="cb-fine">
                {fill.answered
                  ? "You have answered this form. You can change your answer while it is open."
                  : "Your name is kept with your answer, and you can change it while the form is open."}
              </p>
            ) : (
              <ul className="cb-terms">
                {ANONYMOUS.map((sentence) => (
                  <li key={sentence}>{sentence}</li>
                ))}
              </ul>
            )}
            {error && <Notice kind="error">{error}</Notice>}
            <div ref={questions}>
              <Questions form={form} answers={typed} onChange={setTyped} problems={problems} />
            </div>
            <div className="cb-actions">
              <Button type="submit" disabled={sending}>
                {fill.answered ? "Send your changes" : "Send"}
              </Button>
            </div>
          </form>
        )}
      </Section>
    </Page>
  );
}
