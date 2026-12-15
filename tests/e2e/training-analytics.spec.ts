import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
// @ts-expect-error Shared Node fixture has no declaration file.
import { diaryDatabase, diaryServer, diaryProfile, diaryCall } from "../training-diary-fixture.mjs";
let db: Awaited<ReturnType<typeof diaryDatabase>>, server: Awaited<ReturnType<typeof diaryServer>>, profile: Awaited<ReturnType<typeof diaryProfile>>;
let historicalDate: string;
test.beforeAll(async () => { db = await diaryDatabase(); server = await diaryServer(db.url, true); profile = await diaryProfile(server, "Dashboard member", db.pool); await db.pool.query("SELECT training_diary_transition()"); await db.pool.query(`INSERT INTO training_entries(family_id,owner_member_id,date,kind,result) VALUES($1,$2,current_date-1,'training','{"text":"Fictional activity","durationSeconds":1801,"effort":2}')`, [profile.familyId,profile.id]); historicalDate=(await db.pool.query(`INSERT INTO training_entries(family_id,owner_member_id,date,kind,result) VALUES($1,$2,current_date-35,'training','{"text":"Older fictional activity","effort":9}') RETURNING date::text`,[profile.familyId,profile.id])).rows[0].date; });
test.afterAll(async () => { await server?.close(); await db?.close(); });
test.beforeEach(async ({ context }) => { await context.addCookies(profile.cookie.split("; ").map((cookie: string) => { const [name,...value] = cookie.split("="); return { name,value:value.join("="),url:server.origin }; })); });
test("summary periods, accessibility and direct navigation", async ({ page }, info) => {
  await page.goto(`${server.origin}/entrenamiento?seccion=resumen`);
  const dashboard = page.getByRole("region", { name: "Cada día suma" });
  await expect(dashboard.getByRole("heading", { name: "Días activos" }), "dashboard should render its active days metric").toBeVisible();
  await expect(dashboard.getByRole("button",{name:"Días",exact:true})).toHaveAttribute("aria-pressed","true");
  expect(await page.getByTestId("activity-series-bars").locator("li").count()).toBeLessThanOrEqual(6);
  await expect(dashboard.locator("summary").filter({hasText:"Ver valores con sus rangos"}), "series should expose its textual accessible values").toBeVisible();
  await expect(dashboard.getByText("30 min 1 s", { exact:true }).first(), "summary should show accumulated duration and per-session average").toBeVisible();
  await dashboard.getByRole("button", { name:"Todo",exact:true }).click(); await expect(page).toHaveURL(/periodo=todo/);
  await expect(dashboard.getByText("1 de 2 sesiones con duración").first(), "all-time summary should show partial duration coverage").toBeVisible();
  const result = await new AxeBuilder({ page }).include('section[aria-labelledby="activity-dashboard-title"]').analyze(); expect(result.violations).toEqual([]);
  for (const width of [360,390,768,1440]) { await page.setViewportSize({ width,height:1000 }); expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true); await page.screenshot({path:`test-results-training-diary/analytics-${info.project.name}-${width}.png`,fullPage:true}); }
  await dashboard.getByRole("button",{name:"Sesiones",exact:true}).click();await expect(dashboard.getByRole("button",{name:"Sesiones",exact:true})).toHaveAttribute("aria-pressed","true");
  await dashboard.getByRole("button",{name:"Tiempo",exact:true}).press("Space"); await expect(dashboard.getByRole("button",{name:"Tiempo",exact:true})).toHaveAttribute("aria-pressed","true");
  await expect(page.getByTestId("activity-series-bars").getByText("s/d")).toBeVisible();
  await page.reload(); await expect(dashboard.getByRole("button", {name:"Todo",exact:true})).toHaveAttribute("aria-pressed","true");
});

