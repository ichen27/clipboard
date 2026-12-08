// The builder's Helpers card: the members a form's owner lets change the form and read its
// answers. They are picked from the people Slice OS says hold a position or sit on a project
// team this semester, because an app is given no list of every member.
import { useEffect, useState } from "react";
import { Button, Dialog, Notice, Person } from "@slice/kit";
import { setHelpers } from "./api.js";
import { Card } from "./card.tsx";

type Helper = { id: string; name: string };
type Organization = {
  semester: string;
  positionNames: Record<string, string>;
  roleNames: Record<string, string>;
  positions: { memberId: string; name: string; semester: string; position: string; office: string | null }[];
  projects: { client: string; semester: string; team: { memberId: string; name: string; role: string }[] }[];
};
type Listed = Helper & { words: string };

const MOST = 20;

/** This semester's people, once each by member ID, with what they do, in order of name. */
function peopleIn(firm: Organization, owner: string, chosen: Helper[]): Listed[] {
  const people = new Map<string, Listed>();
  for (const one of firm.positions)
    if (one.semester === firm.semester && !people.has(one.memberId))
      people.set(one.memberId, { id: one.memberId, name: one.name, words: one.office || firm.positionNames[one.position] || "" });
  for (const project of firm.projects)
    if (project.semester === firm.semester)
      for (const one of project.team)
        if (!people.has(one.memberId))
          people.set(one.memberId, { id: one.memberId, name: one.name, words: `${firm.roleNames[one.role] ?? "On the team"} for ${project.client}` });
  // Someone named earlier stays in the list, so they can be taken off it.
  for (const one of chosen) if (!people.has(one.id)) people.set(one.id, { ...one, words: "Not in this semester's list" });
  people.delete(owner);
  return [...people.values()].sort((a, b) => a.name.localeCompare(b.name));
}

function Choose({
  form,
  onSaved,
  onCancel,
}: {
  form: { id: string; owner: Helper; helpers: Helper[] };
  onSaved: (helpers: Helper[]) => void;
  onCancel: () => void;
}) {
  const [people, setPeople] = useState<Listed[] | null>(null);
  const [chosen, setChosen] = useState<Helper[]>(form.helpers);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let showing = true;
    fetch("/__slice/organization")
      .then((answer) => (answer.ok ? answer.json() : Promise.reject(new Error())))
      .then(
        (firm: Organization) => showing && setPeople(peopleIn(firm, form.owner.id, form.helpers)),
        () => showing && setError("Slice OS did not say who is at Slice this semester. Close this and try again."),
      );
    return () => {
      showing = false;
    };
  }, []);

  async function save() {
    setBusy(true);
    setError("");
    try {
      const told = await setHelpers(form.id, chosen);
      onSaved(told.form.helpers);
    } catch (problem) {
      setError((problem as Error).message);
      setBusy(false);
    }
  }
  const has = (id: string) => chosen.some((one) => one.id === id);

  return (
    <form
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        void save();
      }}
    >
      {error && <Notice kind="error">{error}</Notice>}
      {people === null && !error && <p>Asking Slice OS who is at Slice this semester…</p>}
      {people?.length === 0 && (
        <>
          <p>Slice OS shows this app nobody but you, so there is nobody to name.</p>
          <p className="cb-fine">A helper has to hold a position or sit on a project team this semester.</p>
        </>
      )}
      {people && people.length > 0 && (
        <>
          <p className="cb-fine">
            The people Slice OS says hold a position or sit on a project team this semester. Name up to {MOST}.
          </p>
          <div className="cb-people">
            {people.map((one) => (
              <label className="cb-check" key={one.id}>
                <input
                  type="checkbox"
                  checked={has(one.id)}
                  disabled={!has(one.id) && chosen.length >= MOST}
                  onChange={(event) =>
                    setChosen(event.target.checked ? [...chosen, { id: one.id, name: one.name }] : chosen.filter((kept) => kept.id !== one.id))
                  }
                />
                <Person name={one.name} size={28} />
                <span>
                  {one.name}
                  <small>{one.words}</small>
                </span>
              </label>
            ))}
          </div>
        </>
      )}
      <div className="cb-actions">
        {people && people.length > 0 && (
          <Button type="submit" disabled={busy}>
            Save helpers
          </Button>
        )}
        <Button kind="secondary" onClick={onCancel}>
          {people?.length === 0 ? "Close" : "Cancel"}
        </Button>
      </div>
    </form>
  );
}

export function Helpers({
  form,
  onChanged,
}: {
  form: { id: string; owner: Helper; helpers: Helper[] };
  onChanged: (helpers: Helper[]) => void;
}) {
  const [choosing, setChoosing] = useState(false);
  return (
    <Card title="Helpers">
      <p>Helpers can change this form and read its answers. They cannot delete it or name helpers.</p>
      {form.helpers.length === 0 ? (
        <p className="cb-fine">Nobody helps with this form yet.</p>
      ) : (
        <ul className="cb-helpers">
          {form.helpers.map((one) => (
            <li key={one.id}>
              <Person name={one.name} size={28} />
              <span>{one.name}</span>
            </li>
          ))}
        </ul>
      )}
      <div className="cb-actions">
        <Button kind="secondary" onClick={() => setChoosing(true)}>
          Choose helpers
        </Button>
      </div>
      <Dialog open={choosing} title="Choose helpers" onClose={() => setChoosing(false)}>
        {choosing && (
          <Choose
            form={form}
            onCancel={() => setChoosing(false)}
            onSaved={(helpers) => {
              onChanged(helpers);
              setChoosing(false);
            }}
          />
        )}
      </Dialog>
    </Card>
  );
}
