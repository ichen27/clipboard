import { expect, test } from "@playwright/test";
import { DESK, PHONE, accessible, actAs, choices, noSidewaysScroll, picture, q, seedForm } from "./helpers";

const RETREAT = [
  q(1, "short", "What should we call you?", { required: true }),
  q(2, "one", "Which day suits you?", { choices: choices("Friday", "Saturday") }),
  q(3, "any", "Which activities?", { choices: choices("Hiking", "Cooking", "Games") }),
  q(4, "yesno", "Are you coming?"),
  q(5, "number", "Seats in your car", { min: 0, max: 8 }),
  q(6, "scale", "How was last year?", { top: 5, low: "Poor", high: "Great" }),
  q(7, "date", "When can you leave?"),
  q(8, "email", "Where do we write to you?"),
  q(9, "long", "Anything else?", { help: "Allergies, rides, ideas." }),
];
const FOOT = "A page made by a member of Slice Consulting. Nobody at Slice will ask for your password here.";

test("Riley fills in Avery's form with her name on it, and changes her answer later", async ({ page }) => {
  await actAs(page, "avery");
  const id = await seedForm(page, { title: "Fall retreat survey", description: "Ten questions, two minutes.", questions: RETREAT, thanks: "Thanks. See you there." });

  await actAs(page, "riley");
  await page.setViewportSize(DESK);
  await page.goto(`/fill?f=${id}`);
  await expect(page.getByRole("heading", { name: "Fall retreat survey", level: 1 })).toBeVisible();
  await expect(page.getByText("Ten questions, two minutes.")).toBeVisible();
  await expect(page.getByText("This form is run by Avery Alder.")).toBeVisible();
  await expect(page.getByText("Your name is kept with your answer, and you can change it while the form is open.")).toBeVisible();
  await accessible(page);
  await noSidewaysScroll(page);

  await page.getByLabel("What should we call you?").fill("Riley");
  await page.getByRole("radio", { name: "Saturday" }).check();
  await page.getByRole("checkbox", { name: "Hiking" }).check();
  await page.getByRole("checkbox", { name: "Games" }).check();
  await page.getByRole("radio", { name: "Yes" }).check();
  await page.getByLabel("Seats in your car").fill("3");
  await page.getByRole("radiogroup", { name: "How was last year?" }).getByRole("radio", { name: "4" }).check();
  await page.getByLabel("When can you leave?").fill("2026-12-18");
  await page.getByLabel("Where do we write to you?").fill("riley@example.test");
  await page.getByLabel("Anything else?").fill("No nuts, please.\nI can drive.");
  await picture(page, "fill-desktop");
  await page.getByRole("button", { name: "Send" }).click();
  await expect(page.getByText("Thanks. See you there.")).toBeVisible();
  await expect(page.getByLabel("What should we call you?")).toHaveCount(0);

  // She opens the link again: her answers are there, and one can change.
  await page.goto(`/fill?f=${id}`);
  await expect(page.getByText("You have answered this form. You can change your answer while it is open.")).toBeVisible();
  await expect(page.getByLabel("What should we call you?")).toHaveValue("Riley");
  await expect(page.getByRole("radio", { name: "Saturday" })).toBeChecked();
  await expect(page.getByRole("checkbox", { name: "Games" })).toBeChecked();
  await expect(page.getByRole("checkbox", { name: "Cooking" })).not.toBeChecked();
  await expect(page.getByLabel("Seats in your car")).toHaveValue("3");
  await expect(page.getByLabel("Anything else?")).toHaveValue("No nuts, please.\nI can drive.");
  await page.getByLabel("Seats in your car").fill("4");
  await page.getByRole("button", { name: "Send your changes" }).click();
  await expect(page.getByText("Thanks. See you there.")).toBeVisible();

  // One answer is kept for her, with the change in it.
  await actAs(page, "avery");
  const kept = await (await page.request.get(`/api/forms/${id}/answers`)).json();
  expect(kept.answers).toHaveLength(1);
  expect(kept.answers[0].by.name).toBe("Riley Reyes");
  expect(kept.answers[0].answers).toMatchObject({ q1aaaaaa: "Riley", q5aaaaaa: 4, q4aaaaaa: true, q3aaaaaa: ["c1aaaaaa", "c3aaaaaa"] });
});

