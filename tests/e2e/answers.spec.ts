import { readFile } from "node:fs/promises";
import { expect, test, type Page } from "@playwright/test";
import jsQR from "jsqr";
import { PNG } from "pngjs";
import { DESK, PHONE, accessible, actAs, choices, noSidewaysScroll, picture, q, seedForm } from "./helpers";

const SIGN_UP = [
  q(1, "short", "Your name", { required: true }),
  q(2, "one", "Your year", { choices: choices("First", "Second", "Later") }),
  q(3, "any", "What interests you?", { choices: choices("Strategy", "Design") }),
  q(4, "yesno", "Coming to info night?"),
  q(5, "scale", "How sure are you?", { top: 5 }),
  q(6, "number", "Guests you are bringing"),
  q(7, "long", "Anything else?"),
];
const TWELVE = [
  "Dana Whitfield", "Lee Park", "Morgan Diaz", "Noor Haddad", "Émilie Ångström", "Kai Tanaka",
  "Ravi Menon", "Zoë Nuñez", "Imani Cole", "Theo Brandt", "Lucía Ferrer", "Ola Nowak",
].map((name, at) => ({
  q1aaaaaa: name,
  q2aaaaaa: at < 5 ? "c1aaaaaa" : at < 9 ? "c2aaaaaa" : "c3aaaaaa",
  ...(at % 2 === 0 ? { q3aaaaaa: ["c1aaaaaa", "c2aaaaaa"] } : {}),
  q4aaaaaa: at < 8,
  q5aaaaaa: (at % 5) + 1,
  ...(at < 4 ? { q6aaaaaa: at } : {}),
  ...(at === 0 ? { q7aaaaaa: "=1+1" } : at === 1 ? { q7aaaaaa: "<img src=x onerror=alert(1)>" } : at === 2 ? { q7aaaaaa: "Two lines,\nand a \"quote\"." } : {}),
}));

/** Avery's form for anyone, open, with twelve answers sent by twelve outsiders. */
async function seeded(page: Page, title: string): Promise<string> {
  await actAs(page, "avery");
  const id = await seedForm(page, { title, audience: "anyone", purpose: "To plan info night.", questions: SIGN_UP });
  for (const answers of TWELVE) {
    const sent = await page.request.post(`/api/open/forms/${id}/answers`, { data: { answers, website: "" } });
    expect(await sent.json()).toEqual({ sent: true });
  }
  return id;
}
/** The rows of a CSV file, read back as a spreadsheet reads them. */
function readCsv(text: string): string[][] {
  expect(text.charCodeAt(0)).toBe(0xfeff);
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  for (let at = 1; at < text.length; at += 1) {
    const char = text[at];
    if (quoted) {
      if (char === '"' && text[at + 1] === '"') (cell += '"'), (at += 1);
      else if (char === '"') quoted = false;
      else cell += char;
    } else if (char === '"') quoted = true;
    else if (char === ",") row.push(cell), (cell = "");
    else if (char === "\r" && text[at + 1] === "\n") {
      row.push(cell);
      rows.push(row);
      [row, cell] = [[], ""];
      at += 1;
    } else cell += char;
  }
  return rows;
}
const section = (page: Page, name: string) => page.getByRole("region", { name });

