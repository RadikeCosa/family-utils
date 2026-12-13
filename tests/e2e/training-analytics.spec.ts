import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
// @ts-expect-error Shared Node fixture has no declaration file.
import { diaryDatabase, diaryServer, diaryProfile } from "../training-diary-fixture.mjs";
let db: Awaited<ReturnType<typeof diaryDatabase>>, server: Awaited<ReturnType<typeof diaryServer>>, profile: Awaited<ReturnType<typeof diaryProfile>>;
test.beforeAll(async () => { db = await diaryDatabase(); server = await diaryServer(db.url, true); profile = await diaryProfile(server, "Dashboard member", db.pool); await db.pool.query("SELECT training_diary_transition()"); await db.pool.query(`INSERT INTO training_entries(family_id,owner_member_id,date,kind,result) VALUES($1,$2,current_date-1,'training','{"text":"Fictional activity","durationSeconds":1801}')`, [profile.familyId,profile.id]); });
test.afterAll(async () => { await server?.close(); await db?.close(); });
test.beforeEach(async ({ context }) => { await context.addCookies(profile.cookie.split("; ").map((cookie: string) => { const [name,...value] = cookie.split("="); return { name,value:value.join("="),url:server.origin }; })); });
test("summary periods, accessibility and direct navigation", async ({ page }, info) => {
  await page.goto(`${server.origin}/entrenamiento?seccion=resumen`);
  const dashboard = page.getByRole("region", { name: "Cada día suma" });
  await expect(dashboard.getByRole("heading", { name: "Días activos" })).toBeVisible();
  await expect(dashboard.getByText("30 min 1 s", { exact:true }).first()).toBeVisible();
  await dashboard.getByRole("button", { name:"Todo",exact:true }).click(); await expect(page).toHaveURL(/periodo=todo/);
  await expect(dashboard.getByText("1 de 1 sesiones con duración").first()).toBeVisible();
  const result = await new AxeBuilder({ page }).include('section[aria-labelledby="activity-dashboard-title"]').analyze(); expect(result.violations).toEqual([]);
  for (const width of [360,390,768,1440]) { await page.setViewportSize({ width,height:1000 }); expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true); await page.screenshot({path:`test-results-training-diary/analytics-${info.project.name}-${width}.png`,fullPage:true}); }
  await page.reload(); await expect(dashboard.getByRole("button", {name:"Todo",exact:true})).toHaveAttribute("aria-pressed","true");
});
