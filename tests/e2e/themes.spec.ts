import { test, expect } from "@playwright/test";

test("appearance follows the system and persists explicit choices", async ({ page, context }) => {
  await page.emulateMedia({ colorScheme: "dark" });
  await page.goto("/");
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  const openSelector = () => page.locator("summary").filter({ hasText: "Apariencia" }).first().click();
  const choose = async (label: string) => { await openSelector(); await page.getByRole("radio", { name: label, exact: true }).check(); };
  await choose("Barbie");
  await expect(page.locator("html")).toHaveAttribute("data-theme", "barbie");
  const tab = await context.newPage();
  await tab.goto("/");
  await expect(tab.locator("html")).toHaveAttribute("data-theme", "barbie");
  await choose("River Plate");
  await expect(page.locator("html")).toHaveAttribute("data-theme", "river");
  await choose("80s");
  await expect(tab.locator("html")).toHaveAttribute("data-theme", "synthwave");
  await page.reload();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "synthwave");
  await choose("Sistema");
  await page.emulateMedia({ colorScheme: "light" });
  await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
});