test("the summary counts what twelve people answered", async ({ page }) => {
  const id = await seeded(page, "Info night sign-up");
  await page.setViewportSize(DESK);
  await page.goto(`/answers?f=${id}`);
  await expect(page.getByRole("heading", { name: "Info night sign-up", level: 1 })).toBeVisible();
  await expect(page.getByText(/^12 answers\. The last one came in at 2026-12-\d\d \d\d:\d\d\.$/)).toBeVisible();

  const year = section(page, "Your year").getByRole("listitem");
  await expect(year).toHaveText([/^First\s*5$/, /^Second\s*4$/, /^Later\s*3$/]);
  await expect(section(page, "What interests you?").getByRole("listitem")).toHaveText([/^Strategy\s*6$/, /^Design\s*6$/]);
  await expect(section(page, "Coming to info night?").getByRole("listitem")).toHaveText([/^Yes\s*8$/, /^No\s*4$/]);
  await expect(section(page, "How sure are you?")).toContainText("Average 2.8");
  await expect(section(page, "Guests you are bringing")).toContainText("Lowest 0");
  await expect(section(page, "Guests you are bringing")).toContainText("Average 1.5");
  await expect(section(page, "Guests you are bringing")).toContainText("Highest 3");
  await expect(section(page, "Your name")).toContainText("12 of 12 answered");
  await expect(section(page, "Anything else?")).toContainText("3 of 12 answered");
  await accessible(page);
  await noSidewaysScroll(page);
  await picture(page, "summary-desktop");
  await page.setViewportSize(PHONE);
  await accessible(page);
  await noSidewaysScroll(page);
  await picture(page, "summary-phone");
});

test("the table has a row for each answer, filters, and shows typed text as text", async ({ page }) => {
  let dialogs = 0;
  page.on("dialog", (dialog) => {
    dialogs += 1;
    void dialog.dismiss();
  });
  const id = await seeded(page, "Table of twelve");
  await page.setViewportSize(DESK);
  await page.goto(`/answers?f=${id}`);
  await page.getByRole("button", { name: "Table" }).click();
  const table = page.getByRole("table");
  await expect(table.getByRole("columnheader")).toHaveText(["Open", "When", "Your name", "Your year", "What interests you?", "Coming to info night?", "How sure are you?", "Guests you are bringing", "Anything else?"]);
  await expect(table.getByRole("row")).toHaveCount(13);
  // Nobody is identified on a form for anyone, so there is no Who.
  await expect(table.getByRole("columnheader", { name: "Who" })).toHaveCount(0);

  // What an outsider typed is on the page as the text they typed, and ran nothing.
  await expect(table.getByRole("cell", { name: "<img src=x onerror=alert(1)>" })).toBeVisible();
  await expect(table.getByRole("cell", { name: "=1+1" })).toBeVisible();
  expect(await page.locator("img[src='x']").count()).toBe(0);
  expect(dialogs).toBe(0);
  await accessible(page);
  await noSidewaysScroll(page);
  await picture(page, "table-desktop");

  await page.getByLabel("Filter").fill("ångström");
  await expect(table.getByRole("row")).toHaveCount(2);
  await expect(table.getByRole("cell", { name: "Émilie Ångström" })).toBeVisible();
  await expect(page.getByText("1 of 12 answers")).toBeVisible();
  await page.getByLabel("Filter").fill("nobody has this");
  await expect(page.getByText("No answer has that text in it.")).toBeVisible();
  await page.getByLabel("Filter").fill("");
  await expect(table.getByRole("row")).toHaveCount(13);

  await page.setViewportSize(PHONE);
  await accessible(page);
  // The table scrolls inside itself; the page does not.
  await noSidewaysScroll(page);
  await picture(page, "table-phone");
});

test("the CSV that is downloaded has every answer, with the formula kept as text", async ({ page }) => {
  const id = await seeded(page, "Info night: sign-up!");
  await page.goto(`/answers?f=${id}`);
  const [download] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "Download CSV" }).click()]);
  expect(download.suggestedFilename()).toMatch(/^info-night-sign-up-answers-2026-12-\d\d\.csv$/);
  const bytes = await readFile(await download.path());
  // The byte order mark, so Excel reads the accents.
  expect([...bytes.subarray(0, 3)]).toEqual([0xef, 0xbb, 0xbf]);
  const text = bytes.toString("utf8");
  const rows = readCsv(text);
  expect(rows).toHaveLength(13);
  expect(rows[0]).toEqual(["When", "Your name", "Your year", "What interests you?", "Coming to info night?", "How sure are you?", "Guests you are bringing", "Anything else?"]);
  const named = (name: string) => rows.find((row) => row[1] === name)!;
  expect(named("Dana Whitfield").slice(2)).toEqual(["First", "Strategy; Design", "Yes", "1", "0", "'=1+1"]);
  expect(named("Morgan Diaz")[7]).toBe('Two lines,\nand a "quote".');
  expect(named("Émilie Ångström")[2]).toBe("First");
  expect(text).toContain(`,'=1+1\r\n`);
});

