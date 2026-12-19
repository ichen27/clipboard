import { expect, test } from "@playwright/test";
import { DESK, PHONE, accessible, actAs, addQuestion, makeForm, noSidewaysScroll, picture, q, seedForm, wordings } from "./helpers";

const NINE = [
  ["Short answer", "Your name"],
  ["Paragraph", "What should we change?"],
  ["Choose one", "Which day suits you?"],
  ["Choose any", "Which activities?"],
  ["Yes or no", "Are you coming?"],
  ["Number", "Seats in your car"],
  ["Scale", "How was last year?"],
  ["Date", "When can you leave?"],
  ["Email address", "Where do we write to you?"],
] as const;

test.beforeEach(async ({ page }) => {
  await actAs(page, "avery");
});

test("a member with no forms is told what to do", async ({ page }) => {
  await actAs(page, "jordan");
  await page.goto("/");
  await expect(page.getByText("No forms yet")).toBeVisible();
  await accessible(page);
});

test("Avery builds a survey with a question of each kind, reorders it, saves and finds it as left", async ({ page }) => {
  await page.setViewportSize(DESK);
  const id = await makeForm(page, "Fall retreat survey");
  expect(page.url()).toContain(`/edit?f=${id}`);
  for (const [kind, wording] of NINE)
    await addQuestion(page, kind, wording, kind.startsWith("Choose") ? { choices: ["First", "Second", "Third"] } : {});
  await expect(wordings(page)).toHaveText(NINE.map(([, wording]) => wording));

  await page.getByRole("button", { name: "Move up question 2" }).click();
  await page.getByRole("button", { name: "Move down question 8" }).click();
  const order = [1, 0, 2, 3, 4, 5, 6, 8, 7].map((at) => NINE[at][1]);
  await expect(wordings(page)).toHaveText(order);

  await page.getByRole("button", { name: "Save" }).click();
  await expect(page.getByText("Saved.")).toBeVisible();
  await accessible(page);
  await noSidewaysScroll(page);
  await picture(page, "builder-desktop");

  await page.reload();
  await expect(page.getByRole("heading", { name: "Fall retreat survey", level: 1 })).toBeVisible();
  await expect(wordings(page)).toHaveText(order);
  // The choices came back with the question they belong to.
  await expect(page.getByRole("radiogroup", { name: "Which day suits you?" }).getByRole("radio")).toHaveCount(3);
  await expect(page.getByRole("group", { name: "Which activities?" }).getByRole("checkbox")).toHaveCount(3);

  await page.setViewportSize(PHONE);
  await accessible(page);
  await noSidewaysScroll(page);
  await picture(page, "builder-phone");

  // The list of forms has it, as a draft with no answers.
  await page.goto("/");
  const row = page.getByRole("listitem").filter({ hasText: "Fall retreat survey" });
  await expect(row.getByText("Draft")).toBeVisible();
  await expect(row.getByText("0 answers")).toBeVisible();
  await accessible(page);
  await noSidewaysScroll(page);
  await picture(page, "forms-phone");
});

test("a question is changed and removed in the builder", async ({ page }) => {
  await makeForm(page, "Speaker night");
  await addQuestion(page, "Short answer", "Your name", { required: true });
  await addQuestion(page, "Choose one", "Which talk?", { choices: ["Strategy", "Design"] });
  await expect(page.getByText("(required)")).toBeVisible();

  await page.getByRole("button", { name: "Edit question 2" }).click();
  const dialog = page.getByRole("dialog", { name: "Question 2" });
  await dialog.getByLabel("Question", { exact: true }).fill("Which talk will you come to?");
  await dialog.getByRole("button", { name: "Add a choice" }).click();
  await dialog.getByLabel("Choice 3", { exact: true }).fill("Finance");
  await dialog.getByRole("button", { name: "Done" }).click();
  await expect(wordings(page)).toHaveText(["Your name (required)", "Which talk will you come to?"]);
  await expect(page.getByRole("radio", { name: "Finance" })).toBeDisabled();

  await page.getByRole("button", { name: "Remove question 1" }).click();
  await expect(wordings(page)).toHaveText(["Which talk will you come to?"]);
});

test("a question that is not finished is not added", async ({ page }) => {
  await makeForm(page, "Half a question");
  await page.getByRole("button", { name: "Add a question" }).click();
  const dialog = page.getByRole("dialog", { name: "New question" });
  await dialog.getByRole("button", { name: "Done" }).click();
  await expect(dialog.getByText("Write the question.")).toBeVisible();
  await dialog.getByLabel("Question", { exact: true }).fill("Which day?");
  await dialog.getByLabel("Kind").selectOption({ label: "Choose one" });
  await dialog.getByLabel("Choice 1", { exact: true }).fill("Friday");
  await dialog.getByRole("button", { name: "Done" }).click();
  await expect(dialog.getByText("Write at least two choices.")).toBeVisible();
  await accessible(page);
});

