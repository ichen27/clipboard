// The app's own server routes, one function each. Each resolves to the route's JSON, or rejects
// with an Error whose message is the server's sentence, ready to show the person.

async function ask(method, path, body) {
  let response;
  try {
    response = await fetch(path, {
      method,
      headers: body === undefined ? {} : { "Content-Type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw new Error("Could not reach Slice OS. Check your connection and try again.");
  }
  const told = await response.json().catch(() => null);
  if (!response.ok) {
    const error = new Error(typeof told?.error === "string" ? told.error : "Something went wrong. Try again.");
    error.status = response.status;
    throw error;
  }
  return told;
}
const at = (id) => `/api/forms/${encodeURIComponent(id)}`;

export const listForms = () => ask("GET", "/api/forms");
export const makeForm = (form) => ask("POST", "/api/forms", form);
export const readForm = (id) => ask("GET", at(id));
export const saveForm = (id, form) => ask("PUT", at(id), form);
export const setState = (id, state) => ask("POST", `${at(id)}/state`, { state });
export const setHelpers = (id, helpers) => ask("PUT", `${at(id)}/helpers`, { helpers });
export const deleteForm = (id) => ask("DELETE", at(id));

export const readFill = (id) => ask("GET", `/api/fill/${encodeURIComponent(id)}`);
export const sendFill = (id, answers) => ask("POST", `/api/fill/${encodeURIComponent(id)}`, { answers });

export const readAnswers = (id, after = "") =>
  ask("GET", `${at(id)}/answers${after ? `?after=${encodeURIComponent(after)}` : ""}`);
export const deleteAnswer = (id, answer) => ask("DELETE", `${at(id)}/answers/${encodeURIComponent(answer)}`);
export const clearAnswers = (id) => ask("DELETE", `${at(id)}/answers`);

export const listAll = () => ask("GET", "/api/all");
export const closeAny = (id) => ask("POST", `/api/all/${encodeURIComponent(id)}/close`);
export const deleteAny = (id) => ask("DELETE", `/api/all/${encodeURIComponent(id)}`);