test("an answer opens whole, and can be deleted", async ({ page }) => {
  const id = await seeded(page, "One too many");
  await page.goto(`/answers?f=${id}`);
  await page.getByRole("button", { name: "Table" }).click();
  const row = page.getByRole("row").filter({ hasText: "Morgan Diaz" });
  await row.getByRole("button", { name: "Open" }).click();
  const dialog = page.getByRole("dialog", { name: "One answer" });
  await expect(dialog.getByText('Two lines, and a "quote".')).toBeVisible();
  await expect(dialog.getByText("Strategy; Design")).toBeVisible();
  await accessible(page);
  await dialog.getByRole("button", { name: "Delete this answer" }).click();
  await dialog.getByRole("button", { name: "Yes, delete it" }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByRole("table").getByRole("row")).toHaveCount(12);
  await expect(page.getByRole("cell", { name: "Morgan Diaz" })).toHaveCount(0);
  await page.getByRole("button", { name: "Summary" }).click();
  await expect(page.getByText(/^11 answers\./)).toBeVisible();
});

test("deleting all answers asks first, and leaves none", async ({ page }) => {
  const id = await seeded(page, "Only a test run");
  await page.goto(`/answers?f=${id}`);
  await page.getByRole("button", { name: "Delete all answers" }).click();
  const dialog = page.getByRole("dialog", { name: "Delete all answers" });
  await expect(dialog.getByText("This deletes all 12 answers to this form. It cannot be undone.")).toBeVisible();
  await dialog.getByRole("button", { name: "Keep them" }).click();
  await expect(page.getByText(/^12 answers\./)).toBeVisible();
  await page.getByRole("button", { name: "Delete all answers" }).click();
  await dialog.getByRole("button", { name: "Delete all 12 answers" }).click();
  await expect(page.getByText("No answers yet")).toBeVisible();
  await expect(page.getByRole("button", { name: "Download CSV" })).toBeDisabled();
  await accessible(page);
});

