import { expect, test } from "@playwright/test";
import { accessible, actAs, noSidewaysScroll } from "./helpers";

const FOOT = "A page made by a member of Slice Consulting. Nobody at Slice will ask for your password here.";

test("a member opens the app and sees their forms", async ({ page }) => {
  await actAs(page, "avery");
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Forms", level: 1 })).toBeVisible();
  await accessible(page);
  await noSidewaysScroll(page);
});

test("the preview says who is using the app, as Slice OS would", async ({ page }) => {
  await actAs(page, "avery");
  expect(await (await page.request.get("/__slice/me")).json()).toMatchObject({ name: "Avery Alder", manager: true });
  await actAs(page, "riley");
  expect(await (await page.request.get("/__slice/me")).json()).toMatchObject({ name: "Riley Reyes", manager: false });
  const firm = await (await page.request.get("/__slice/organization")).json();
  expect(firm.positions.map((one: { name: string }) => one.name)).toContain("Sam Okafor");
});

test("someone who is not signed in gets an open page and nothing else", async ({ page }) => {
  await actAs(page, "nobody");
  await page.goto("/open/form?f=nothing");
  await expect(page.getByRole("heading", { name: "There is no form here." })).toBeVisible();
  await expect(page.getByText(FOOT)).toBeVisible();
  await accessible(page);
  await noSidewaysScroll(page);
  // Everything that is not open is closed to them, as it is at Slice OS.
  expect((await page.request.get("/__slice/me")).status()).toBe(401);
  expect((await page.request.get("/api/forms")).status()).toBe(401);
  expect((await page.request.get("/", { headers: { Accept: "text/html" } })).status()).toBe(401);
});

test("an open address is answered as an outsider's, whoever asks", async ({ page }) => {
  await actAs(page, "avery");
  // The app's server refuses an outsider everything but its open routes; it is asked as one here.
  const open = await page.request.get("/api/open/forms/nothing1");
  expect([open.status(), await open.json()]).toEqual([404, { error: "There is no form here." }]);
  expect(open.headers()["x-robots-tag"]).toContain("noindex");
});

test("the preview can play a busy page", async ({ page }) => {
  await page.request.get("/__busy/on");
  const busy = await page.request.get("/api/open/forms/nothing1");
  expect([busy.status(), await busy.json()]).toEqual([429, { error: "This page is busy. Try again in a minute." }]);
  await page.request.get("/__busy/off");
  expect((await page.request.get("/api/open/forms/nothing1")).status()).toBe(404);
});

test("every answer carries the browser rules Slice OS sets", async ({ page }) => {
  await actAs(page, "avery");
  const answered = await page.request.get("/");
  expect(answered.headers()["content-security-policy"]).toContain("default-src 'self'");
  expect(answered.headers()["content-security-policy"]).toContain("connect-src 'self'");
});