test("Sam answers an anonymous form after reading what anonymous means, and cannot answer twice", async ({ page }) => {
  await actAs(page, "avery");
  const id = await seedForm(page, { title: "How is the eboard doing?", named: false, questions: [q(1, "long", "What should we do differently?")] });

  await actAs(page, "sam");
  await page.setViewportSize(PHONE);
  await page.goto(`/fill?f=${id}`);
  for (const sentence of [
    "No name is kept with your answer.",
    "The app keeps that you answered, so you cannot answer twice.",
    "Your answer cannot be changed after you send it.",
    "Slice OS shows the people who run this app who used it each day, so if only a few people answer, they could work out who did.",
  ])
    await expect(page.getByText(sentence)).toBeVisible();
  await accessible(page);
  await noSidewaysScroll(page);
  await picture(page, "fill-anonymous-phone");
  await page.getByLabel("What should we do differently?").fill("Shorter meetings.");
  await page.getByRole("button", { name: "Send" }).click();
  await expect(page.getByText("Thank you. Your answer was sent.")).toBeVisible();

  await page.goto(`/fill?f=${id}`);
  await expect(page.getByRole("heading", { name: "How is the eboard doing?", level: 1 })).toBeVisible();
  await expect(page.getByText("You have already answered this form.")).toBeVisible();
  await expect(page.getByLabel("What should we do differently?")).toHaveCount(0);

  // What is kept has no name and no time on it.
  await actAs(page, "avery");
  const kept = await (await page.request.get(`/api/forms/${id}/answers`)).json();
  expect(kept.answers.map((one: { by: unknown; at: unknown }) => [one.by, one.at])).toEqual([[null, null]]);
});

test("a required question left empty is said at that question, and the rest stays", async ({ page }) => {
  await actAs(page, "avery");
  const id = await seedForm(page, { title: "Speaker night", questions: RETREAT });
  await actAs(page, "riley");
  await page.goto(`/fill?f=${id}`);
  await page.getByLabel("Seats in your car").fill("twelve");
  await page.getByLabel("Anything else?").fill("Keep this.");
  await page.getByRole("button", { name: "Send" }).click();

  await expect(page.getByRole("alert")).toHaveText("Some answers need another look. They are marked below.");
  const name = page.getByLabel("What should we call you?");
  await expect(name).toHaveAttribute("aria-invalid", "true");
  await expect(name).toHaveAccessibleDescription("Answer this question.");
  await expect(name).toBeFocused();
  await expect(page.getByLabel("Seats in your car")).toHaveAccessibleDescription("Write a number.");
  await expect(page.getByLabel("Seats in your car")).toHaveValue("twelve");
  await expect(page.getByLabel("Anything else?")).toHaveValue("Keep this.");
  await accessible(page);

  await name.fill("Riley");
  await page.getByLabel("Seats in your car").fill("12");
  await page.getByRole("button", { name: "Send" }).click();
  await expect(page.getByLabel("Seats in your car")).toHaveAccessibleDescription("Write a number from 0 to 8.");
  await page.getByLabel("Seats in your car").fill("2");
  await page.getByRole("button", { name: "Send" }).click();
  await expect(page.getByText("Thank you. Your answer was sent.")).toBeVisible();
});

test("a choice can be taken back on a question that need not be answered", async ({ page }) => {
  await actAs(page, "avery");
  const id = await seedForm(page, { title: "Take it back", questions: [q(1, "yesno", "Are you coming?")] });
  await actAs(page, "riley");
  await page.goto(`/fill?f=${id}`);
  await page.getByRole("radio", { name: "Yes" }).check();
  await page.getByRole("button", { name: "Clear this answer" }).click();
  await expect(page.getByRole("radio", { name: "Yes" })).not.toBeChecked();
});

