import { test, expect } from "@playwright/test";

test("appearance follows the system and persists explicit choices", async ({ page, context }) => {
  await page.emulateMedia({ colorScheme: "dark" });
  await page.goto("/");
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  const selector = page.getByLabel("Apariencia").first();
  await selector.selectOption("barbie");
  await expect(page.locator("html")).toHaveAttribute("data-theme", "barbie");
  const tab = await context.newPage();
  await tab.goto("/");
  await expect(tab.locator("html")).toHaveAttribute("data-theme", "barbie");
  await selector.selectOption("synthwave");
  await expect(tab.locator("html")).toHaveAttribute("data-theme", "synthwave");
  await page.reload();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "synthwave");
  await page.getByLabel("Apariencia").first().selectOption("system");
  await page.emulateMedia({ colorScheme: "light" });
  await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
});
