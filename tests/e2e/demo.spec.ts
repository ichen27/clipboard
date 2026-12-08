import { expect, test } from "@playwright/test";
import { DESK, PHONE, accessible, actAs, noSidewaysScroll, picture } from "./helpers";

test("the demo shows a made-up form's answers, takes a new one and a deletion, and sends nothing", async ({ page }) => {
  const sent: string[] = [];
  page.on("request", (request) => {
    const path = new URL(request.url()).pathname;
    if (path.startsWith("/api/")) sent.push(`${request.method()} ${path}`);
  });
  await actAs(page, "riley");
  sent.length = 0;
  await page.setViewportSize(DESK);
  await page.goto("/demo");
  await expect(page.getByText("10 answers.", { exact: false })).toBeVisible();
  await expect(page.locator(".cb-summary").getByText("Both nights")).toBeVisible();
  await accessible(page);
  await noSidewaysScroll(page);
  await picture(page, "demo-desktop");

  await page.getByRole("button", { name: "Table", exact: true }).click();
  await page.getByLabel("Filter").fill("nuts");
  await expect(page.getByText("2 of 10 answers")).toBeVisible();
  await page.getByRole("button", { name: /^Open answer 1/ }).click();
  await page.getByRole("button", { name: "Delete this answer" }).click();
  await page.getByRole("button", { name: "Yes, delete it" }).click();
  await expect(page.getByText("9 answers.", { exact: false })).toBeVisible();

  await page.getByRole("button", { name: "Fill it in", exact: true }).click();
  await page.getByRole("button", { name: "Send", exact: true }).click();
  await expect(page.getByText("Answer this question.")).toHaveCount(2);
  await accessible(page);
  await page.getByLabel(/What should we call you/).fill("Alex");
  await page.getByLabel("Saturday").check();
  await page.getByRole("button", { name: "Send", exact: true }).click();
  await expect(page.getByText("Thanks. See you at the lake.", { exact: false })).toBeVisible();
  await expect(page.getByText("10 answers.", { exact: false })).toBeVisible();

  await page.setViewportSize(PHONE);
  await page.getByRole("button", { name: "Start over" }).click();
  await noSidewaysScroll(page);
  await accessible(page);
  expect(sent).toEqual([]);
});
