import { expect, test } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import pg from "pg";
import { readFileSync } from "node:fs";
import { normalizeForecast } from "../../src/lib/weather/provider";
const connectionString = process.env.FAMILY_UTILS_TEST_DATABASE_URL;
if (!connectionString) throw new Error("Weather browser tests require isolated PostgreSQL");
let pool: pg.Pool, familyId: string, userId: string;
test.beforeEach(async ({ page, baseURL }) => {
  pool = new pg.Pool({ connectionString });
  const prep = await page.request.post("/api/access/prepare", { headers: { Origin: baseURL!, "x-forwarded-for": `192.0.2.${Math.floor(Math.random() * 180) + 1}` } }); expect(prep.status()).toBe(200);
  userId = (await page.request.get("/api/auth/get-session").then(r => r.json())).user.id;
  const { rows: [family] } = await pool.query("insert into families(name) values('Weather browser fixture') returning id"); familyId = family.id;
  const { rows: [member] } = await pool.query("insert into members(family_id,name,role) values($1,'Alex','administrator') returning id", [familyId]);
  await pool.query("insert into member_devices(member_id,auth_user_id) values($1,$2)", [member.id, userId]);
  const forecast = normalizeForecast(JSON.parse(readFileSync(new URL("../fixtures/weather/neuquen-live-unix.json", import.meta.url), "utf8")));
  const delta = Math.floor(Date.now() / 3600000) * 3600 - forecast.hours[0].time; forecast.hours.forEach(h => h.time += delta);
  for (const id of [3843123,3862883,3860259]) await pool.query("insert into weather_cache(key,place_id,payload,fetched_at) values($1,$2,$3::jsonb,now()) on conflict(key) do update set payload=$3::jsonb,fetched_at=now(),lease_token=NULL,lease_until=NULL,retry_at=NULL", [`open-meteo:v1:${id}`,id,JSON.stringify(forecast)]);
});
test.afterEach(async () => {
  if (!pool) return;
  await pool.query("delete from families where id=$1", [familyId]); await pool.query('delete from "user" where id=$1', [userId]);
  await pool.query("delete from weather_cache where place_id=ANY($1::int[])",[[3843123,3862883,3860259]]); await pool.end();
});
test("weather mobile: seven days, history, keyboard, stale state and accessible summary", async ({ page }, testInfo) => {
  await page.clock.install({ time: new Date() });
  await page.goto("/clima");
  await expect(page.getByRole("heading", { name: "Lo que queda de hoy" })).toBeVisible();
  await page.screenshot({path:testInfo.outputPath("clima-hoy.png"),fullPage:false});
  const days = page.getByRole("navigation", { name: "Elegir día del pronóstico" }).getByRole("button");
  await expect(days).toHaveCount(7);
  await days.nth(1).click(); await expect(page).toHaveURL(/fecha=/);
  await page.goBack(); await expect(page.getByRole("heading", { name: "Lo que queda de hoy" })).toBeVisible();
  await days.nth(2).focus(); await page.keyboard.press("Enter"); await expect(days.nth(2)).toHaveAttribute("aria-pressed", "true");
  await page.getByRole("navigation",{name:"Resumen rápido del día"}).getByRole("link").nth(2).click();
  await expect(page).toHaveURL(/#clothes-title$/);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  const originalViewport = page.viewportSize()!;
  for (const width of [360,390,768,1024,1440]) {
    await page.setViewportSize({width,height:900});
    if (width <= 600) {
      await expect(page.getByRole("region",{name:"Detalle horario desplazable"})).toHaveCount(0);
      await expect(page.locator("details").filter({has:page.locator("summary").filter({hasText:/\d{2}:\d{2}/})}).first()).toBeVisible();
    } else expect(await page.getByRole("region",{name:"Detalle horario desplazable"}).evaluate(el=>el.scrollWidth<=el.clientWidth)).toBe(true);
    await page.screenshot({path:testInfo.outputPath(`clima-${width}.png`),fullPage:true});
  }
  await page.setViewportSize(originalViewport);
  await page.screenshot({ path: testInfo.outputPath("clima.png"), fullPage: true });
  await pool.query("update weather_cache set fetched_at=now()-interval '4 hours',retry_at=now()+interval '5 minutes' where key='open-meteo:v1:3843123'");
  await page.getByRole("button", { name: "Volver a consultar" }).click(); await expect(page.getByRole("status")).toContainText("Datos desactualizados");
  await page.route("**/api/weather", route => route.abort("internetdisconnected"));
  await page.clock.fastForward(25 * 3600_000);
  await expect(page.getByRole("heading", { name: "Hora por hora", exact: true })).toHaveCount(0);
  await expect(page.getByText("Pronóstico no disponible. Podés reintentar en unos minutos.", { exact: true })).toBeVisible();
  await page.route("**/api/weather/places", route => route.fulfill({ status: 401, json: { error: "Fixture de acceso revocado" } }));
  await page.clock.fastForward(60_000);
  await expect(page.getByLabel("Lugar que querés mirar")).toHaveCount(0);
});

test("family places: search cancellation, add, personal selection and admin removal", async ({ page }) => {
  const id = 1900000100;
  const place = { id, name: "Ciudad de prueba", province: "Provincia de prueba", country: "País de prueba", countryCode: "AR", latitude: -38, longitude: -68, timezone: "America/Argentina/Salta" };
  try {
    await pool.query("insert into weather_places(id,name,province,country,country_code,latitude,longitude,timezone) values($1,$2,$3,$4,$5,$6,$7,$8)", [id, place.name, place.province, place.country, place.countryCode, place.latitude, place.longitude, place.timezone]);
    await pool.query("insert into weather_cache(key,place_id,payload,fetched_at) select $1,$2,payload,now() from weather_cache where key='open-meteo:v1:3843123'", [`open-meteo:v1:${id}`, id]);
    await page.route("**/api/weather/search?*", async route => {
      const q = new URL(route.request().url()).searchParams.get("q");
      if (q === "Anterior") await new Promise(r => setTimeout(r, 900));
      await route.fulfill({ json: { places: q === "Anterior" ? [{ ...place, name: "Respuesta anterior" }] : [place], truncated: false } }).catch(() => {});
    });
    await page.goto("/clima");
    const selector = page.getByLabel("Lugar que querés mirar");
    await expect(selector).toBeVisible();
    await expect(selector.getByRole("option")).toHaveText(["Neuquén","Canals (Córdoba)","Córdoba capital"]);
    await selector.selectOption("3862883");
    await expect(page.getByRole("heading",{name:"Canals",exact:true})).toBeVisible();
    await selector.selectOption("3860259");
    await expect(page.getByRole("heading",{name:"Córdoba capital",exact:true})).toBeVisible();
    await page.reload();
    await expect(page.getByRole("heading",{name:"Córdoba capital",exact:true})).toBeVisible();
    await selector.selectOption("3843123");
    await expect(page.getByRole("heading",{name:"Neuquén",exact:true})).toBeVisible();
    await page.getByText("Agregar o administrar lugares", { exact: true }).click();
    const search = page.getByLabel("Buscar una ciudad para agregar");
    await search.fill("Anterior"); await page.waitForRequest("**/api/weather/search?q=Anterior");
    await search.fill("Nueva");
    await expect(page.getByRole("button", { name: /Agregar Ciudad de prueba/ })).toBeVisible();
    await expect(page.getByText("Respuesta anterior", { exact: false })).toHaveCount(0);
    await page.getByRole("button", { name: /Agregar Ciudad de prueba/ }).click();
    await expect(page.getByRole("heading", { name: "Ciudad de prueba", exact: true })).toBeVisible();
    await expect(page.getByLabel("Lugar que querés mirar")).toHaveValue(String(id));
    await page.reload(); await page.getByText("Agregar o administrar lugares", { exact: true }).click();
    await expect(page.getByLabel("Lugar que querés mirar")).toHaveValue(String(id));
    await page.getByRole("button", { name: "Volver a Neuquén" }).click();
    await expect(page.getByRole("heading", { name: "Neuquén", exact: true })).toBeVisible();
    await page.getByText("Administrar lugares", { exact: true }).click();
    page.once("dialog",dialog=>dialog.dismiss());
    await page.getByRole("button", { name: "Quitar Ciudad de prueba de la familia" }).click();
    await expect(page.getByLabel("Lugar que querés mirar").getByRole("option")).toHaveCount(4);
    page.once("dialog",dialog=>dialog.accept());
    await page.getByRole("button", { name: "Quitar Ciudad de prueba de la familia" }).click();
    await expect(page.getByLabel("Lugar que querés mirar").getByRole("option")).toHaveCount(3);
    expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  } finally {
    await pool.query("delete from weather_preferences where place_id=$1", [id]);
    await pool.query("delete from weather_family_places where place_id=$1", [id]);
    await pool.query("delete from weather_cache where place_id=$1", [id]);
    await pool.query("delete from weather_places where id=$1", [id]);
  }
});


test("pressure: first screen, clear ranges only today, keyboard details and old caches", async ({page},testInfo) => {
  const now = Date.parse("2026-12-11T15:30:00Z");
  await page.clock.install({time:new Date(now)});
  const place = {id:3843123,name:"Ciudad de Neuquén",province:"Neuquén",country:"Argentina",countryCode:"AR",latitude:-38.95,longitude:-68.06,timezone:"America/Argentina/Salta"};
  const start = Date.parse("2026-12-11T03:00:00Z")/1000;
  const hours = Array.from({length:192},(_,i)=>({time:start+i*3600,temperature:20+i%8,apparent:18+i%10,probability:i%5===0?40:10,precipitation:i%5===0?0.2:0,wind:12,gusts:25,pressureMsl:1015+(i%4)*0.1}));
  let oldCache = false;
  await page.route("**/api/weather",route=>route.fulfill({json:{place,forecast:{timezone:place.timezone,hours:oldCache?hours.map(h=>Object.fromEntries(Object.entries(h).filter(([key])=>key!=="pressureMsl"))):hours},fetchedAt:new Date(now).toISOString(),stale:false}}));
  await page.goto("/clima");
  const pressure = page.getByRole("region",{name:"Presión atmosférica",exact:true});
  await expect(pressure).toContainText("Entre 1010 y 1020 hPa en nuestra escala de referencia.");
  await pressure.getByText("Qué significa la presión",{exact:true}).click();
  await expect(pressure).toContainText("para decidir si salir, mirá también lluvia y viento");
  await expect(pressure).not.toContainText("¿Cómo te sentís?");
  await expect(pressure).not.toContainText("meteorosensibilidad");
  await pressure.getByText("Qué significa la presión",{exact:true}).click();
  const quick = page.getByRole("navigation",{name:"Resumen rápido del día"});
  for (const width of [360,390]) {
    await page.setViewportSize({width,height:844});
    await page.evaluate(()=>scrollTo(0,0));
    expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
    expect(await quick.evaluate(el=>getComputedStyle(el).gridTemplateColumns.split(" ").length)).toBe(2);
    if(width===390){
      for(const locator of [page.getByLabel("Lugar que querés mirar"),page.getByRole("heading",{name:"Lo que queda de hoy"}),quick]) {
        expect(await locator.evaluate(el=>{const r=el.getBoundingClientRect();return r.top>=0&&r.bottom<=innerHeight})).toBe(true);
      }
    }
    await page.screenshot({path:testInfo.outputPath(`presion-hoy-${width}.png`),fullPage:true});
  }
  await quick.getByRole("link",{name:/Presión/}).click();
  await expect(page).toHaveURL(/#pressure-title$/);
  await expect(page.locator("#pressure-title")).toBeFocused();
  await page.getByRole("navigation",{name:"Elegir día del pronóstico"}).getByRole("button").nth(1).click();
  await expect(pressure).toContainText("Valor central del día");
  await expect(pressure).not.toContainText("Entre 1010 y 1020 hPa en nuestra escala de referencia.");
  const row = page.locator("details").filter({has:page.locator("summary").filter({hasText:/00:00/})}).first();
  await row.locator("summary").focus(); await page.keyboard.press("Enter");
  await expect(row).toHaveAttribute("open", "");
  await expect(row).toContainText("1.015,0 hPa");
  await expect(row).not.toContainText("Entre 1010 y 1020 hPa en nuestra escala de referencia.");
  expect((await new AxeBuilder({page}).analyze()).violations).toEqual([]);
  await page.locator("html").evaluate(el=>el.style.fontSize="200%");
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
  await page.screenshot({path:testInfo.outputPath("presion-texto-ampliado.png"),fullPage:true});
  await page.locator("html").evaluate(el=>el.style.fontSize="");
  oldCache=true;
  await page.getByRole("button",{name:"Volver a consultar"}).click();
  await expect(pressure).toContainText("No hay valores de presión disponibles");
  await expect(page.getByRole("heading",{name:"Hora por hora",exact:true})).toBeVisible();
  await expect(pressure).not.toContainText("Entre 1010 y 1020 hPa en nuestra escala de referencia.");
});
