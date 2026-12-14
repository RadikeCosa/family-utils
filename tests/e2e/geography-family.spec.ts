import {randomUUID} from 'node:crypto';
import {expect,test} from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import pg from 'pg';
test.setTimeout(120_000);
const databaseUrl=process.env.FAMILY_UTILS_TEST_DATABASE_URL;
if(!databaseUrl)throw new Error('Family geography tests require an explicit isolated database');
const target=new URL(databaseUrl);
if(!['localhost','127.0.0.1'].includes(target.hostname)||!target.pathname.endsWith('_test'))throw new Error('Local test database required');

test('family states, responsive board, refresh and archived test profile',async({page,context,baseURL})=>{
 const pool=new pg.Pool({connectionString:databaseUrl});let familyId:string|undefined,userId:string|undefined;
 try{
  familyId=(await pool.query("INSERT INTO families(name) VALUES('Familia ficticia del tablero') RETURNING id")).rows[0].id;
  const prepared=await context.request.post('/api/access/prepare',{headers:{Origin:baseURL!,'x-forwarded-for':`2001:db8:${randomUUID().slice(0,4)}::1`}});expect(prepared.status()).toBe(200);
  userId=(await(await context.request.get('/api/auth/get-session')).json()).user.id;
  const own=(await pool.query("INSERT INTO members(family_id,name) VALUES($1,'Alex') RETURNING id",[familyId])).rows[0].id;
  const peer=(await pool.query("INSERT INTO members(family_id,name) VALUES($1,'Bea') RETURNING id",[familyId])).rows[0].id;
  const trial=(await pool.query("INSERT INTO members(family_id,name) VALUES($1,'Perfil de prueba') RETURNING id",[familyId])).rows[0].id;
  await pool.query('INSERT INTO member_devices(member_id,auth_user_id) VALUES($1,$2)',[own,userId]);
  const started=await context.request.post('/api/geografia/intentos',{headers:{Origin:baseURL!},data:{mode:'practice',operationId:randomUUID()}});expect(started.status()).toBe(201);
  const sample=(await pool.query('SELECT questions FROM geography_attempts WHERE id=$1',[(await started.json()).attempt.id])).rows[0].questions as {id:string;correctOptionId:string}[];
  const answers=Object.fromEntries(sample.map(q=>[q.id,q.correctOptionId]));
  async function approve(memberId:string){await pool.query("INSERT INTO geography_attempts(family_id,owner_member_id,mode,status,content_version,questions,answers,score,completed_at) VALUES($1,$2,'exam','completed','south-america-v1',$3::jsonb,$4::jsonb,24,now())",[familyId,memberId,JSON.stringify(sample),JSON.stringify(answers)]);}
  await approve(peer);
  await page.goto('/geografia/familia');await expect(page.getByRole('heading',{name:'Un viaje compartido',exact:true})).toBeVisible();
  const members=page.getByRole('list',{name:'Avance por integrante'});
  await expect(members.getByRole('listitem')).toHaveCount(3);await expect(members.getByRole('listitem').filter({hasText:'Alex'})).toContainText('En camino');await expect(members.getByRole('listitem').filter({hasText:'Bea'})).toContainText('Sudamérica completada');await expect(members.getByRole('listitem').filter({hasText:'Perfil de prueba'})).toContainText('Por explorar');
  for(const width of [360,390,768,1024,1440]){await page.setViewportSize({width,height:900});expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);expect((await new AxeBuilder({page}).analyze()).violations).toEqual([]);await page.screenshot({path:test.info().outputPath(`family-${width}.png`),fullPage:true});}
  await page.route('**/api/geografia/familia',route=>route.abort('failed'),{times:1});await page.getByRole('button',{name:'Actualizar tablero',exact:true}).click();await expect(page.getByRole('main').getByRole('alert')).toContainText('desactualizado');await expect(members.getByRole('listitem')).toHaveCount(3);
  await pool.query('UPDATE members SET archived_at=now() WHERE id=$1',[trial]);await approve(own);
  await page.getByRole('button',{name:'Actualizar tablero',exact:true}).click();await expect(members.getByRole('listitem')).toHaveCount(2);await expect(page.getByText('¡La familia completó Sudamérica!',{exact:true})).toBeVisible();await expect(page.getByRole('main').getByRole('alert')).toHaveCount(0);
  await pool.query("UPDATE members SET name='Bea de prueba' WHERE id=$1",[peer]);await page.evaluate(()=>window.dispatchEvent(new Event('focus')));await expect(members.getByText('Bea de prueba',{exact:true})).toBeVisible();
  await pool.query('UPDATE members SET archived_at=now() WHERE id=$1',[own]);await page.getByRole('button',{name:'Actualizar tablero',exact:true}).click();await expect(page.getByRole('main').getByRole('alert')).toContainText('Ingresá');await expect(members).toHaveCount(0);
 }finally{if(familyId)await pool.query('DELETE FROM families WHERE id=$1',[familyId]);if(userId)await pool.query('DELETE FROM "user" WHERE id=$1',[userId]);await pool.end();}
});
