// A form's answers drawn two ways: what they add up to, question by question, and each of them
// in a table that can be filtered and opened one at a time. The answers screen and the demo
// both use these; deleting an answer is the caller's.
import { useMemo, useState } from "react";
import { Button, Dialog, Field, Notice } from "@slice/kit";
import type { Question } from "../open/parts/questions.tsx";
import { Card } from "./card.tsx";
import { answerText, columns, heading, inOrder, localTime } from "./csv.js";
import { countWords } from "./form.js";
import { summarize } from "./summary.js";

export type Form = {
  id: string;
  title: string;
  audience: "members" | "anyone";
  named: boolean;
  answers: number;
  body: { questions: Question[] };
};
export type Answer = { id: string; at: string | null; by: { id: string; name: string } | null; answers: Record<string, unknown> };
type Told = {
  id: string;
  kind: Question["kind"];
  label: string;
  answered: number;
  outside?: number;
  counts?: { id: string; label: string; count: number }[];
  average?: number | null;
  lowest?: number | null;
  highest?: number | null;
  latest?: string[];
};

/** A number as a person reads it: 2.8, not 2.75. */
const round = (number: number) => (Math.round(number * 10) / 10).toLocaleString("en-US");

// ---- Summary ----

export function Summary({ form, answers }: { form: Form; answers: Answer[] }) {
  const told = useMemo(() => summarize(form, answers), [form, answers]) as { count: number; questions: Told[] };
  return (
    <>
      {told.questions.map((question) => (
        <Card key={question.id} title={question.label}>
          <p className="cb-fine">
            {question.answered.toLocaleString("en-US")} of {told.count.toLocaleString("en-US")} answered
          </p>
          {question.outside ? (
            <Notice kind="error">
              {countWords(question.outside, "rating")} outside this scale. The chart and average exclude these answers.
              Review the original values in the table or CSV.
            </Notice>
          ) : null}
          {question.kind === "scale" && question.average != null && <p>Average {round(question.average)}</p>}
          {question.counts && (
            <ul className="cb-bars">
              {question.counts.map((one) => (
                <li key={one.id}>
                  <span className="cb-bar-label">{one.label}</span>
                  <span className="cb-bar-track" aria-hidden="true">
                    <span style={{ width: `${told.count ? (one.count / told.count) * 100 : 0}%` }} />
                  </span>
                  <span className="cb-bar-count">{one.count.toLocaleString("en-US")}</span>
                </li>
              ))}
            </ul>
          )}
          {question.kind === "number" && question.lowest != null && (
            <ul className="cb-facts">
              <li>Lowest {round(question.lowest)}</li>
              <li>Average {round(question.average!)}</li>
              <li>Highest {round(question.highest!)}</li>
            </ul>
          )}
          {question.latest && question.latest.length > 0 && (
            <>
              <ul className="cb-latest">
                {question.latest.map((text, at) => (
                  <li key={at}>{text}</li>
                ))}
              </ul>
              {question.answered > question.latest.length && (
                <p className="cb-fine cb-after">
                  The latest {question.latest.length} of {question.answered.toLocaleString("en-US")}. The table has them all.
                </p>
              )}
            </>
          )}
        </Card>
      ))}
    </>
  );
}

// ---- Table ----

type Line = { answer: Answer; when: string; who: string; cells: string[]; text: string };

