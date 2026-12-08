// Runs the app's server code as Slice OS would: the one module Slice OS builds from
// app/server.ts, asked with the headers Slice OS sets, on a local database of the app's own.
// Everyone here is made up.
import { Miniflare, convertV4MiniflareOptions } from "miniflare";
import { build } from "../../scripts/build.mjs";

/** The app's own address. A request that changes something is accepted only from it. */
export const ORIGIN = "https://clipboard.apps.example.test";

/** A member who can open the app. */
export const member = (id, name) => ({ id, name, manager: false });
/** One of the people who run the app: an owner or editor of it on Slice OS. */
export const manager = (id, name) => ({ id, name, manager: true });
/** Someone outside Slice, at an open address. Slice OS says nothing of who they are. */
export const OUTSIDE = Symbol("outside");

let built;
/** The server module, built once for a test file. */
function worker() {
  built ??= build().then(
    async ({ server }) =>
      (await import(`data:text/javascript;base64,${Buffer.from(server).toString("base64")}`)).default,
  );
  return built;
}

/** A fresh database and the app answering on it. Call close() when the test is over. */
export async function startApp() {
  const app = await worker();
  const runtime = new Miniflare(
    convertV4MiniflareOptions({
      modules: true,
      script: "export default { fetch() { return new Response('ok') } }",
      compatibilityDate: "2026-10-02",
      d1Databases: ["DB"],
    }),
  );
  const db = await runtime.getD1Database("DB");

  /** One request, as `who`. Answers { status, body }, the body read as JSON when it is JSON. */
  async function ask(who, method, path, body) {
    const headers = new Headers();
    if (who === OUTSIDE) headers.set("X-Slice-Outside", "true");
    else {
      headers.set("X-Slice-Member-Id", who.id);
      headers.set("X-Slice-Member-Name", encodeURIComponent(who.name));
      headers.set("X-Slice-Manager", String(who.manager));
      headers.set("X-Slice-Powers", "");
    }
    if (method !== "GET") headers.set("Origin", ORIGIN);
    if (body !== undefined) headers.set("Content-Type", "application/json");
    const response = await app.fetch(
      new Request(ORIGIN + path, {
        method,
        headers,
        body: body === undefined ? undefined : typeof body === "string" ? body : JSON.stringify(body),
      }),
      { DB: db },
    );
    const text = await response.text();
    try {
      return { status: response.status, body: JSON.parse(text) };
    } catch {
      return { status: response.status, body: text };
    }
  }

  return { ask, db, close: () => runtime.dispose() };
}
