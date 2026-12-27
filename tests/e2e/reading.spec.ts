import { test, expect } from "@playwright/test";

test.use({ serviceWorkers: "block" });

test("family activity switches readers in one chart", async ({ page }) => {
  await page.route("**/reading-offline.html", route => route.fulfill({
    contentType: "text/html",
    body: '<meta charset="utf-8"><meta name="viewport" content="width=device-width"><div id="reading-root" data-scope="fixture"></div><script src="/reading.js"></script>',
  }));
  await page.route("**/api/reading", route => route.fulfill({ json: {
    scope: "fixture", memberId: "a", today: "2026-12-26",
    readers: [
      { memberId: "a", name: "Integrante A", book: "Libro A", version: 1, days: [{ date: "2020-01-01", minutes: 30, book: "Libro A", version: 1 }] },
      { memberId: "b", name: "Integrante B", book: "Libro B", version: 1, days: [{ date: "2020-01-02", minutes: 45, book: "Libro B", version: 1 }] },
    ],
  } }));
  await page.goto("/reading-offline.html");
  await page.getByLabel("Año").selectOption("2020");
  await page.getByRole("button", { name: "Integrante B" }).click();
  await expect(page.locator(".reading-grid")).toHaveCount(1);
  await expect(page.getByLabel("Año")).toHaveValue("2020");
  await page.getByRole("button", { name: /2020-01-02 · Libro B/ }).click();
  await expect(page.getByRole("status").last()).toContainText("45 min");
  await expect(page.getByRole("button", { name: "Editar día" })).toHaveCount(0);
  await page.getByRole("button", { name: "Yo", exact: true }).click();
  await expect(page.getByLabel("Año")).toHaveValue("2020");
});

test("reading calendar uses compact cells and daily presets", async ({ page }) => {
  await page.route("**/reading-offline.html", route => route.fulfill({
    contentType: "text/html",
    body: '<meta charset="utf-8"><meta name="viewport" content="width=device-width"><style>button{min-width:44px!important;min-height:44px!important}</style><div id="reading-root" data-scope="fixture"></div><script src="/reading.js"></script>',
  }));
  await page.route("**/api/reading", route => route.fulfill({ json: {
    scope: "fixture", memberId: "a", today: "2026-12-26",
    readers: [{ memberId: "a", name: "Integrante A", book: "Libro A", version: 1, days: [] }],
  } }));
  await page.goto("/reading-offline.html");
  const cell = page.locator(".reading-cell").first();
  await expect(cell).toBeVisible();
  await expect(cell).toHaveCSS("width", "13px");
  await expect(cell).toHaveCSS("height", "13px");
  await page.getByRole("button", { name: "45 min", exact: true }).click();
  await expect(page.getByLabel("Tiempo leído")).toHaveValue("45");
  await expect(page.getByRole("button", { name: "45 min", exact: true })).toHaveAttribute("aria-pressed", "true");
});