test("a members' form shows who answered, and an anonymous one shows neither who nor when", async ({ page }) => {
  await actAs(page, "avery");
  const questions = [q(1, "short", "One word for this semester")];
  const named = await seedForm(page, { title: "With names", questions });
  const anonymous = await seedForm(page, { title: "Without names", named: false, questions });
  for (const [who, word] of [["riley", "Busy"], ["sam", "Good"]] as const) {
    await actAs(page, who);
    for (const id of [named, anonymous])
      expect(await (await page.request.post(`/api/fill/${id}`, { data: { answers: { q1aaaaaa: word } } })).json()).toEqual({ sent: true });
  }
  await actAs(page, "avery");
  await page.goto(`/answers?f=${named}`);
  await page.getByRole("button", { name: "Table" }).click();
  await expect(page.getByRole("columnheader")).toHaveText(["Open", "When", "Who", "One word for this semester"]);
  await expect(page.getByRole("row").filter({ hasText: "Riley Reyes" })).toContainText("Busy");
  await page.getByLabel("Filter").fill("sam ok");
  await expect(page.getByRole("table").getByRole("row")).toHaveCount(2);

  await page.goto(`/answers?f=${anonymous}`);
  await expect(page.getByText("2 answers.", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Table" }).click();
  await expect(page.getByRole("columnheader")).toHaveText(["Open", "One word for this semester"]);
  await expect(page.getByText("Riley Reyes")).toHaveCount(0);
});

test("the answers to someone else's form are not there", async ({ page }) => {
  const id = await seeded(page, "Avery's alone");
  await actAs(page, "sam");
  for (const address of [`/answers?f=${id}`, "/answers?f=nothing", "/answers"]) {
    await page.goto(address);
    await expect(page.getByRole("alert")).toHaveText("There is no form here.");
  }
});

test("the list of forms and the builder lead to the answers", async ({ page }) => {
  const id = await seeded(page, "Find my answers");
  await page.goto("/");
  await page.getByRole("link", { name: "Answers to Find my answers" }).click();
  await expect(page.getByText(/^12 answers\./)).toBeVisible();
  await page.getByRole("link", { name: "Edit this form" }).click();
  await expect(page).toHaveURL(new RegExp(`/edit\\?f=${id}$`));
  await page.getByRole("link", { name: "Read the answers" }).click();
  await expect(page).toHaveURL(new RegExp(`/answers\\?f=${id}$`));
});

test("the share panel gives the link, and a QR code that reads back as it", async ({ page, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await actAs(page, "avery");
  const members = await seedForm(page, { title: "Spring retreat survey", questions: [q(1, "short", "Your name")] });
  await page.setViewportSize(DESK);
  await page.goto(`/edit?f=${members}`);
  const origin = new URL(page.url()).origin;
  const link = `${origin}/fill?f=${members}`;
  const share = section(page, "Share");
  await expect(share.getByLabel("Link")).toHaveValue(link);
  await share.getByRole("button", { name: "Copy link" }).click();
  await expect(page.getByText("Link copied.")).toBeVisible();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(link);
  await expect(share.getByRole("img", { name: "QR code for this form's link" })).toBeVisible();
  // Members sign in, so nothing about Open pages is said.
  await expect(share.getByText(/Open pages/)).toHaveCount(0);

  const [png] = await Promise.all([page.waitForEvent("download"), share.getByRole("button", { name: "Download PNG" }).click()]);
  expect(png.suggestedFilename()).toBe("spring-retreat-survey-qr.png");
  const picture1024 = PNG.sync.read(await readFile(await png.path()));
  expect([picture1024.width, picture1024.height]).toEqual([1024, 1024]);
  expect(jsQR(new Uint8ClampedArray(picture1024.data), 1024, 1024)?.data).toBe(link);

  const [svg] = await Promise.all([page.waitForEvent("download"), share.getByRole("button", { name: "Download SVG" }).click()]);
  expect(svg.suggestedFilename()).toBe("spring-retreat-survey-qr.svg");
  expect((await readFile(await svg.path())).toString("utf8")).toMatch(/^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg"/);
  await accessible(page);
  await noSidewaysScroll(page);
  await picture(page, "share-desktop");
  await page.setViewportSize(PHONE);
  await accessible(page);
  await noSidewaysScroll(page);

  // A form for anyone has the open address, and says what has to happen before outsiders reach it.
  const anyone = await seedForm(page, { title: "Info night", audience: "anyone", purpose: "To plan.", questions: [q(1, "short", "Your name")], state: "draft" });
  await page.goto(`/edit?f=${anyone}`);
  await expect(section(page, "Share").getByLabel("Link")).toHaveValue(`${origin}/open/form?f=${anyone}`);
  await expect(section(page, "Share").getByText("People outside Slice reach this form only after a Slice admin opens this app under Open pages. Until then they are asked to sign in.")).toBeVisible();
  await expect(section(page, "Share").getByText("This form is a draft, so the link does not work yet.")).toBeVisible();
});

test("deleting a form with answers says how many, and offers the CSV first", async ({ page }) => {
  const id = await seeded(page, "About to go");
  await page.goto(`/edit?f=${id}`);
  await page.getByRole("button", { name: "Delete this form" }).click();
  const dialog = page.getByRole("dialog", { name: "Delete this form" });
  await expect(dialog.getByText("Deleting this form also deletes its 12 answers. This cannot be undone.")).toBeVisible();
  const [download] = await Promise.all([page.waitForEvent("download"), dialog.getByRole("button", { name: "Download the answers as CSV first" }).click()]);
  expect(readCsv((await readFile(await download.path())).toString("utf8"))).toHaveLength(13);
  await dialog.getByRole("button", { name: "Delete the form" }).click();
  await expect(page.getByRole("heading", { name: "Forms", level: 1 })).toBeVisible();
  await expect(page.getByRole("link", { name: "About to go", exact: true })).toHaveCount(0);
});
