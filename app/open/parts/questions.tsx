// Draws a form's questions for someone to answer. It is under open/ because the screen for
// people outside Slice may import only from there; the members' screens use it from here too,
// so a form looks the same wherever it is filled in. Its styles are in open/app.css.
import { useId } from "react";
import type { ReactNode } from "react";

export type Choice = { id: string; label: string; removed?: boolean };
export type Question = {
  id: string;
  kind: "short" | "long" | "one" | "any" | "yesno" | "number" | "scale" | "date" | "email";
  label: string;
  help: string;
  required: boolean;
  removed?: boolean;
  choices?: Choice[];
  min?: number | null;
  max?: number | null;
  top?: 5 | 10;
  low?: string;
  high?: string;
};
/** What is on the page while someone answers. A number is kept as the text they typed. */
export type Typed = Record<string, string | boolean | number | string[] | undefined>;
export type Problem = { question: string; message: string };

/**
 * The answers as the server takes them: text trimmed, a number as a number, and nothing at all
 * for a question left empty. What is not a number is sent as typed, so the server says so.
 */
export function toSend(questions: readonly Question[], typed: Typed): Record<string, unknown> {
  const answers: Record<string, unknown> = {};
  for (const question of questions) {
    const value = typed[question.id];
    if (value === undefined || value === null) continue;
    if (typeof value === "string") {
      const text = value.trim();
      if (text === "") continue;
      answers[question.id] = question.kind === "number" && Number.isFinite(Number(text)) ? Number(text) : text;
    } else if (Array.isArray(value)) {
      if (value.length) answers[question.id] = value;
    } else answers[question.id] = value;
  }
  return answers;
}

/** Answers the server kept, as they go back on the page to be changed. */
export function toTyped(questions: readonly Question[], kept: Record<string, unknown>): Typed {
  const typed: Typed = {};
  for (const question of questions) {
    const value = kept[question.id];
    if (value === undefined || value === null) continue;
    typed[question.id] = question.kind === "number" ? String(value) : (value as Typed[string]);
  }
  return typed;
}

const LONGEST = { short: 500, long: 5000, email: 254 } as const;

