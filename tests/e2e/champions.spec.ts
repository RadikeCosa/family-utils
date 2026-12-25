import { expect, request as playwrightRequest, test } from "@playwright/test";
import pg from "pg";
import { randomUUID } from "node:crypto";
import { championsBundle } from "../helpers/champions-bundle";
import { championsCleanupTables, championsIdentityTables } from "../helpers/champions";
const connectionString=process.env.FAMILY_UTILS_TEST_DATABASE_URL;
test.skip(!connectionString,"requires isolated PostgreSQL");
const baseURL="http://localhost:3318";
let pool:pg.Pool,api:Awaited<ReturnType<typeof playwrightRequest.newContext>>,familyId:string,userId:string;
const extraUsers:string[]=[];
test.beforeEach(async({page})=>{
 pool=new pg.Pool({connectionString});familyId=(await pool.query("INSERT INTO families(name) VALUES($1) RETURNING id",[`champions-ui-${randomUUID()}`])).rows[0].id;
 api=await playwrightRequest.newContext({baseURL});const p=await api.post('/api/access/prepare',{headers:{Origin:baseURL,"x-forwarded-for":`203.0.113.${Math.floor(Math.random()*150)+1}`}});expect(p.status()).toBe(200);
 userId=(await (await api.get('/api/auth/get-session')).json()).user.id;
 const member=(await pool.query("INSERT INTO members(family_id,name,role) VALUES($1,'Champions admin','administrator') RETURNING id",[familyId])).rows[0].id;await pool.query("INSERT INTO sports_champions_switches(family_id,enabled) VALUES($1,true) ON CONFLICT(family_id) DO UPDATE SET enabled=true",[familyId]);
 await pool.query("INSERT INTO member_devices(member_id,auth_user_id) VALUES($1,$2)",[member,userId]);await page.context().addCookies((await api.storageState()).cookies);
});
test.afterEach(async()=>{await api?.dispose();if(familyId){await pool.query("DELETE FROM audit_events WHERE family_id=$1",[familyId]);for(const table of [...championsCleanupTables,'sports_events',...championsIdentityTables])await pool.query(`DELETE FROM ${table} WHERE family_id=$1`,[familyId]);await pool.query("DELETE FROM families WHERE id=$1",[familyId]);}for(const id of [userId,...extraUsers.splice(0)])if(id)await pool.query('DELETE FROM "user" WHERE id=$1',[id]);await pool?.end();});
async function importAgenda(bundle:ReturnType<typeof championsBundle>){const p=await api.post('/api/sports/champions/import',{data:{mode:'preview',bundle}});expect(p.status(),await p.text()).toBe(200);const r=await api.post('/api/sports/champions/import',{data:{mode:'import',bundle,token:(await p.json()).token}});expect(r.status(),await r.text()).toBe(200);return (await r.json()).roundId as string;}
test('Champions: errors together, preview without writes, import and own predictions',async({page})=>{
 await page.goto('/deportes?sport=champions');await expect(page.getByRole('button',{name:'Champions',exact:true})).toHaveAttribute('aria-pressed','true');await page.getByText('Administrar Champions',{exact:true}).click();
 const bundle=championsBundle(),invalid=structuredClone(bundle);invalid.rounds[0].matches[0].homeTeam='missing';invalid.rounds[0].matches[1].awayTeam='missing';
 await page.getByText('Pegar JSON',{exact:true}).first().click();const input=page.getByLabel('Contenido JSON de Champions', {exact:true});await input.fill(JSON.stringify(invalid));await page.getByRole('button',{name:'Validar agenda Champions'}).click();await expect(page.getByRole('main').getByRole('alert')).toContainText('Local desconocido');await expect(page.getByRole('main').getByRole('alert')).toContainText('Visitante desconocido');
 await input.fill(JSON.stringify(bundle));await page.getByRole('button',{name:'Validar agenda Champions'}).click();await expect(page.getByRole('region',{name:'Vista previa de Champions'})).toBeVisible();expect((await pool.query("SELECT count(*)::int AS n FROM sports_events WHERE family_id=$1",[familyId])).rows[0].n).toBe(0);
 await page.getByRole('button',{name:'Confirmar agenda Champions'}).click();await expect(page.getByRole('heading',{name:'Jornada 3',exact:true})).toBeVisible();
 const known=page.getByRole('article',{name:'Club Alfa vs Club Beta'});await expect(known).toContainText('15:00');await expect(known).toContainText('Sede neutral');await known.getByRole('button',{name:'Local: Club Alfa',exact:true}).click();await expect(known.getByRole('button',{name:'Local: Club Alfa',exact:true})).toHaveAttribute('aria-pressed','true');await expect(page.getByRole('progressbar',{name:'Pronósticos completados'})).toHaveAttribute('aria-valuenow','1');await expect(page.getByRole('link',{name:'Tabla familiar'})).toHaveAttribute('href','#champions-table');
 const unknown=page.getByRole('article',{name:'Club Gamma vs Club Delta'});await expect(unknown).toContainText('Horario a confirmar');await expect(unknown.getByRole('button',{name:'Empate',exact:true})).toBeDisabled();
 for(const width of [360,390,430,1365]){await page.setViewportSize({width,height:900});expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);if(width===1365)await page.screenshot({path:`test-results/champions-desktop-${test.info().project.name.replaceAll(' ','-')}.png`,fullPage:true});}await page.setViewportSize({width:390,height:844});
 const {default:AxeBuilder}=await import('@axe-core/playwright');expect((await new AxeBuilder({page}).analyze()).violations).toEqual([]);
 await page.screenshot({path:`test-results/champions-${test.info().project.name.replaceAll(' ','-')}.png`,fullPage:true});
});
test('Champions: navigation retains old partial jornadas and hides peer participation',async({page})=>{
 const bundle=championsBundle(),old=await importAgenda(bundle),nextBundle=championsBundle(new Date(Date.now()+10*86400000),'league-4');nextBundle.checkedAt=new Date().toISOString();const next=await importAgenda(nextBundle);
 const peer=await playwrightRequest.newContext({baseURL});try{expect((await peer.post('/api/access/prepare',{headers:{Origin:baseURL,"x-forwarded-for":`198.51.${Math.floor(Math.random()*200)+1}.${Math.floor(Math.random()*200)+1}`}})).status()).toBe(200);const user=(await (await peer.get('/api/auth/get-session')).json()).user.id;extraUsers.push(user);const member=(await pool.query("INSERT INTO members(family_id,name) VALUES($1,'Peer hidden') RETURNING id",[familyId])).rows[0].id;await pool.query("INSERT INTO member_devices(member_id,auth_user_id) VALUES($1,$2)",[member,user]);const first=(await (await peer.get(`/api/sports/champions?round=${old}`)).json()).matches.find((m:{startsAt:string|null})=>m.startsAt);expect((await peer.put(`/api/sports/champions/events/${first.id}/predictions`,{data:{choice:'home'}})).status()).toBe(200);
 await pool.query("UPDATE sports_events SET starts_at=NULL,status='postponed' WHERE id=$1",[first.id]);await pool.query("UPDATE sports_football_rounds SET original_from=CURRENT_DATE-3,original_through=CURRENT_DATE-2 WHERE id=$1",[old]);
 await page.goto('/deportes?sport=champions');await expect(page.getByRole('heading',{name:'Jornada 4',exact:true})).toBeVisible();const older=page.getByRole('button',{name:/Jornada 3/});await expect(older).toContainText('Parcial');await older.focus();await page.keyboard.press('Enter');await expect(page).toHaveURL(new RegExp(`round=${old}`));await expect(page.getByRole('heading',{name:'Jornada 3',exact:true})).toBeVisible();await expect(page.getByText('Peer hidden',{exact:true})).toHaveCount(0);await expect(page.getByRole('progressbar',{name:'Pronósticos completados'})).toHaveAttribute('aria-valuenow','0');
 const response=await (await api.get(`/api/sports/champions?round=${old}`)).json();expect(response.matches.every((m:{prediction:{choices:unknown[]}})=>m.prediction.choices.length===0)).toBe(true);expect(JSON.stringify(response)).not.toContain(member);
 await page.getByRole('button',{name:/Jornada 4/}).click();await expect(page).toHaveURL(new RegExp(`round=${next}`));await page.goBack();await expect(page).toHaveURL(new RegExp(`round=${old}`));await expect(page.getByRole('heading',{name:'Jornada 3',exact:true})).toBeVisible();await page.goForward();await expect(page).toHaveURL(new RegExp(`round=${next}`));expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
 }finally{await peer.dispose();}
});
test('Champions: results preview, 90-minute score and partial/final family table',async({page})=>{
 const round=await importAgenda(championsBundle());
 await page.goto(`/deportes?sport=champions&round=${round}`);
 const first=page.getByRole('article',{name:'Club Alfa vs Club Beta'});await first.getByRole('button',{name:'Empate',exact:true}).click();await expect(first.getByRole('button',{name:'Empate',exact:true})).toHaveAttribute('aria-pressed','true');
 await expect(first.getByRole('region',{name:/^Pronósticos de la familia ·/}).getByText('Champions admin',{exact:true})).toHaveCount(0);
 const events=(await pool.query('SELECT id,title FROM sports_events WHERE family_id=$1 ORDER BY title',[familyId])).rows;
 await pool.query("UPDATE sports_events SET starts_at=clock_timestamp()-interval '2 hours' WHERE id=$1",[events[0].id]);
 await page.reload();await page.getByText('Importar resultados Champions',{exact:true}).click();
 const bundle={schemaVersion:1,sport:'champions',type:'results',period:'90_minutes',checkedAt:new Date().toISOString(),roundId:round,results:[{eventId:events[0].id,homeGoals:0,awayGoals:0,source:'https://www.uefa.com/uefachampionsleague/'}]};
 await page.getByText('Pegar JSON',{exact:true}).last().click();await page.getByLabel('Contenido JSON de resultados Champions',{exact:true}).fill(JSON.stringify(bundle));await page.getByRole('button',{name:'Validar resultados Champions',exact:true}).click();await expect(page.getByRole('region',{name:'Vista previa de resultados Champions'})).toContainText('0–0 a los 90 minutos');expect((await pool.query('SELECT count(*)::int n FROM sports_football_results WHERE family_id=$1',[familyId])).rows[0].n).toBe(0);
 await page.getByRole('button',{name:'Confirmar resultados Champions',exact:true}).click();
 const table=page.getByRole('region',{name:'Tabla familiar de Champions'});await expect(table.getByRole('heading',{name:'Tabla familiar · Parcial'})).toBeVisible();await expect(table.getByRole('row',{name:'1 Champions admin 1'})).toBeVisible();await expect(page.getByText('Resultado a los 90 minutos: 0–0',{exact:true})).toBeVisible();
 const familyPicks=first.getByRole('region',{name:/^Pronósticos de la familia ·/});await expect(familyPicks.getByText('Champions admin',{exact:true})).toBeVisible();await expect(familyPicks.getByText('Empate',{exact:true})).toBeVisible();await expect(familyPicks.getByText('Acertó · +1 punto',{exact:true})).toBeVisible();
 await pool.query("UPDATE sports_events SET starts_at=clock_timestamp()-interval '2 hours' WHERE id=$1",[events[1].id]);
 bundle.results=[{...bundle.results[0],eventId:events[1].id,homeGoals:1,awayGoals:2}];const preview=await api.post('/api/sports/champions/results',{data:{mode:'preview',bundle}});expect(preview.status(),await preview.text()).toBe(200);expect((await api.post('/api/sports/champions/results',{data:{mode:'import',bundle,token:(await preview.json()).token}})).status()).toBe(200);
 await page.reload();await expect(page.getByRole('heading',{name:'Tabla familiar · Final'})).toBeVisible();await expect(page.getByRole('region',{name:'Tabla familiar de Champions'}).getByRole('row',{name:'1 Champions admin 1'})).toBeVisible();
 bundle.results=[{...bundle.results[0],homeGoals:1,awayGoals:0}];await page.getByText('Importar resultados Champions',{exact:true}).click();await page.getByText('Pegar JSON',{exact:true}).last().click();await page.getByLabel('Contenido JSON de resultados Champions',{exact:true}).fill(JSON.stringify(bundle));await page.getByRole('button',{name:'Validar resultados Champions',exact:true}).click();const correctionPreview=page.getByRole('region',{name:'Vista previa de resultados Champions'});await expect(correctionPreview).toContainText('1–2 → 1–0');await expect(correctionPreview).toContainText('1 correcciones');const correctionResponse=page.waitForResponse(r=>r.url().endsWith('/api/sports/champions/results')&&r.request().method()==='POST');page.once('dialog',dialog=>dialog.accept());await page.getByRole('button',{name:'Confirmar resultados Champions',exact:true}).click();expect((await correctionResponse).status()).toBe(200);await expect(page.getByRole('heading',{name:'Tabla familiar · Final'})).toBeVisible();await expect(page.getByRole('region',{name:'Tabla familiar de Champions'}).getByRole('row',{name:'1 Champions admin 1'})).toBeVisible();await expect.poll(async()=>(await pool.query('SELECT count(*)::int n FROM sports_football_result_corrections WHERE family_id=$1',[familyId])).rows[0].n).toBe(1);
 await page.screenshot({path:`test-results/champions-results-${test.info().project.name.replaceAll(' ','-')}.png`,fullPage:true});
 const {default:AxeBuilder}=await import('@axe-core/playwright');expect((await new AxeBuilder({page}).analyze()).violations).toEqual([]);expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
});
test('Champions: an administrator can void a suspended match for the prode without calling it cancelled',async({page})=>{
 const round=await importAgenda(championsBundle()),event=(await pool.query("SELECT id FROM sports_events WHERE family_id=$1 AND title='Club Alfa vs Club Beta'",[familyId])).rows[0].id;await pool.query("UPDATE sports_events SET status='suspended',starts_at=clock_timestamp()-interval '2 hours' WHERE id=$1",[event]);
 await page.goto(`/deportes?sport=champions&round=${round}`);const resolution=page.getByText('Resolver partido suspendido', {exact:false}).first();await expect(resolution).toBeVisible();await resolution.click();await page.getByLabel('Resolución').selectOption('void_for_prode');await page.getByLabel('Motivo auditado').fill('El organizador no confirmó reanudación');const response=page.waitForResponse(r=>r.url().includes(`/api/sports/champions/events/${event}/resolution`)&&r.request().method()==='POST');page.once('dialog',dialog=>dialog.accept());await page.getByRole('button',{name:'Revisar y confirmar resolución'}).click();expect((await response).status()).toBe(200);
 await expect.poll(async()=>(await pool.query('SELECT count(*)::int n FROM sports_football_resolutions WHERE event_id=$1',[event])).rows[0].n).toBe(1);const stored=(await pool.query('SELECT e.status,r.kind,r.reason FROM sports_events e JOIN sports_football_resolutions r ON r.event_id=e.id WHERE e.id=$1',[event])).rows[0];expect(stored).toEqual({status:'suspended',kind:'void_for_prode',reason:'El organizador no confirmó reanudación'});expect((await pool.query('SELECT count(*)::int n FROM sports_football_results WHERE event_id=$1',[event])).rows[0].n).toBe(0);
 const match=page.getByRole('article',{name:'Club Alfa vs Club Beta'});await expect(match).toContainText('Anulado para el prode');await expect(match).not.toContainText('Cancelado');const table=page.getByRole('region',{name:'Tabla familiar de Champions'});await expect(table).toContainText('0 de 1 partidos computables');
 await expect(page).toHaveTitle('Family Utils — aplicaciones para tu familia');
 const {default:AxeBuilder}=await import('@axe-core/playwright');expect((await new AxeBuilder({page}).analyze()).violations).toEqual([]);
});
test('Champions: one thread per jornada preserves independent drafts across rounds, tabs and reprogramming',async({page})=>{
 const first=await importAgenda(championsBundle()),nextBundle=championsBundle(new Date(Date.now()+10*86400000),'league-4');nextBundle.checkedAt=new Date().toISOString();const next=await importAgenda(nextBundle);
 const path=`/api/sports/champions/rounds/${first}/comments`;const seed=await api.post(path,{data:{body:'Un hilo para los dos días'}});expect(seed.status()).toBe(201);
 await page.goto(`/deportes?sport=champions&round=${first}`);const thread=page.getByRole('region',{name:'Conversación familiar'});await expect(page.getByRole('heading',{name:'Conversación de la jornada',exact:true})).toHaveCount(1);await expect(thread.getByText('Un hilo para los dos días',{exact:true})).toBeVisible();const input=thread.getByLabel('Escribí un comentario');await input.fill('Borrador Jornada 3');
 let navigate=page.getByRole('button',{name:/Jornada 4/});await navigate.focus();await page.keyboard.press('Enter');await expect(page.getByRole('heading',{name:'Jornada 4',exact:true})).toBeFocused();await expect(input).toHaveValue('');await input.fill('Borrador Jornada 4');
 navigate=page.getByRole('button',{name:/Jornada 3/});await navigate.focus();await page.keyboard.press('Enter');await expect(page.getByRole('heading',{name:'Jornada 3',exact:true})).toBeFocused();await expect(input).toHaveValue('Borrador Jornada 3');
 await page.getByRole('button',{name:'River',exact:true}).click();await expect(page.getByRole('region',{name:'Conversación familiar'})).toHaveCount(0);await page.getByRole('button',{name:'UFC',exact:true}).click();await page.getByRole('button',{name:'Champions',exact:true}).click();await expect(input).toHaveValue('Borrador Jornada 3');
 await pool.query("UPDATE sports_events SET starts_at=starts_at+interval '7 days',event_date=event_date+7,status='postponed' WHERE family_id=$1 AND round_id=$2",[familyId,first]);
 await page.getByRole('button',{name:/Jornada 4/}).click();await expect(page).toHaveURL(new RegExp(`round=${next}`));await expect(input).toHaveValue('Borrador Jornada 4');await page.getByRole('button',{name:/Jornada 3/}).click();await expect(input).toHaveValue('Borrador Jornada 3');await expect(thread.getByText('Un hilo para los dos días',{exact:true})).toBeVisible();
 await page.route(`**${path}`,route=>route.request().method()==='POST'?route.fulfill({status:503,contentType:'application/json',body:JSON.stringify({error:'No se pudo enviar; conservá tu borrador.'})}):route.continue());
 await thread.getByRole('button',{name:'Comentar',exact:true}).focus();await page.keyboard.press('Enter');await expect(thread.getByRole('alert')).toContainText('No se pudo enviar');await expect(input).toHaveValue('Borrador Jornada 3');await page.unroute(`**${path}`);
 await thread.getByRole('button',{name:'Comentar',exact:true}).focus();await page.keyboard.press('Enter');await expect(input).toHaveValue('');await expect(thread.getByText('Borrador Jornada 3',{exact:true})).toBeVisible();await expect(thread.getByRole('status')).toHaveText('Comentario publicado.');
 const comments=(await (await api.get(path)).json()).comments;expect(comments).toHaveLength(2);expect((await (await api.get(`/api/sports/champions/rounds/${next}/comments`)).json()).comments).toEqual([]);
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);const{default:AxeBuilder}=await import('@axe-core/playwright');expect((await new AxeBuilder({page}).analyze()).violations).toEqual([]);await page.screenshot({path:`test-results/champions-thread-${test.info().project.name.replaceAll(' ','-')}.png`,fullPage:true});
});
test('Champions: edit drafts survive navigation and saving an edit preserves the independent new-comment draft',async({page})=>{
 const first=await importAgenda(championsBundle()),nextBundle=championsBundle(new Date(Date.now()+10*86400000),'league-4');nextBundle.checkedAt=new Date().toISOString();await importAgenda(nextBundle);
 const path=`/api/sports/champions/rounds/${first}/comments`,created=await api.post(path,{data:{body:'Original de la jornada'}});expect(created.status()).toBe(201);const{id}=await created.json();
 await page.goto(`/deportes?sport=champions&round=${first}`);const thread=page.getByRole('region',{name:'Conversación familiar'}),compose=thread.getByLabel('Escribí un comentario');await thread.getByRole('button',{name:'Editar',exact:true}).click();await thread.getByLabel('Editar comentario').fill('Edición pendiente Jornada 3');await compose.fill('Comentario nuevo independiente');
 await page.getByRole('button',{name:/Jornada 4/}).click();await expect(thread.getByLabel('Editar comentario')).toHaveCount(0);await expect(compose).toHaveValue('');await compose.fill('Otro borrador Jornada 4');await page.getByRole('button',{name:/Jornada 3/}).click();await expect(thread.getByLabel('Editar comentario')).toHaveValue('Edición pendiente Jornada 3');await expect(compose).toHaveValue('Comentario nuevo independiente');
 await thread.getByRole('button',{name:'Guardar',exact:true}).focus();await page.keyboard.press('Enter');await expect(thread.getByText('Edición pendiente Jornada 3',{exact:true})).toBeVisible();await expect(compose).toHaveValue('Comentario nuevo independiente');
 await thread.getByRole('button',{name:'Editar',exact:true}).click();await thread.getByLabel('Editar comentario').fill('Edición local con conflicto');expect((await api.patch(`${path}/${id}`,{data:{action:'edit',expectedVersion:2,body:'Cambio remoto confirmado'}})).status()).toBe(200);await thread.getByRole('button',{name:'Guardar',exact:true}).click();await expect(thread.getByRole('alert')).toContainText('El comentario cambió');await expect(thread.getByLabel('Editar comentario')).toHaveValue('Edición local con conflicto');
 await page.getByRole('button',{name:'River',exact:true}).click();await page.getByRole('button',{name:'Champions',exact:true}).click();await expect(thread.getByLabel('Editar comentario')).toHaveValue('Edición local con conflicto');await expect(compose).toHaveValue('Comentario nuevo independiente');await thread.getByRole('button',{name:'Cancelar',exact:true}).click();await expect(thread.getByText('Cambio remoto confirmado',{exact:true})).toBeVisible();await expect(compose).toHaveValue('Comentario nuevo independiente');
 const stored=(await (await api.get(path)).json()).comments;expect(stored).toHaveLength(1);expect(stored[0].body).toBe('Cambio remoto confirmado');expect(stored[0].version).toBe(3);
});
test('Champions: a delayed comment response cannot erase newer text after returning to the jornada',async({page})=>{
 const first=await importAgenda(championsBundle()),next=championsBundle(new Date(Date.now()+10*86400000),'league-4');next.checkedAt=new Date().toISOString();await importAgenda(next);
 const path=`/api/sports/champions/rounds/${first}/comments`;let release!:()=>void,arrived!:()=>void;const hold=new Promise<void>(resolve=>release=resolve),started=new Promise<void>(resolve=>arrived=resolve);
 await page.route(`**${path}`,async route=>{if(route.request().method()!=='POST')return route.continue();arrived();await hold;await route.continue();});
 await page.goto(`/deportes?sport=champions&round=${first}`);const thread=page.getByRole('region',{name:'Conversación familiar'}),input=thread.getByLabel('Escribí un comentario');await input.fill('Envío anterior en curso');await thread.getByRole('button',{name:'Comentar',exact:true}).click();await started;
 await page.getByRole('button',{name:/Jornada 4/}).click();await expect(page.getByRole('heading',{name:'Jornada 4',exact:true})).toBeVisible();await page.getByRole('button',{name:/Jornada 3/}).click();await expect(page.getByRole('heading',{name:'Jornada 3',exact:true})).toBeVisible();await expect(input).toHaveValue('Envío anterior en curso');await input.fill('Texto nuevo todavía sin enviar');release();
 await expect.poll(async()=>(await (await api.get(path)).json()).comments.length).toBe(1);await page.getByRole('button',{name:/Jornada 4/}).click();await expect(page.getByRole('heading',{name:'Jornada 4',exact:true})).toBeVisible();await page.getByRole('button',{name:/Jornada 3/}).click();await expect(page.getByRole('heading',{name:'Jornada 3',exact:true})).toBeVisible();await expect(input).toHaveValue('Texto nuevo todavía sin enviar');await expect(thread.getByText('Envío anterior en curso',{exact:true})).toBeVisible();expect((await (await api.get(path)).json()).comments).toHaveLength(1);
});
test('Champions: remains available without a family switch and preserves the jornada',async({page})=>{
 const round=await importAgenda(championsBundle());await page.goto('/deportes?sport=champions&round='+round);
 await expect(page.getByRole('heading',{name:'Jornada 3',exact:true})).toBeVisible();
 await expect(page.getByRole('button',{name:/Champions: (encendido|apagado)/})).toHaveCount(0);
 expect((await api.get('/api/sports/champions?round='+round)).status()).toBe(200);
 await page.reload();await expect(page.getByRole('heading',{name:'Jornada 3',exact:true})).toBeVisible();
 expect((await pool.query("SELECT count(*)::int n FROM sports_events WHERE family_id=$1 AND round_id=$2",[familyId,round])).rows[0].n).toBe(2);
});

