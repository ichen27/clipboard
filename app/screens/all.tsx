// Every form in the app, for the people who run it: whose it is, what kind, whether it is open
// and how many answers it has. They can close or delete one. Nothing here shows an answer.
import { useEffect, useState } from "react";
import { Badge, Button, Dialog, Empty, Notice, Page, Person, Section, useMe } from "@slice/kit";
import { closeAny, deleteAny, listAll } from "../parts/api.js";
import { audienceWords, countWords, stateBadge, stateWord } from "../parts/form.js";

type Listed = {
  id: string;
  title: string;
  owner: { id: string; name: string };
  audience: "members" | "anyone";
  named: boolean;
  state: "draft" | "open" | "closed";
  answers: number;
};

function Forms() {
  const [forms, setForms] = useState<Listed[] | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [deleting, setDeleting] = useState<Listed | null>(null);

  useEffect(() => {
    let showing = true;
    listAll().then(
      (told: { forms: Listed[] }) => showing && setForms(told.forms),
      (problem: Error) => showing && setError(problem.message),
    );
    return () => {
      showing = false;
    };
  }, []);

  async function run(work: () => Promise<void>) {
    setBusy(true);
    setError("");
    try {
      await work();
    } catch (problem) {
      setError((problem as Error).message);
    }
    setBusy(false);
  }
  const close = (form: Listed) =>
    run(async () => {
      await closeAny(form.id);
      setForms((forms ?? []).map((one) => (one.id === form.id ? { ...one, state: "closed" } : one)));
    });
  const remove = (form: Listed) =>
    run(async () => {
      await deleteAny(form.id);
      setForms((forms ?? []).filter((one) => one.id !== form.id));
      setDeleting(null);
    });

  return (
    <>
      <p className="cb-fine">
        Every form members have made. You can close or delete one. Its answers are for its owner and helpers, and are not shown here.
      </p>
      {error && <Notice kind="error">{error}</Notice>}
      {forms === null && !error && <p>Loading every form…</p>}
      {forms?.length === 0 && (
        <Empty title="No forms yet">
          <p>Nobody has made a form.</p>
        </Empty>
      )}
      {forms && forms.length > 0 && (
        <Section>
          <ul className="cb-list">
            {forms.map((form) => (
              <li key={form.id}>
                <div className="cb-list-main">
                  <p className="cb-list-title">{form.title}</p>
                  <p className="cb-list-facts">
                    <span className="cb-owner">
                      <Person name={form.owner.name} size={22} />
                      {form.owner.name}
                    </span>
                    <Badge kind={stateBadge(form.state)}>{stateWord(form.state)}</Badge>
                    <span>{audienceWords(form)}</span>
                    <span>{countWords(form.answers, "answer")}</span>
                  </p>
                </div>
                <div className="cb-list-links">
                  {form.state === "open" && (
                    <Button kind="secondary" disabled={busy} onClick={() => void close(form)}>
                      Close<span className="cb-hidden"> {form.title}</span>
                    </Button>
                  )}
                  <Button kind="secondary" disabled={busy} onClick={() => setDeleting(form)}>
                    Delete<span className="cb-hidden"> {form.title}</span>
                  </Button>
                </div>
              </li>
            ))}
          </ul>
        </Section>
      )}
      <Dialog open={deleting !== null} title="Delete this form" onClose={() => setDeleting(null)}>
        {deleting && (
          <>
            <p>
              {deleting.answers === 0
                ? `This deletes ${deleting.owner.name}'s form “${deleting.title}”. It has no answers. It cannot be undone.`
                : `This deletes ${deleting.owner.name}'s form “${deleting.title}” and its ${countWords(deleting.answers, "answer")}. It cannot be undone.`}
            </p>
            <div className="cb-actions">
              <Button disabled={busy} onClick={() => void remove(deleting)}>
                Delete the form
              </Button>
              <Button kind="secondary" onClick={() => setDeleting(null)}>
                Keep it
              </Button>
            </div>
          </>
        )}
      </Dialog>
    </>
  );
}

export default function All() {
  const me = useMe();
  return (
    <Page title="All forms">
      {me === null ? <p>Loading…</p> : me.manager ? <Forms /> : <Notice>This screen is for the people who run the app.</Notice>}
    </Page>
  );
}