test("a form that is not open says so to a member", async ({ page }) => {
  await actAs(page, "avery");
  const draft = await seedForm(page, { title: "Not yet", questions: [q(1, "short", "Name")], state: "draft" });
  const closed = await seedForm(page, { title: "Too late", questions: [q(1, "short", "Name")], state: "closed" });
  const outside = await seedForm(page, { title: "For anyone", audience: "anyone", purpose: "To count heads.", questions: [q(1, "short", "Name")] });
  await actAs(page, "riley");
  for (const [id, sentence] of [
    [draft, "This form is not open yet."],
    [closed, "This form is closed."],
    // A form for anyone is not a members' form: at this address it is no form.
    [outside, "There is no form here."],
    ["nothing", "There is no form here."],
    ["", "There is no form here."],
  ]) {
    await page.goto(`/fill?f=${id}`);
    await expect(page.getByRole("heading", { name: sentence, level: 1 })).toBeVisible();
    await accessible(page);
  }
});

test("someone with no account fills in a form for anyone, and sends another", async ({ page }) => {
  await actAs(page, "avery");
  const id = await seedForm(page, {
    title: "Info night sign-up",
    audience: "anyone",
    description: "Thursday at 7 in the hall.",
    purpose: "We use your address once, to send you the details.",
    thanks: "You are on the list.",
    questions: [q(1, "short", "Your name", { required: true }), q(2, "email", "Your email address", { required: true }), q(3, "one", "Your year", { choices: choices("First", "Second", "Later") })],
  });

  await actAs(page, "nobody");
  const asked: string[] = [];
  page.on("request", (request) => asked.push(new URL(request.url()).pathname));
  for (const size of [DESK, PHONE]) {
    await page.setViewportSize(size);
    await page.goto(`/open/form?f=${id}`);
    await expect(page.getByRole("heading", { name: "Info night sign-up", level: 1 })).toBeVisible();
    await accessible(page);
    await noSidewaysScroll(page);
  }
  await expect(page.getByText("Thursday at 7 in the hall.")).toBeVisible();
  await expect(page.getByText("This form is run by Avery Alder at Slice Consulting.")).toBeVisible();
  await expect(page.getByText("We use your address once, to send you the details.")).toBeVisible();
  await expect(page.getByText(FOOT)).toBeVisible();
  await picture(page, "open-form-phone");

  // The field for robots is there, and no person can see or reach it.
  const trap = page.locator('input[name="website"]');
  await expect(trap).toHaveCount(1);
  await expect(trap).not.toBeInViewport();
  await expect(trap).toHaveAttribute("tabindex", "-1");
  await expect(page.getByLabel("Website")).toHaveCount(0);

  // A refusal names the question and keeps what was typed.
  await page.getByLabel("Your name").fill("Dana Whitfield");
  await page.getByLabel("Your email address").fill("dana at example");
  await page.getByRole("button", { name: "Send" }).click();
  await expect(page.getByLabel("Your email address")).toHaveAccessibleDescription("Write an email address.");
  await expect(page.getByLabel("Your name")).toHaveValue("Dana Whitfield");
  await accessible(page);

  await page.getByLabel("Your email address").fill("dana@example.test");
  await page.getByRole("radio", { name: "Second" }).check();
  await page.getByRole("button", { name: "Send" }).click();
  await expect(page.getByText("You are on the list.")).toBeVisible();
  await accessible(page);

  await page.getByRole("button", { name: "Send another answer" }).click();
  await expect(page.getByLabel("Your name")).toHaveValue("");
  await page.getByLabel("Your name").fill("Lee Park");
  await page.getByLabel("Your email address").fill("lee@example.test");
  await page.getByRole("button", { name: "Send" }).click();
  await expect(page.getByText("You are on the list.")).toBeVisible();

  // The open screen asked Slice OS for the kit and nothing else: nobody is identified here.
  expect(asked.filter((path) => path.startsWith("/__slice/") && !path.startsWith("/__slice/kit/"))).toEqual([]);
  expect(asked.filter((path) => path.startsWith("/api/") && !path.startsWith("/api/open/"))).toEqual([]);

  await actAs(page, "avery");
  const kept = await (await page.request.get(`/api/forms/${id}/answers`)).json();
  expect(kept.answers.map((one: { by: unknown; answers: Record<string, unknown> }) => [one.by, one.answers.q1aaaaaa]).sort()).toEqual([
    [null, "Dana Whitfield"],
    [null, "Lee Park"],
  ]);
});

