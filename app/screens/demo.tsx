// The demo: a made-up sign-up form with ten made-up answers, drawn with the app's own pieces: the
// form as a member fills it in, the summary and the table of answers. Answers sent or deleted
// here are kept in this page only; nothing is read from or sent to Slice OS.
import { useMemo, useState } from "react";
import { Button, Notice, Page, Section, Tabs, go } from "@slice/kit";
import { Questions, toSend } from "../open/parts/questions.tsx";
import type { Problem, Typed } from "../open/parts/questions.tsx";
import { downloadCsv } from "../parts/answers.js";
import { Summary, Table } from "../parts/answers-view.tsx";
import type { Answer } from "../parts/answers-view.tsx";
import { localTime } from "../parts/csv.js";
import { DEMO_FORM, checkDemo, demoAnswers } from "../parts/demo.js";
import { countWords } from "../parts/form.js";

const VIEWS = [
  { id: "fill", label: "Fill it in" },
  { id: "summary", label: "Summary" },
  { id: "table", label: "Table" },
];

export default function Demo() {
  const start = useMemo(() => demoAnswers(), []);
  const [answers, setAnswers] = useState<Answer[]>(start);
  const [view, setView] = useState("summary");
  const [typed, setTyped] = useState<Typed>({});
  const [problems, setProblems] = useState<Problem[]>([]);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState("");
  const form = { ...DEMO_FORM, answers: answers.length };
  const last = answers.reduce<string | null>((latest, answer) => (answer.at && (!latest || answer.at > latest) ? answer.at : latest), null);

  const send = () => {
    const checked = checkDemo(DEMO_FORM.body.questions, toSend(DEMO_FORM.body.questions, typed)) as { answers?: Record<string, unknown>; problems?: Problem[] };
    if (checked.problems) {
      setProblems(checked.problems);
      setError("Some answers need another look. They are marked below.");
      return;
    }
    setAnswers((was) => [...was, { id: `demo-you-${was.length + 1}`, at: new Date().toISOString(), by: { id: "demo-you", name: "You" }, answers: checked.answers ?? {} }]);
    setProblems([]);
    setError("");
    setSent(true);
  };
  const startOver = () => {
    setAnswers(start);
    setTyped({});
    setProblems([]);
    setError("");
    setSent(false);
    setView("summary");
  };

  return (
    <Page
      fill
      title="Demo: a retreat sign-up"
      actions={
        <>
          <Button kind="secondary" onClick={startOver}>
            Start over
          </Button>
          <Button kind="secondary" onClick={() => void downloadCsv(form, answers)}>
            Download CSV
          </Button>
          <Button onClick={() => go("/")}>Go to your forms</Button>
        </>
      }
    >
      <Notice>Everything here is made up: the form, the people and their answers. Send an answer or delete one if you like. It stays on this page, and nothing is saved.</Notice>

      <div className="cb-demo-intro">
        <Section title="What you are looking at">
          <p>
            Maya Chen, Slice's made-up events chair, made this form to plan the spring retreat: who is coming which night, who can drive, and what people want to do. She
            shared its link in the members' chat, and ten members have answered so far.
          </p>
          <p>
            It is a form for members, with names, so each answer carries who sent it and when, and a member can change theirs while the form is open. Maya reads the answers here, added up or one by one, and takes them away as a CSV file.
          </p>
        </Section>
        <Section title="Try this">
          <ol className="cb-demo-steps">
            <li>
              In the <strong>Summary</strong>, find which night most people chose, and how many seats the drivers have between them.
            </li>
            <li>
              Open the <strong>Table</strong> and filter for <em>nuts</em>: the two people Maya must cook for.
            </li>
            <li>
              Choose <strong>Open</strong> on an answer to read it whole.
            </li>
            <li>
              Choose <strong>Fill it in</strong>, leave the name empty and send: the form says what is missing. Fill it in and send again, then look at the Summary.
            </li>
            <li>
              <strong>Download CSV</strong> opens every answer in a spreadsheet.
            </li>
          </ol>
        </Section>
      </div>

      <p>{`${countWords(answers.length, "answer")}.${last ? ` The last one came in at ${localTime(last)}.` : ""}`}</p>
      <Tabs label="What to look at" tabs={VIEWS} value={view} onChange={setView} />
      {view === "fill" && (
        <div className="cb-demo-fill">
          <Section title={DEMO_FORM.title}>
            <p className="cb-words">{DEMO_FORM.body.description}</p>
            <p className="cb-fine">This form is run by {DEMO_FORM.owner.name}. You are answering as a made-up member.</p>
            {sent ? (
              <>
                <Notice>{DEMO_FORM.body.thanks} Your answer is in the Summary and the Table now.</Notice>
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
                  <Button kind="secondary" onClick={() => setView("summary")}>
                    See the summary
                  </Button>
                </div>
              </>
            ) : (
              <form
                noValidate
                onSubmit={(event) => {
                  event.preventDefault();
                  send();
                }}
              >
                <p className="cb-words">{DEMO_FORM.body.purpose}</p>
                {error && <Notice kind="error">{error}</Notice>}
                <Questions form={DEMO_FORM.body} answers={typed} onChange={setTyped} problems={problems} />
                <div className="cb-actions">
                  <Button type="submit">Send</Button>
                </div>
              </form>
            )}
          </Section>
        </div>
      )}
      {view === "summary" && (
        <div className="cb-summary">
          <Summary form={form} answers={answers} />
        </div>
      )}
      {view === "table" && (
        <Table form={form} answers={answers} onDelete={() => Promise.resolve()} onDeleted={(gone) => setAnswers((was) => was.filter((answer) => answer.id !== gone))} />
      )}
    </Page>
  );
}