function One({
  question,
  value,
  set,
  problem,
  disabled,
  tools,
}: {
  question: Question;
  value: Typed[string];
  set: (value: Typed[string]) => void;
  problem?: string;
  disabled: boolean;
  tools?: ReactNode;
}) {
  const id = useId();
  const helpId = `${id}-help`;
  const problemId = `${id}-problem`;
  const scaleId = `${id}-ends`;
  const ends =
    question.kind === "scale" && (question.low || question.high)
      ? [question.low && `1 is ${question.low}`, question.high && `${question.top} is ${question.high}`].filter(Boolean).join(", ") + "."
      : "";
  const described = [question.help && helpId, ends && scaleId, problem && problemId].filter(Boolean).join(" ") || undefined;
  const wording = (
    <>
      {question.label}
      {question.required && <span className="cb-must"> (required)</span>}
    </>
  );
  const notes = (
    <>
      {question.help && (
        <p className="cb-help" id={helpId}>
          {question.help}
        </p>
      )}
      {ends && (
        <p className="cb-help" id={scaleId}>
          {ends}
        </p>
      )}
    </>
  );
  const said = problem && (
    <p className="cb-problem" id={problemId}>
      {problem}
    </p>
  );
  const common = {
    disabled,
    "aria-describedby": described,
    "aria-invalid": problem ? true : undefined,
  } as const;

  // A question with choices is a group of buttons under its wording.
  if (question.kind === "one" || question.kind === "any" || question.kind === "yesno" || question.kind === "scale") {
    const options: { key: string; label: string; value: string | boolean | number }[] =
      question.kind === "yesno"
        ? [
            { key: "yes", label: "Yes", value: true },
            { key: "no", label: "No", value: false },
          ]
        : question.kind === "scale"
          ? Array.from({ length: question.top ?? 5 }, (_, at) => ({ key: String(at + 1), label: String(at + 1), value: at + 1 }))
          : (question.choices ?? []).filter((choice) => !choice.removed).map((choice) => ({ key: choice.id, label: choice.label, value: choice.id }));
    const many = question.kind === "any";
    const chosen = many ? (Array.isArray(value) ? value : []) : [];
    return (
      <div className="cb-q">
        <fieldset
          disabled={disabled}
          aria-describedby={described}
          // One choice from several is a radio group, which can be required and can be wrong.
          {...(many ? {} : { role: "radiogroup", "aria-required": question.required, "aria-invalid": problem ? true : undefined })}
        >
          <legend className="cb-q-label">{wording}</legend>
          {notes}
          <div className={question.kind === "scale" ? "cb-options cb-scale" : "cb-options"}>
            {options.map((option) => (
              <label className="cb-option" key={option.key}>
                {many ? (
                  <input
                    type="checkbox"
                    checked={chosen.includes(option.value as string)}
                    onChange={(event) =>
                      set(event.target.checked ? [...chosen, option.value as string] : chosen.filter((one) => one !== option.value))
                    }
                  />
                ) : (
                  <input
                    type="radio"
                    name={id}
                    required={question.required}
                    checked={value === option.value}
                    onChange={() => set(option.value)}
                  />
                )}
                <span>{option.label}</span>
              </label>
            ))}
          </div>
          {!many && !question.required && !disabled && value !== undefined && (
            <button type="button" className="cb-clear" onClick={() => set(undefined)}>
              Clear this answer
            </button>
          )}
        </fieldset>
        {said}
        {tools && <div className="cb-q-tools">{tools}</div>}
      </div>
    );
  }

  const text = typeof value === "string" ? value : "";
  const typing = { id, value: text, required: question.required, ...common };
  return (
    <div className="cb-q">
      <label className="cb-q-label" htmlFor={id}>
        {wording}
      </label>
      {notes}
      {question.kind === "long" ? (
        <textarea {...typing} rows={5} maxLength={LONGEST.long} onChange={(event) => set(event.target.value)} />
      ) : (
        <input
          {...typing}
          type={question.kind === "email" ? "email" : question.kind === "date" ? "date" : "text"}
          inputMode={question.kind === "number" ? "decimal" : undefined}
          autoComplete={question.kind === "email" ? "email" : "off"}
          maxLength={question.kind === "short" ? LONGEST.short : question.kind === "email" ? LONGEST.email : undefined}
          className={question.kind === "number" || question.kind === "date" ? "cb-narrow" : undefined}
          onChange={(event) => set(event.target.value)}
        />
      )}
      {said}
      {tools && <div className="cb-q-tools">{tools}</div>}
    </div>
  );
}

/**
 * A form's questions. `answers` is what is on the page and `onChange` is given all of it again
 * after each change. `problems` are the server's, each shown at its question. The browser's own
 * hints (required, email, a length) are for convenience: the server is what checks an answer.
 * `tools` puts something under each question, which is how the builder adds its buttons.
 */
export function Questions({
  form,
  answers,
  onChange,
  problems = [],
  disabled = false,
  tools,
}: {
  form: { questions: readonly Question[] };
  answers: Typed;
  onChange: (answers: Typed) => void;
  problems?: readonly Problem[];
  disabled?: boolean;
  tools?: (question: Question, at: number) => ReactNode;
}) {
  const shown = form.questions.filter((question) => !question.removed);
  return (
    <div className="cb-form">
      {shown.map((question, at) => (
        <One
          key={question.id}
          question={question}
          value={answers[question.id]}
          set={(value) => onChange({ ...answers, [question.id]: value })}
          problem={problems.find((problem) => problem.question === question.id)?.message}
          disabled={disabled}
          tools={tools?.(question, at)}
        />
      ))}
    </div>
  );
}
