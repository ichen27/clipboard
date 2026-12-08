// A form's answers: what they add up to, each of them in a table, and the CSV file.
import { useEffect, useState } from "react";
import { Button, Dialog, Empty, Link, Notice, Page, Tabs } from "@slice/kit";
import { useFormId } from "../parts/address.js";
import { downloadCsv, loadAnswers } from "../parts/answers.js";
import { Summary, Table } from "../parts/answers-view.tsx";
import type { Answer, Form } from "../parts/answers-view.tsx";
import { clearAnswers, deleteAnswer, readForm } from "../parts/api.js";
import { localTime } from "../parts/csv.js";
import { countWords } from "../parts/form.js";

const NONE = "There is no form here.";


export default function Answers() {
  const id = useFormId();
  const [form, setForm] = useState<Form | null>(null);
  const [answers, setAnswers] = useState<Answer[] | null>(null);
  const [loaded, setLoaded] = useState(0);
  const [error, setError] = useState("");
  const [view, setView] = useState("summary");
  const [clearing, setClearing] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let showing = true;
    setForm(null);
    setAnswers(null);
    setLoaded(0);
    setError("");
    if (!id) return setError(NONE);
    (async () => {
      try {
        const told = await readForm(id);
        if (!showing) return;
        setForm(told.form);
        const all = await loadAnswers(id, (count: number) => showing && setLoaded(count));
        if (showing) setAnswers(all);
      } catch (problem) {
        if (showing) setError((problem as Error).message);
      }
    })();
    return () => {
      showing = false;
    };
  }, [id]);

  if (!form)
    return (
      <Page title="Answers">
        {error ? <Notice kind="error">{error}</Notice> : <p>Loading the form…</p>}
        <p>
          <Link to="/">Your forms</Link>
        </p>
      </Page>
    );

  const count = answers?.length ?? 0;
  const last = answers?.reduce<string | null>((latest, answer) => (answer.at && (!latest || answer.at > latest) ? answer.at : latest), null);

  async function clear() {
    setBusy(true);
    setError("");
    try {
      await clearAnswers(form!.id);
      setAnswers([]);
      setClearing(false);
    } catch (problem) {
      setError((problem as Error).message);
    }
    setBusy(false);
  }

  return (
    <Page
      fill
      title={form.title}
      actions={
        <>
          <Button kind="secondary" disabled={!count} onClick={() => setClearing(true)}>
            Delete all answers
          </Button>
          <Button disabled={!count} onClick={() => void downloadCsv(form, answers).catch((problem: Error) => setError(problem.message))}>
            Download CSV
          </Button>
        </>
      }
    >
      <p className="cb-back">
        <Link to="/">Your forms</Link>
        <span aria-hidden="true"> · </span>
        <Link to={`/edit?f=${encodeURIComponent(form.id)}`}>Edit this form</Link>
      </p>
      {error && <Notice kind="error">{error}</Notice>}
      {answers === null ? (
        !error && (
          <p role="status">
            Loading answers, {loaded.toLocaleString("en-US")} of {Math.max(form.answers, loaded).toLocaleString("en-US")}
          </p>
        )
      ) : count === 0 ? (
        <Empty title="No answers yet">
          <p>Share the form's link or its QR code from the builder. Answers show here as they come in.</p>
        </Empty>
      ) : (
        <>
          <p>{`${countWords(count, "answer")}.${last ? ` The last one came in at ${localTime(last)}.` : ""}`}</p>
          <Tabs
            label="How to look at the answers"
            tabs={[
              { id: "summary", label: "Summary" },
              { id: "table", label: "Table" },
            ]}
            value={view}
            onChange={setView}
          />
          {view === "summary" ? (
            <div className="cb-summary">
              <Summary form={form} answers={answers} />
            </div>
          ) : (
            <Table
              form={form}
              answers={answers}
              onDelete={(gone) => deleteAnswer(form.id, gone)}
              onDeleted={(gone) => setAnswers(answers.filter((answer) => answer.id !== gone))}
            />
          )}
        </>
      )}

      <Dialog open={clearing} title="Delete all answers" onClose={() => setClearing(false)}>
        {clearing && (
          <>
            <p>
              This deletes all {countWords(count, "answer")} to this form. It cannot be undone.
            </p>
            <p className="cb-fine">The form itself stays. Download the CSV first if you may want them later.</p>
            <div className="cb-actions">
              <Button disabled={busy} onClick={() => void clear()}>
                Delete all {countWords(count, "answer")}
              </Button>
              <Button kind="secondary" onClick={() => setClearing(false)}>
                Keep them
              </Button>
            </div>
          </>
        )}
      </Dialog>
    </Page>
  );
}