test("opening a form with no questions shows the server's sentence", async ({ page }) => {
  await makeForm(page, "Nothing to ask");
  await page.getByRole("button", { name: "Open this form" }).click();
  await expect(page.getByRole("alert")).toHaveText("Add a question before opening this form.");
  await expect(page.getByText("Draft", { exact: true })).toBeVisible();
});

test("a form with a question opens and closes", async ({ page }) => {
  await makeForm(page, "Quick poll");
  await addQuestion(page, "Yes or no", "Pizza again?");
  // Changes are saved before the form's state changes.
  await expect(page.getByRole("button", { name: "Open this form" })).toBeDisabled();
  await page.getByRole("button", { name: "Save" }).click();
  await page.getByRole("button", { name: "Open this form" }).click();
  await expect(page.getByText("Open", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Close this form" }).click();
  await expect(page.getByText("Closed", { exact: true })).toBeVisible();
});

test("leaving with changes that are not saved asks first", async ({ page }) => {
  await makeForm(page, "Half done");
  await addQuestion(page, "Short answer", "Your name");
  await page.getByRole("link", { name: "Your forms" }).click();
  const dialog = page.getByRole("dialog", { name: "You have changes that are not saved" });
  await dialog.getByRole("button", { name: "Stay here" }).click();
  await expect(wordings(page)).toHaveText(["Your name"]);

  await page.getByRole("link", { name: "Your forms" }).click();
  await dialog.getByRole("button", { name: "Save and leave" }).click();
  await expect(page.getByRole("heading", { name: "Forms", level: 1 })).toBeVisible();
  await page.getByRole("link", { name: "Half done", exact: true }).click();
  await expect(wordings(page)).toHaveText(["Your name"]);
});

test("the preview fills the form in and keeps nothing", async ({ page }) => {
  await makeForm(page, "Try me");
  await addQuestion(page, "Short answer", "Your name");
  await page.getByRole("button", { name: "Preview" }).click();
  const dialog = page.getByRole("dialog", { name: "Preview" });
  await dialog.getByLabel("Your name").fill("Avery");
  await dialog.getByRole("button", { name: "Send" }).click();
  await expect(dialog.getByText("This is a preview. Nothing was sent.")).toBeVisible();
  await accessible(page);
});

test("deleting a form says what goes with it, and the form is gone", async ({ page }) => {
  await makeForm(page, "Made by mistake");
  await page.getByRole("button", { name: "Delete this form" }).click();
  const dialog = page.getByRole("dialog", { name: "Delete this form" });
  await expect(dialog.getByText("This form has no answers. Deleting it cannot be undone.")).toBeVisible();
  await dialog.getByRole("button", { name: "Delete the form" }).click();
  await expect(page.getByRole("heading", { name: "Forms", level: 1 })).toBeVisible();
  await expect(page.getByRole("link", { name: "Made by mistake", exact: true })).toHaveCount(0);
});

test("a form for anyone asks what happens to the answers before it opens", async ({ page }) => {
  await makeForm(page, "Info night sign-up", "anyone");
  await addQuestion(page, "Email address", "Your email address");
  await page.getByRole("button", { name: "Save" }).click();
  await page.getByRole("button", { name: "Open this form" }).click();
  await expect(page.getByRole("alert")).toHaveText("Write what happens to the answers before opening this form.");
  await page.getByLabel("What happens to the answers").fill("We write to you once about info night.");
  await page.getByRole("button", { name: "Save" }).click();
  await page.getByRole("button", { name: "Open this form" }).click();
  await expect(page.getByText("Open", { exact: true })).toBeVisible();
});

test("someone else's form, and no form, are the same to the builder", async ({ page }) => {
  const id = await makeForm(page, "Avery's own");
  await actAs(page, "sam");
  await page.goto(`/edit?f=${id}`);
  await expect(page.getByRole("alert")).toHaveText("There is no form here.");
  await page.goto("/edit?f=nothing");
  await expect(page.getByRole("alert")).toHaveText("There is no form here.");
  await page.goto("/edit");
  await expect(page.getByRole("alert")).toHaveText("There is no form here.");
});

test("only a scale with a recorded rating is fixed in the builder", async ({ page }) => {
  const id = await seedForm(page, {
    title: "Two ratings",
    questions: [q(1, "scale", "First rating", { top: 10 }), q(2, "scale", "Second rating", { top: 5 })],
  });
  const response = await page.request.post(`/api/fill/${id}`, { data: { answers: { q1aaaaaa: 9 } } });
  expect(await response.json()).toEqual({ sent: true });
  await page.goto(`/edit?f=${id}`);
  await page.getByRole("button", { name: "Edit question 1" }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByText(/Add a new question for a different scale/)).toBeVisible();
  await expect(dialog.getByLabel("Goes from 1 to")).toHaveCount(0);
  for (const viewport of [DESK, PHONE]) {
    await page.setViewportSize(viewport);
    await accessible(page);
    await noSidewaysScroll(page);
  }
  await dialog.getByRole("button", { name: "Cancel" }).click();
  await page.getByRole("button", { name: "Edit question 2" }).click();
  await dialog.getByLabel("Goes from 1 to").selectOption("10");
  await expect(dialog.getByLabel("What 10 means")).toBeVisible();
});