test("calendar and return paths preserve period and month", async ({page})=>{
 await page.goto(`${server.origin}/entrenamiento?seccion=resumen&periodo=todo`);
 await page.getByRole("button",{name:"Tiempo",exact:true}).click();
 await page.getByRole("button",{name:"Mes anterior del calendario"}).press("Enter");
 const month=historicalDate.slice(0,7); await expect(page).toHaveURL(new RegExp(`mes=${month}`));
 await expect(page.locator("#activity-calendar-month")).toBeFocused();await expect(page.getByRole("button",{name:"Tiempo",exact:true})).toHaveAttribute("aria-pressed","true");await expect(page).toHaveURL(/medidaSerie=tiempo/);
 const label=new Intl.DateTimeFormat("es-AR",{timeZone:"UTC",day:"numeric",month:"short",year:"numeric"}).format(new Date(`${historicalDate}T12:00:00Z`));
 await page.getByRole("button",{name:`${label}: 1 sesión realizada. Abrir Diario`,exact:true}).click();
 await expect(page.getByRole("button",{name:"Volver al resumen",exact:true})).toBeVisible();
 expect(new URL(page.url()).searchParams.get("periodo")).toBe("todo");expect(new URL(page.url()).searchParams.get("mes")).toBe(month);expect(new URL(page.url()).searchParams.get("medidaSerie")).toBe("tiempo");
 await page.getByRole("button",{name:"Volver al resumen",exact:true}).click(); await expect(page.getByRole("heading",{name:"Tus días en movimiento"})).toBeVisible();await expect(page.getByRole("button",{name:"Tiempo",exact:true})).toHaveAttribute("aria-pressed","true");
 await expect(page).toHaveURL(new RegExp(`mes=${month}`));await page.goBack();await expect(page.getByRole("button",{name:"Volver al resumen",exact:true})).toBeVisible();await page.goBack();await expect(page.getByRole("heading",{name:"Tus días en movimiento"})).toBeVisible();
});
test("invalid URL, rapid filters, retry and missing intensity",async({page})=>{
 await page.goto(`${server.origin}/entrenamiento?seccion=resumen&periodo=bad&mes=2026-13&paginaSerie=-1`);
 await expect(page.getByRole("heading",{name:"Días activos"})).toBeVisible();await expect(page).not.toHaveURL(/2026-13|paginaSerie=-1|periodo=bad/);
 const api=await diaryCall(server,profile,"analytics?period=todo");
 let release: (()=>void)|undefined;
 const gate=new Promise<void>(resolve=>{release=resolve;}); let started: (()=>void)|undefined; const requested = new Promise<void>(resolve=>{started=resolve;});
 await page.route("**/api/training/analytics?**",async route=>{
   const url=new URL(route.request().url()); if(url.searchParams.get("period")==="mes") {started!();await gate; await route.fulfill({status:200,contentType:"application/json",body:JSON.stringify({...api.body,period:"mes",metrics:{...api.body.metrics,activeDays:999}})});}
   else await route.continue();
 });
 await page.getByRole("button",{name:"Este mes",exact:true}).click();await requested;await page.getByRole("button",{name:"Todo",exact:true}).click();await expect(page.getByText("1 de 2 sesiones con duración").first()).toBeVisible(); release!();
 await expect(page.getByRole("article").filter({has:page.getByRole("heading",{name:"Días activos"})})).not.toContainText("999");
 await page.unrouteAll({behavior:"wait"});
 let fail=true;await page.route("**/api/training/analytics?**",async route=>{if(fail){fail=false;await route.fulfill({status:503,contentType:"application/json",body:JSON.stringify({error:"Fallo sintético"})});}else await route.continue();});
 await page.getByRole("button",{name:"Esta semana",exact:true}).click();await expect(page.getByRole("region",{name:"Cada día suma"}).getByRole("alert")).toContainText("Fallo sintético");await page.getByRole("button",{name:"Reintentar",exact:true}).click();await expect(page.getByRole("heading",{name:"Cómo se sintió"})).toBeVisible();
});

test("long history uses monthly pages with stable all-time totals",async({page})=>{
 await db.pool.query(`INSERT INTO training_entries(family_id,owner_member_id,date,kind,result) VALUES($1,$2,'2020-01-01','training','{"text":"Synthetic long history","durationSeconds":1200}')`,[profile.familyId,profile.id]);
 await page.goto(`${server.origin}/entrenamiento?seccion=resumen&periodo=todo`);
 await expect(page.getByRole("heading",{name:"Tu ritmo mes a mes"})).toBeVisible();
 await expect(page.getByTestId("activity-series-bars").locator("li")).toHaveCount(6);
 await expect(page.getByRole("button",{name:"Más recientes",exact:true})).toBeDisabled();
 const total=page.getByRole("article").filter({has:page.getByRole("heading",{name:"Sesiones realizadas",exact:true})});
 await expect(total.locator("strong")).toHaveText("3");
 await page.getByRole("button",{name:"Más antiguas",exact:true}).click();await expect(page).toHaveURL(/paginaSerie=1/);await expect(total.locator("strong")).toHaveText("3");await expect(page.locator("#activity-evolution-title")).toBeFocused();
 await page.getByRole("button",{name:"Más recientes",exact:true}).click();await expect(page).not.toHaveURL(/paginaSerie=/);await expect(total.locator("strong")).toHaveText("3");
});