test('Champions: team standings are separate from family predictions and fit mobile', async ({ page }) => {
  await page.goto('/deportes?sport=champions');
  await page.getByRole('link', { name: /Tabla de posiciones/ }).click();
  await expect(page).toHaveURL(/\/deportes\/champions\/tabla$/);
  await expect(page.getByRole('heading', { name: 'Tabla de posiciones', exact: true })).toBeVisible();
  const table = page.getByRole('table', { name: /clasificación provisional de UEFA/ });
  await expect(table.locator('tbody tr')).toHaveCount(36);
  await expect(table.getByRole('columnheader', { name: 'Pts', exact: true })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Ver en UEFA ↗' })).toHaveAttribute('href', 'https://www.uefa.com/uefachampionsleague/standings/');
  for (const width of [375, 768, 1365]) {
    await page.setViewportSize({ width, height: 900 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    if (width === 375) await page.screenshot({ path: `test-results/champions-standings-mobile-${test.info().project.name.replaceAll(' ', '-')}.png`, fullPage: true });
  }
  await page.getByRole('button', { name: 'Actualizar tabla', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Actualizar tabla', exact: true })).toBeEnabled();
  await expect(page).toHaveTitle('Family Utils — aplicaciones para tu familia');
  await expect(table.locator('tbody tr')).toHaveCount(36);
  const { default: AxeBuilder } = await import('@axe-core/playwright');
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  await page.screenshot({ path: `test-results/champions-standings-${test.info().project.name.replaceAll(' ', '-')}.png`, fullPage: true });
  await page.getByRole('link', { name: '‹ Champions', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Champions', exact: true })).toHaveAttribute('aria-pressed', 'true');
});
