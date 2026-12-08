// The first screen: the forms a member made or helps with, and the way to make another.
import { useEffect, useState } from "react";
import { Badge, Button, Dialog, Empty, Field, Link, Notice, Page, Section, Select, go, track } from "@slice/kit";
import { listForms, makeForm } from "../parts/api.js";
import { audienceWords, countWords, stateBadge, stateWord } from "../parts/form.js";

type Listed = {
  id: string;
  title: string;
  audience: "members" | "anyone";
  named: boolean;
  state: "draft" | "open" | "closed";
  answers: number;
  role: "owner" | "helper";
};

function NewForm({ onClose }: { onClose: () => void }) {
  const [title, setTitle] = useState("");
  const [audience, setAudience] = useState("members");
  const [names, setNames] = useState("named");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function make() {
    if (!title.trim()) return setError("Give the form a title.");
    setBusy(true);
    setError("");
    try {
      const { form } = await makeForm({ title: title.trim(), audience, named: audience === "members" && names === "named" });
      track("form_made");
      go(`/edit?f=${encodeURIComponent(form.id)}`);
    } catch (problem) {
      setError((problem as Error).message);
      setBusy(false);
    }
  }

  return (
    <form
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        void make();
      }}
    >
      {error && <Notice kind="error">{error}</Notice>}
      <Field label="Title" value={title} onChange={setTitle} maxLength={200} autoFocus />
      <Select
        label="Who fills it in"
        value={audience}
        onChange={setAudience}
        options={[
          { value: "members", label: "Members of Slice" },
          { value: "anyone", label: "Anyone with the link" },
        ]}
        note={
          audience === "anyone"
            ? "Nobody is identified. People outside Slice reach it only after a Slice admin opens this app under Open pages."
            : "Each member signs in to Slice and answers once."
        }
      />
      {audience === "members" && (
        <Select
          label="Names"
          value={names}
          onChange={setNames}
          options={[
            { value: "named", label: "Keep each member's name with their answer" },
            { value: "anonymous", label: "Anonymous: keep no names" },
          ]}
          note={
            names === "anonymous"
              ? "You are shown how many answered, never who. An answer cannot be changed once it is sent."
              : "A member can change their answer while the form is open."
          }
        />
      )}
      <p className="cb-fine">Both choices can change until the form has its first answer.</p>
      <div className="cb-actions">
        <Button type="submit" disabled={busy}>
          Make the form
        </Button>
        <Button kind="secondary" onClick={onClose}>
          Cancel
        </Button>
      </div>
    </form>
  );
}

export default function Home() {
  const [forms, setForms] = useState<Listed[] | null>(null);
  const [error, setError] = useState("");
  const [making, setMaking] = useState(false);

  useEffect(() => {
    let showing = true;
    listForms().then(
      (told: { forms: Listed[] }) => showing && setForms(told.forms),
      (problem: Error) => showing && setError(problem.message),
    );
    return () => {
      showing = false;
    };
  }, []);

  return (
    <Page title="Forms" actions={<Button onClick={() => setMaking(true)}>New form</Button>}>
      {error && <Notice kind="error">{error}</Notice>}
      {forms === null && !error && <p>Loading your forms…</p>}
      {forms?.length === 0 && (
        <Empty title="No forms yet">
          <p>Make a form, share its link or its QR code, and read the answers here.</p>
          <p>
            To see a form with answers first, open the <Link to="/demo">demo</Link>.
          </p>
        </Empty>
      )}
      {forms && forms.length > 0 && (
        <Section>
          <ul className="cb-list">
            {forms.map((form) => (
              <li key={form.id}>
                <div className="cb-list-main">
                  <Link to={`/edit?f=${encodeURIComponent(form.id)}`}>{form.title}</Link>
                  <p className="cb-list-facts">
                    <Badge kind={stateBadge(form.state)}>{stateWord(form.state)}</Badge>
                    <span>{audienceWords(form)}</span>
                    <span>{countWords(form.answers, "answer")}</span>
                    {form.role === "helper" && <span>You help with this form</span>}
                  </p>
                </div>
                <div className="cb-list-links">
                  <Link to={`/answers?f=${encodeURIComponent(form.id)}`}>
                    Answers<span className="cb-hidden"> to {form.title}</span>
                  </Link>
                </div>
              </li>
            ))}
          </ul>
        </Section>
      )}
      <Dialog open={making} title="New form" onClose={() => setMaking(false)}>
        {making && <NewForm onClose={() => setMaking(false)} />}
      </Dialog>
    </Page>
  );
}
