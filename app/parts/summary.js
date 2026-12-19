// Counts up a form's answers for the Summary tab.
// Plain JavaScript with no imports, so the screens and the tests share it.

const LATEST = 5;
const average = (numbers) => (numbers.length ? numbers.reduce((sum, one) => sum + one, 0) / numbers.length : null);

/** One question's part of the summary. An answer that does not fit the question is passed over. */
function told(question, given) {
  const base = { id: question.id, kind: question.kind, label: question.label };
  const choices = question.choices ?? [];
  switch (question.kind) {
    case "one":
    case "any": {
      const tally = new Map(choices.map((choice) => [choice.id, 0]));
      let answered = 0;
      for (const answer of given) {
        const chosen = question.kind === "one" ? (typeof answer === "string" ? [answer] : []) : Array.isArray(answer) ? answer : [];
        const known = [...new Set(chosen)].filter((id) => tally.has(id));
        for (const id of known) tally.set(id, tally.get(id) + 1);
        if (known.length) answered += 1;
      }
      // A removed choice is listed only when someone chose it.
      const counts = choices
        .filter((choice) => !choice.removed || tally.get(choice.id) > 0)
        .map((choice) => ({ id: choice.id, label: choice.label, count: tally.get(choice.id) }));
      return { ...base, answered, counts };
    }
    case "yesno": {
      const yes = given.filter((answer) => answer === true).length;
      const no = given.filter((answer) => answer === false).length;
      return {
        ...base,
        answered: yes + no,
        counts: [
          { id: "yes", label: "Yes", count: yes },
          { id: "no", label: "No", count: no },
        ],
      };
    }
    case "scale": {
      const top = Number.isInteger(question.top) ? question.top : 5;
      const fits = given.filter((answer) => Number.isInteger(answer) && answer >= 1 && answer <= top);
      const counts = Array.from({ length: top }, (_, step) => ({
        id: String(step + 1),
        label: String(step + 1),
        count: fits.filter((answer) => answer === step + 1).length,
      }));
      return { ...base, answered: fits.length, counts, average: average(fits), outside: given.length - fits.length };
    }
    case "number": {
      const fits = given.filter((answer) => typeof answer === "number" && Number.isFinite(answer));
      return {
        ...base,
        answered: fits.length,
        lowest: fits.length ? Math.min(...fits) : null,
        average: average(fits),
        highest: fits.length ? Math.max(...fits) : null,
      };
    }
    default: {
      const fits = given.filter((answer) => typeof answer === "string" && answer !== "");
      return { ...base, answered: fits.length, latest: fits.slice(-LATEST).reverse() };
    }
  }
}

/**
 * What the answers say, question by question.
 * `form` is a form as the app's server sends it; `answers` are its answers.
 * Removed questions are left out: their answers are still in the table and the CSV.
 */
export function summarize(form, answers) {
  // Oldest first where the answers carry a time, so "latest" means latest.
  const ordered = answers
    .map((answer, place) => ({ answer, place }))
    .sort((a, b) => (a.answer.at && b.answer.at ? a.answer.at.localeCompare(b.answer.at) : 0) || a.place - b.place)
    .map((one) => one.answer);
  const times = ordered.map((answer) => answer.at).filter(Boolean);
  const questions = (form.body?.questions ?? [])
    .filter((question) => !question.removed)
    .map((question) =>
      told(
        question,
        ordered.map((answer) => (answer.answers ?? {})[question.id]).filter((answer) => answer !== undefined && answer !== null),
      ),
    );
  return { count: answers.length, last: times.length ? times.reduce((a, b) => (a > b ? a : b)) : null, questions };
}
