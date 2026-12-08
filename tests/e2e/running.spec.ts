import { expect, test } from "@playwright/test";
import { DESK, PHONE, accessible, actAs, noSidewaysScroll, picture, q, seedForm } from "./helpers";

const ONE = [q(1, "short", "One word for this semester")];

test("Avery names Riley a helper, and Riley can then change the form and read its answers", async ({ page }) => {
  await actAs(page, "avery");
  const id = await seedForm(page, { title: "Eboard pulse check", questions: ONE });
  await actAs(page, "sam");
  expect(await (await page.request.post(`/api/fill/${id}`, { data: { answers: { q1aaaaaa: "Busy" } } })).json()).toEqual({ sent: true });

  // Before she is named, the form is not there for Riley.
  await actAs(page, "riley");
  await page.goto(`/answers?f=${id}`);
  await expect(page.getByRole("alert")).toHaveText("There is no form here.");

  await actAs(page, "avery");
  await page.setViewportSize(DESK);
  await page.goto(`/edit?f=${id}`);
  const card = page.getByRole("region", { name: "Helpers" });
  await expect(card.getByText("Nobody helps with this form yet.")).toBeVisible();
  await card.getByRole("button", { name: "Choose helpers" }).click();
  const dialog = page.getByRole("dialog", { name: "Choose helpers" });
  // This semester's people, once each, and not the owner herself.
  await expect(dialog.getByRole("checkbox")).toHaveCount(5);
  await expect(dialog.getByRole("checkbox", { name: /Avery Alder/ })).toHaveCount(0);
  await expect(dialog.getByRole("checkbox", { name: /Priya Nair/ })).toBeVisible();
  await accessible(page);
  await picture(page, "helpers-desktop");
  await dialog.getByRole("checkbox", { name: /Riley Reyes/ }).check();
  await dialog.getByRole("button", { name: "Save helpers" }).click();
  await expect(dialog).toBeHidden();
  await expect(card.getByText("Riley Reyes")).toBeVisible();
  await accessible(page);

  // Riley finds it in her list, reads the answers, and can change it, but not delete it or name helpers.
  await actAs(page, "riley");
  await page.goto("/");
  const row = page.getByRole("listitem").filter({ hasText: "Eboard pulse check" });
  await expect(row.getByText("You help with this form")).toBeVisible();
  await row.getByRole("link", { name: "Answers to Eboard pulse check" }).click();
  await page.getByRole("button", { name: "Table" }).click();
  await expect(page.getByRole("row").filter({ hasText: "Sam Okafor" })).toContainText("Busy");
  await page.getByRole("link", { name: "Edit this form" }).click();
  await expect(page.getByRole("heading", { name: "Eboard pulse check", level: 1 })).toBeVisible();
  await expect(page.getByText("This form is Avery Alder's. You help with it.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Delete this form" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Choose helpers" })).toHaveCount(0);
  await page.getByLabel("Title", { exact: true }).fill("Eboard pulse check, week 2");
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page.getByText("Saved.")).toBeVisible();

  // Avery takes her off again, and the form is gone for Riley.
  await actAs(page, "avery");
  await page.goto(`/edit?f=${id}`);
  await page.getByRole("button", { name: "Choose helpers" }).click();
  await dialog.getByRole("checkbox", { name: /Riley Reyes/ }).uncheck();
  await dialog.getByRole("button", { name: "Save helpers" }).click();
  await expect(page.getByRole("region", { name: "Helpers" }).getByText("Nobody helps with this form yet.")).toBeVisible();
  await actAs(page, "riley");
  await page.goto(`/edit?f=${id}`);
  await expect(page.getByRole("alert")).toHaveText("There is no form here.");
});

test("a member Slice OS shows nobody else is told why there is nobody to name", async ({ page }) => {
  await actAs(page, "jordan");
  const id = await seedForm(page, { title: "Jordan's own", questions: ONE });
  await page.goto(`/edit?f=${id}`);
  await page.getByRole("button", { name: "Choose helpers" }).click();
  const dialog = page.getByRole("dialog", { name: "Choose helpers" });
  await expect(dialog.getByText("Slice OS shows this app nobody but you, so there is nobody to name.")).toBeVisible();
  await expect(dialog.getByRole("checkbox")).toHaveCount(0);
  await accessible(page);
});

test("the screen of every form is for the people who run the app", async ({ page }) => {
  await actAs(page, "sam");
  const id = await seedForm(page, { title: "Sam's snack survey", named: false, questions: ONE });
  await actAs(page, "riley");
  expect(await (await page.request.post(`/api/fill/${id}`, { data: { answers: { q1aaaaaa: "Pretzels" } } })).json()).toEqual({ sent: true });

  // Sam is a plain member: no link to the screen, and the screen says who it is for.
  await actAs(page, "sam");
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Forms", level: 1 })).toBeVisible();
  await expect(page.getByRole("link", { name: "All forms" })).toHaveCount(0);
  await page.goto("/all");
  await expect(page.getByText("This screen is for the people who run the app.")).toBeVisible();
  await expect(page.getByText("Sam's snack survey")).toHaveCount(0);
  await accessible(page);

  // Avery runs the app: she sees Sam's form with its owner and its count, and can close it.
  await actAs(page, "avery");
  await page.setViewportSize(DESK);
  await page.goto("/");
  await page.getByRole("link", { name: "All forms" }).click();
  await expect(page.getByRole("heading", { name: "All forms", level: 1 })).toBeVisible();
  const row = page.getByRole("listitem").filter({ hasText: "Sam's snack survey" });
  await expect(row).toContainText("Sam Okafor");
  await expect(row).toContainText("For members, anonymous");
  await expect(row).toContainText("1 answer");
  await expect(row.getByText("Open", { exact: true })).toBeVisible();
  // Nothing here leads to another member's answers or into their form.
  await expect(row.getByRole("link")).toHaveCount(0);
  await accessible(page);
  await noSidewaysScroll(page);
  await picture(page, "all-forms-desktop");
  await page.setViewportSize(PHONE);
  await accessible(page);
  await noSidewaysScroll(page);

  await row.getByRole("button", { name: "Close" }).click();
  await expect(row.getByText("Closed", { exact: true })).toBeVisible();
  await expect(row.getByRole("button", { name: "Close" })).toHaveCount(0);
  // And it is closed for the person filling it in.
  await actAs(page, "jordan");
  await page.goto(`/fill?f=${id}`);
  await expect(page.getByRole("heading", { name: "This form is closed.", level: 1 })).toBeVisible();

  // Deleting says what goes with it.
  await actAs(page, "avery");
  await page.goto("/all");
  await row.getByRole("button", { name: "Delete" }).click();
  const dialog = page.getByRole("dialog", { name: "Delete this form" });
  await expect(dialog.getByText("This deletes Sam Okafor's form “Sam's snack survey” and its 1 answer. It cannot be undone.")).toBeVisible();
  await accessible(page);
  await dialog.getByRole("button", { name: "Delete the form" }).click();
  await expect(page.getByText("Sam's snack survey")).toHaveCount(0);
  await actAs(page, "sam");
  await page.goto(`/edit?f=${id}`);
  await expect(page.getByRole("alert")).toHaveText("There is no form here.");
});

test("the app has its icon, and counts what it says it counts", async ({ page }) => {
  await actAs(page, "avery");
  const icon = await page.request.get("/icon.svg");
  expect(icon.status()).toBe(200);
  expect(icon.headers()["content-type"]).toContain("image/svg+xml");
  for (const event of ["form_made", "form_opened", "answer_sent"])
    expect((await page.request.post(`/__slice/count?event=${event}`)).status()).toBe(204);
  expect((await page.request.post("/__slice/count?event=form_deleted")).status()).toBe(400);
});