test("what a robot sends is thanked and not kept", async ({ page }) => {
  await actAs(page, "avery");
  const id = await seedForm(page, { title: "Robots welcome", audience: "anyone", purpose: "To count heads.", questions: [q(1, "short", "Your name")] });
  await actAs(page, "nobody");
  await page.goto(`/open/form?f=${id}`);
  await page.getByLabel("Your name").fill("Totally a person");
  await page.locator('input[name="website"]').evaluate((input: HTMLInputElement) => {
    const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!;
    set.call(input, "https://spam.example.test");
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
  await page.getByRole("button", { name: "Send" }).click();
  await expect(page.getByText("Thank you. Your answer was sent.")).toBeVisible();
  await actAs(page, "avery");
  expect((await (await page.request.get(`/api/forms/${id}/answers`)).json()).answers).toEqual([]);
});

test("when Slice OS says the page is busy, the open form says so and keeps what was typed", async ({ page }) => {
  await actAs(page, "avery");
  const id = await seedForm(page, { title: "A busy night", audience: "anyone", purpose: "To count heads.", questions: [q(1, "short", "Your name")] });
  await actAs(page, "nobody");
  await page.goto(`/open/form?f=${id}`);
  await page.getByLabel("Your name").fill("Dana Whitfield");
  await page.request.get("/__busy/on");
  try {
    await page.getByRole("button", { name: "Send" }).click();
    await expect(page.getByRole("alert")).toHaveText("This page is taking too many answers just now. Try again in a minute.");
    await expect(page.getByLabel("Your name")).toHaveValue("Dana Whitfield");
    // Opening the form while the page is busy says so too, with a way to try again.
    await page.reload();
    await expect(page.getByRole("alert")).toHaveText("This page is busy. Try again in a minute.");
    await page.request.get("/__busy/off");
    await page.getByRole("button", { name: "Try again" }).click();
    await expect(page.getByRole("heading", { name: "A busy night", level: 1 })).toBeVisible();
  } finally {
    await page.request.get("/__busy/off");
  }
});

test("an open address for a form that is not there, not open, or for members says so", async ({ page }) => {
  await actAs(page, "avery");
  const questions = [q(1, "short", "Name")];
  const draft = await seedForm(page, { title: "Not yet", audience: "anyone", purpose: "To count heads.", questions, state: "draft" });
  const closed = await seedForm(page, { title: "Too late", audience: "anyone", purpose: "To count heads.", questions, state: "closed" });
  const members = await seedForm(page, { title: "Members only", questions });
  await actAs(page, "nobody");
  for (const [id, sentence] of [
    // A draft is nobody's business yet, so it is no form at all.
    [draft, "There is no form here."],
    [closed, "This form is closed."],
    [members, "There is no form here."],
    ["nothing", "There is no form here."],
    ["", "There is no form here."],
  ]) {
    await page.goto(`/open/form?f=${id}`);
    await expect(page.getByRole("heading", { name: sentence, level: 1 })).toBeVisible();
    await expect(page.getByText(FOOT)).toBeVisible();
  }
});