function OneAnswer({
  line,
  questions,
  timed,
  named,
  onDelete,
}: {
  line: Line;
  questions: Question[];
  timed: boolean;
  named: boolean;
  onDelete: () => Promise<void>;
}) {
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  return (
    <>
      {error && <Notice kind="error">{error}</Notice>}
      <dl className="cb-answer">
        {timed && (
          <div>
            <dt>When</dt>
            <dd>{line.when}</dd>
          </div>
        )}
        {named && (
          <div>
            <dt>Who</dt>
            <dd>{line.who}</dd>
          </div>
        )}
        {questions.map((question, at) => (
          <div key={question.id}>
            <dt>{heading(question)}</dt>
            <dd>{line.cells[at] || <span className="cb-none">No answer</span>}</dd>
          </div>
        ))}
      </dl>
      {asking ? (
        <>
          <p>Delete this answer? It cannot be undone.</p>
          <div className="cb-actions">
            <Button
              disabled={busy}
              onClick={async () => {
                setBusy(true);
                setError("");
                try {
                  await onDelete();
                } catch (problem) {
                  setError((problem as Error).message);
                  setBusy(false);
                }
              }}
            >
              Yes, delete it
            </Button>
            <Button kind="secondary" onClick={() => setAsking(false)}>
              No, keep it
            </Button>
          </div>
        </>
      ) : (
        <div className="cb-actions">
          <Button kind="secondary" onClick={() => setAsking(true)}>
            Delete this answer
          </Button>
        </div>
      )}
    </>
  );
}

export function Table({
  form,
  answers,
  onDelete,
  onDeleted,
}: {
  form: Form;
  answers: Answer[];
  onDelete: (id: string) => Promise<void>;
  onDeleted: (id: string) => void;
}) {
  const [filter, setFilter] = useState("");
  const [opened, setOpened] = useState<string | null>(null);
  // An anonymous form's answers carry no time and no name; a form for anyone's carry no name.
  const timed = !(form.audience === "members" && !form.named);
  const named = form.audience === "members" && form.named;
  const questions = useMemo(() => columns(form) as Question[], [form]);
  const lines = useMemo<Line[]>(
    () =>
      // Newest first, where the answers carry a time.
      (inOrder(answers) as Answer[]).reverse().map((answer) => {
        const when = answer.at ? localTime(answer.at) : "";
        const who = answer.by?.name ?? "";
        const cells = questions.map((question) => answerText(question, answer.answers[question.id]));
        return { answer, when, who, cells, text: [when, who, ...cells].join("\n").toLowerCase() };
      }),
    [answers, questions],
  );
  const wanted = filter.trim().toLowerCase();
  const shown = wanted ? lines.filter((line) => line.text.includes(wanted)) : lines;
  const open = lines.find((line) => line.answer.id === opened) ?? null;

  return (
    <>
      <Field label="Filter" value={filter} onChange={setFilter} note="Shows the answers that have this text anywhere in them." />
      {wanted && shown.length > 0 && (
        <p className="cb-fine" role="status">
          {shown.length.toLocaleString("en-US")} of {countWords(lines.length, "answer")}
        </p>
      )}
      {shown.length === 0 ? (
        <p role="status">No answer has that text in it.</p>
      ) : (
        <div className="cb-table-wrap" role="region" aria-label="Table of answers" tabIndex={0}>
          <table className="cb-table">
            <thead>
              <tr>
                <th scope="col">
                  <span className="cb-hidden">Open</span>
                </th>
                {timed && <th scope="col">When</th>}
                {named && <th scope="col">Who</th>}
                {questions.map((question) => (
                  <th scope="col" key={question.id}>
                    {heading(question)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {shown.map((line, at) => (
                <tr key={line.answer.id}>
                  <td>
                    <button type="button" className="kit-button kit-button-secondary" onClick={() => setOpened(line.answer.id)}>
                      Open<span className="cb-hidden"> answer {at + 1}</span>
                    </button>
                  </td>
                  {timed && <td>{line.when}</td>}
                  {named && <td>{line.who}</td>}
                  {line.cells.map((text, column) => (
                    <td key={questions[column].id}>{text}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <Dialog open={open !== null} title="One answer" onClose={() => setOpened(null)}>
        {open && (
          <OneAnswer
            line={open}
            questions={questions}
            timed={timed}
            named={named}
            onDelete={async () => {
              await onDelete(open.answer.id);
              setOpened(null);
              onDeleted(open.answer.id);
            }}
          />
        )}
      </Dialog>
    </>
  );
}
