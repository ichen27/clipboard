// What every browser test needs: choosing who is using the app, and the two checks every screen
// has to pass. Everyone here is made up.
import AxeBuilder from "@axe-core/playwright";
import { expect, type Page } from "@playwright/test";

/** The preview's made-up people. "nobody" is someone who is not signed in to Slice OS. */
export type Who = "avery" | "riley" | "sam" | "jordan" | "nobody";

/** From here on, this browser is `who`: Avery runs the app, the others are plain members. */
export async function actAs(page: Page, who: Who): Promise<void> {
  const answered = await page.request.get(`/__as/${who}`);
  expect(answered.status()).toBe(204);
}

/** The page as it stands breaks no WCAG 2.1 A or AA rule that can be checked by a machine. */
export async function accessible(page: Page): Promise<void> {
  const found = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
  expect(found.violations.map((one) => `${one.id}: ${one.nodes.map((node) => node.target.join(" ")).join(", ")}`)).toEqual([]);
}

/** Nothing on the page is wider than the window. */
export async function noSidewaysScroll(page: Page): Promise<void> {
  const [content, window] = await page.evaluate(() => [
    document.documentElement.scrollWidth,
    document.documentElement.clientWidth,
  ]);
  expect(content).toBeLessThanOrEqual(window);
}

/** A phone held upright. */
export const PHONE = { width: 390, height: 844 };

/** A desktop window. */
export const DESK = { width: 1280, height: 800 };

/**
 * Keeps a picture of the screen as it stands, under .preview/screens/, for the repository's
 * docs: the screen itself, without the app's bar, or the whole open page with its foot line.
 */
export async function picture(page: Page, name: string): Promise<void> {
  await page.locator(".slice-open, main").first().screenshot({ path: `.preview/screens/${name}.png` });
}

/** Makes a form from the list of forms and lands in its builder. Answers the form's ID. */
export async function makeForm(
  page: Page,
  title: string,
  kind: "members with names" | "members, anonymous" | "anyone" = "members with names",
): Promise<string> {
  await page.goto("/");
  await page.getByRole("button", { name: "New form" }).click();
  const dialog = page.getByRole("dialog", { name: "New form" });
  await dialog.getByLabel("Title").fill(title);
  if (kind === "anyone") await dialog.getByLabel("Who fills it in").selectOption("anyone");
  if (kind === "members, anonymous") await dialog.getByLabel("Names").selectOption("anonymous");
  await dialog.getByRole("button", { name: "Make the form" }).click();
  await expect(page.getByRole("heading", { name: title, level: 1 })).toBeVisible();
  return new URL(page.url()).searchParams.get("f")!;
}

/** Adds a question in the builder. Choices are written for the two kinds that need them. */
export async function addQuestion(
  page: Page,
  kind: string,
  wording: string,
  more: { choices?: string[]; required?: boolean } = {},
): Promise<void> {
  await page.getByRole("button", { name: "Add a question" }).click();
  const dialog = page.getByRole("dialog", { name: "New question" });
  await dialog.getByLabel("Kind").selectOption({ label: kind });
  await dialog.getByLabel("Question", { exact: true }).fill(wording);
  for (const [at, choice] of (more.choices ?? []).entries()) {
    if (at >= 2) await dialog.getByRole("button", { name: "Add a choice" }).click();
    await dialog.getByLabel(`Choice ${at + 1}`, { exact: true }).fill(choice);
  }
  if (more.required) await dialog.getByLabel("People must answer this").check();
  await dialog.getByRole("button", { name: "Done" }).click();
  await expect(dialog).toBeHidden();
}

/** The questions' wordings, in the order the screen shows them: await expect(wordings(page)).toHaveText([...]). */
export const wordings = (page: Page) => page.locator(".cb-q-label");

/** A question as the server keeps one, with an ID made from its place. */
export function q(at: number, kind: string, label: string, more: Record<string, unknown> = {}) {
  return { id: `q${at}aaaaaa`, kind, label, help: "", required: false, removed: false, ...more };
}
/** Choices with IDs made from their place: c1aaaaaa, c2aaaaaa. */
export const choices = (...labels: string[]) => labels.map((label, at) => ({ id: `c${at + 1}aaaaaa`, label, removed: false }));

/**
 * Makes a form straight through the app's routes, as whoever the browser is now, and opens it
 * unless told otherwise. For tests that are about what happens after a form is built.
 */
export async function seedForm(
  page: Page,
  form: {
    title: string;
    audience?: "members" | "anyone";
    named?: boolean;
    questions: ReturnType<typeof q>[];
    purpose?: string;
    thanks?: string;
    description?: string;
    state?: "draft" | "open" | "closed";
  },
): Promise<string> {
  const audience = form.audience ?? "members";
  const named = audience === "members" && (form.named ?? true);
  const made = await page.request.post("/api/forms", { data: { title: form.title, audience, named } });
  expect(made.status()).toBe(200);
  const id = (await made.json()).form.id as string;
  const saved = await page.request.put(`/api/forms/${id}`, {
    data: {
      title: form.title,
      audience,
      named,
      body: { description: form.description ?? "", purpose: form.purpose ?? "", thanks: form.thanks ?? "", questions: form.questions },
    },
  });
  expect(saved.status()).toBe(200);
  const state = form.state ?? "open";
  if (state !== "draft") expect((await page.request.post(`/api/forms/${id}/state`, { data: { state: "open" } })).status()).toBe(200);
  if (state === "closed") expect((await page.request.post(`/api/forms/${id}/state`, { data: { state: "closed" } })).status()).toBe(200);
  return id;
}
