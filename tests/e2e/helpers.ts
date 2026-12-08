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
