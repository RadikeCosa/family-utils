import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import pg from "pg";
import { countries } from "../../src/lib/geography/content";

test.setTimeout(120_000);

const databaseUrl = process.env.FAMILY_UTILS_TEST_DATABASE_URL;
if (!databaseUrl) throw new Error('Geography tests require an explicit isolated test database');
const target = new URL(databaseUrl);
if (!['localhost','127.0.0.1'].includes(target.hostname) || !target.pathname.endsWith('_test')) throw new Error('Geography tests only accept a local test database');

test('geography requires membership', async ({ page }) => {
  await page.goto('/geografia');
  await expect(page).toHaveURL(/\/acceso$/);
  await page.goto('/geografia/ar');
  await expect(page).toHaveURL(/\/acceso$/);
});

test('regional study, all country cards, accessible maps and mobile navigation', async ({ page, context, baseURL }) => {
  const pool = new pg.Pool({ connectionString: databaseUrl });
  let familyId: string | undefined, userId: string | undefined;
  try {
    const prepared = await context.request.post('/api/access/prepare', { headers: { Origin: baseURL!, 'x-forwarded-for': `2001:db8:${randomUUID().slice(0,4)}::1` } });
    expect(prepared.status()).toBe(200);
    userId = (await (await context.request.get('/api/auth/get-session')).json()).user.id;
    familyId = (await pool.query("INSERT INTO families(name) VALUES('Familia de geografía de prueba') RETURNING id")).rows[0].id;
    const memberId = (await pool.query("INSERT INTO members(family_id,name,role) VALUES($1,'Alex','member') RETURNING id",[familyId])).rows[0].id;
    await pool.query('INSERT INTO member_devices(member_id,auth_user_id) VALUES($1,$2)',[memberId,userId]);
    await page.goto('/geografia');
    await expect(page.getByRole('heading',{name:'Descubramos Sudamérica'})).toBeVisible();
    await expect(page.locator('#paises li')).toHaveCount(12);
    for (const width of [360,390,768,1024,1440]) {
      await page.setViewportSize({width,height:900});
      expect(await page.evaluate(()=>document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
      expect((await new AxeBuilder({page}).analyze()).violations).toEqual([]);
      await page.screenshot({path:test.info().outputPath(`region-${width}.png`),fullPage:true});
    }
    for (const country of countries) {
      const response = await page.goto(`/geografia/${country.id}`);
      expect(response?.status(), `Ficha ${country.id}: respuesta HTTP`).toBe(200);
      await expect(page.getByRole('heading',{name:country.name,exact:true}), `Ficha ${country.id}: título visible`).toBeVisible();
      await expect(page.getByAltText(country.flagDescription,{exact:true}), `Ficha ${country.id}: bandera visible`).toBeVisible();
      await expect(page.getByText(country.capital,{exact:true}), `Ficha ${country.id}: capital visible`).toBeVisible();
      expect(await page.locator('img').evaluateAll(images=>images.every(img=>(img as HTMLImageElement).complete && (img as HTMLImageElement).naturalWidth>0))).toBe(true);
      await page.setViewportSize({width:390,height:844});
      expect(await page.locator('main footer a').evaluateAll(links=>links.every(link=>link.getBoundingClientRect().height>=44)), `Ficha ${country.id}: fuentes con área táctil mínima`).toBe(true);
      expect(await page.evaluate(()=>document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
      expect((await new AxeBuilder({page}).analyze()).violations).toEqual([]);
      await page.screenshot({path:test.info().outputPath(`country-${country.id}.png`),fullPage:true});
    }
    await page.goto('/geografia/bo');
    await expect(page.getByText('Capital constitucional',{exact:true})).toBeVisible();
    await page.getByRole('link',{name:'Brasil →',exact:true}).click();
    await expect(page).toHaveURL(/\/geografia\/br$/);
    await page.getByRole('link',{name:'← Países de Sudamérica',exact:true}).click();
    await expect(page).toHaveURL(/\/geografia#paises$/);
    // A URL change can precede the destination commit/focus restoration.
    // Start keyboard traversal from a known rendered card, not a detached link.
    const firstCard = page.locator('#paises').getByRole('link', {name:/Argentina/});
    const secondCard = page.locator('#paises').getByRole('link', {name:/Bolivia/});
    await expect(firstCard, 'Índice de países listo después del regreso').toBeVisible();
    await firstCard.focus();
    await page.keyboard.press('Tab');
    await expect(secondCard, 'Tab avanza de Argentina a Bolivia').toBeFocused();
    const invalid = await context.request.get('/geografia/unknown');
    expect(invalid.status()).toBe(404);
    await pool.query('UPDATE members SET archived_at=now() WHERE id=$1',[memberId]);
    await page.goto('/geografia');
    await expect(page).toHaveURL(/\/acceso$/);
  } finally {
    if (familyId) await pool.query('DELETE FROM families WHERE id=$1',[familyId]);
    if (userId) await pool.query('DELETE FROM "user" WHERE id=$1',[userId]);
    await pool.end();
  }
});
