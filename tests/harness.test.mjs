import assert from "node:assert/strict";
import { test } from "node:test";
import { build } from "../scripts/build.mjs";
import { OUTSIDE, member, startApp } from "./helpers/app.mjs";

test("Slice OS builds the app, with a page for people outside Slice", async () => {
  const built = await build();
  assert.ok(built.files.some((file) => file.path === "index.html"));
  assert.ok(built.files.some((file) => file.path === "open/index.html"));
  assert.deepEqual(built.openScreens, ["form"]);
  assert.equal(typeof built.server, "string");
});

test("a member screen may import a file under open/", async () => {
  // app/screens/home.tsx imports "../open/parts/questions.tsx"; the build did not refuse it.
  const texts = (await build()).files.map((file) => new TextDecoder().decode(file.body));
  assert.ok(texts.some((text) => text.includes("open/parts/questions")));
});

test("the server code answers a member on a local database", async (t) => {
  const app = await startApp();
  t.after(() => app.close());
  const told = await app.ask(member("m1", "Avery Alder"), "GET", "/api/forms");
  assert.deepEqual([told.status, told.body], [200, { forms: [] }]);
});

test("an outside request to a member address is refused", async (t) => {
  const app = await startApp();
  t.after(() => app.close());
  assert.equal((await app.ask(OUTSIDE, "GET", "/api/forms")).status, 403);
});
