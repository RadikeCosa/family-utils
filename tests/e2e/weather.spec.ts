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
    expect(await page.getByRole("region",{name:"Detalle horario desplazable"}).evaluate(el=>el.scrollWidth<=el.clientWidth)).toBe(true);
    await page.screenshot({path:testInfo.outputPath(`clima-${width}.png`),fullPage:true});
  }
  await page.setViewportSize(originalViewport);
  await page.screenshot({ path: testInfo.outputPath("clima.png"), fullPage: true });
  for (const width of [360, 390, 768, 1024, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
    await page.screenshot({ path: testInfo.outputPath(`clima-${width}.png`), fullPage: true });
  }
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
    const shortcuts = page.getByRole("navigation",{name:"Lugares frecuentes"});
    await expect(shortcuts.getByRole("button")).toHaveCount(3);
    await shortcuts.getByRole("button",{name:"Canals",exact:true}).click();
    await expect(page.getByRole("heading",{name:"Canals",exact:true})).toBeVisible();
    await shortcuts.getByRole("button",{name:"Córdoba capital",exact:true}).click();
    await expect(page.getByRole("heading",{name:"Córdoba capital",exact:true})).toBeVisible();
    await page.reload();
    await expect(page.getByRole("heading",{name:"Córdoba capital",exact:true})).toBeVisible();
    await shortcuts.getByRole("button",{name:"Neuquén",exact:true}).focus(); await page.keyboard.press("Enter");
    await expect(page.getByRole("heading",{name:"Neuquén",exact:true})).toBeVisible();
    await page.getByText("Cambiar o agregar lugar", { exact: true }).click();
    const search = page.getByLabel("Buscar una ciudad para agregar");
    await search.fill("Anterior"); await page.waitForRequest("**/api/weather/search?q=Anterior");
    await search.fill("Nueva");
    await expect(page.getByRole("button", { name: /Agregar Ciudad de prueba/ })).toBeVisible();
    await expect(page.getByText("Respuesta anterior", { exact: false })).toHaveCount(0);
    await page.getByRole("button", { name: /Agregar Ciudad de prueba/ }).click();
    await expect(page.getByRole("heading", { name: "Ciudad de prueba", exact: true })).toBeVisible();
    await expect(page.getByLabel("Lugar que querés mirar")).toHaveValue(String(id));
    await page.reload(); await page.getByText("Cambiar o agregar lugar", { exact: true }).click();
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

test("GPS: consent, client-only coordinates, strict ambiguity and failures preserve selection", async ({ page, baseURL }) => {
  test.setTimeout(60000);
  const place = { id: 3843123, name: "Ciudad de Neuquén", province: "Provincia del Neuquén", country: "Argentina", countryCode: "AR", latitude: -38.95078, longitude: -68.0592, timezone: "America/Argentina/Salta" };
  const bodies: Record<string, unknown>[] = [], providerCalls: string[] = [];
  let mode = "ok", adds = 0;
  page.on("request", request => {
    if (request.url().startsWith(`${baseURL}/api/weather/resolve`) && request.method() === "POST") bodies.push(request.postDataJSON());
    if (request.url().startsWith(`${baseURL}/api/weather/places`) && request.method() === "POST") adds++;
  });
  await pool.query("insert into weather_search_cache(key,places) values('AR:ciudad de neuquen',$1) on conflict(key) do update set places=$1,fetched_at=now()", [JSON.stringify([place])]);
  await page.context().grantPermissions(["geolocation"], { origin: baseURL });
  await page.context().setGeolocation({ latitude: -38.95, longitude: -68.05 });
  // Synthetic GPS is intercepted here and never sent to the real provider.
  await page.route("https://api.bigdatacloud.net/**", async route => {
    providerCalls.push(route.request().url());
    expect(route.request().headers()["cookie"]).toBeUndefined();
    expect(route.request().headers()["referer"]).toBeUndefined();
    if (mode === "error") return route.fulfill({ status: 500, headers: { "access-control-allow-origin": "*" }, json: { error: "fixture" } });
    if (mode === "slow") { await new Promise(r => setTimeout(r, 5500)); }
    await route.fulfill({ headers: { "access-control-allow-origin": "*" }, json: { city: place.name, principalSubdivision: mode === "ambiguous" ? "Otra provincia" : place.province, countryCode: "AR", latitude: -38.95, longitude: -68.05, localityInfo: {} } }).catch(() => {});
  });
  try {
    const response = await page.goto("/clima"); expect(response!.headers()["content-security-policy"]).toContain("connect-src 'self' https://api.bigdatacloud.net");
    await page.getByText("Cambiar o agregar lugar", { exact: true }).click();
    await page.getByText("Usar mi ubicación", { exact: true }).click();
    await expect(page.getByText("Para identificar tu localidad, compartiremos tu posición e IP con BigDataCloud.", { exact: true })).toBeVisible();
    expect(providerCalls).toHaveLength(0);
    await page.getByRole("button", { name: "Continuar", exact: true }).click();
    await expect(page.getByRole("status").filter({ hasText: "Localidad agregada" })).toBeVisible();
    expect(providerCalls).toHaveLength(1); expect(bodies).toHaveLength(1);
    expect(Object.keys(bodies[0]).sort()).toEqual(["countryCode", "name", "province"]);
    expect(bodies[0]).toEqual({ name: place.name, province: place.province, countryCode: "AR" });
    expect(adds).toBe(1);
    mode = "ambiguous";
    await page.getByRole("button", { name: "Continuar", exact: true }).click();
    await expect(page.getByRole("list", { name: "Localidades para confirmar" })).toBeVisible(); expect(adds).toBe(1);
    await page.getByRole("button", { name: /^Elegir Ciudad de Neuquén,/ }).click();
    await expect(page.getByRole("status").filter({ hasText: "Localidad agregada" })).toBeVisible(); expect(adds).toBe(2);
    mode = "error";
    await page.getByRole("button", { name: "Continuar", exact: true }).click();
    await expect(page.getByRole("alert").filter({ hasText: "Conservamos el lugar anterior" })).toContainText("Conservamos el lugar anterior");
    await expect(page.getByLabel("Lugar que querés mirar")).toHaveValue("3843123");
    mode = "slow";
    await page.getByRole("button", { name: "Continuar", exact: true }).click();
    await expect(page.getByRole("alert").filter({ hasText: "Conservamos el lugar anterior" })).toContainText("Conservamos el lugar anterior", { timeout: 10000 });
    const beforeDenied = providerCalls.length;
    await page.evaluate(() => Object.defineProperty(navigator, "geolocation", { configurable: true, value: { getCurrentPosition: (_success: unknown, error: (value: unknown) => void) => error({ code: 1, message: "fixture denied" }) } }));
    await page.getByRole("button", { name: "Continuar", exact: true }).click();
    await expect(page.getByRole("alert").filter({ hasText: "Conservamos el lugar anterior" })).toContainText("Conservamos el lugar anterior"); expect(providerCalls).toHaveLength(beforeDenied);
    expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
    expect(await pool.query("select column_name from information_schema.columns where table_name='weather_preferences' and column_name in ('latitude','longitude')").then(r => r.rowCount)).toBe(0);
  } finally { await pool.query("delete from weather_search_cache where key='AR:ciudad de neuquen'"); }
});
