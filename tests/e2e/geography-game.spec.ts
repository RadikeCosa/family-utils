import { randomUUID } from 'node:crypto';
import { expect,test } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import pg from 'pg';
import type { GeographyAttempt } from '../../src/lib/geography/types';

test.setTimeout(120_000);
const databaseUrl=process.env.FAMILY_UTILS_TEST_DATABASE_URL;
if(!databaseUrl)throw new Error('Geography browser tests require an isolated local database');
const target=new URL(databaseUrl);
if(!['localhost','127.0.0.1'].includes(target.hostname)||!target.pathname.endsWith('_test'))throw new Error('Local test database required');

test('saved exam, second device, practice feedback, final correction and error review',async({page,context,browser,baseURL})=>{
 const pool=new pg.Pool({connectionString:databaseUrl});let familyId:string|undefined;const users:string[]=[];const second=await browser.newContext({baseURL});
 try{
  familyId=(await pool.query("INSERT INTO families(name) VALUES('Familia ficticia del juego') RETURNING id")).rows[0].id;
  const memberId=(await pool.query("INSERT INTO members(family_id,name) VALUES($1,'Alex') RETURNING id",[familyId])).rows[0].id;
  for(const ctx of [context,second]){
   const response=await ctx.request.post('/api/access/prepare',{headers:{Origin:baseURL!,'x-forwarded-for':`2001:db8:${randomUUID().slice(0,4)}::1`}});expect(response.status()).toBe(200);
   const session=await(await ctx.request.get('/api/auth/get-session')).json();users.push(session.user.id);
   await pool.query('INSERT INTO member_devices(member_id,auth_user_id) VALUES($1,$2)',[memberId,session.user.id]);
  }
  await page.goto('/geografia/jugar');await page.getByRole('button',{name:'Empezar desafío',exact:true}).click();await expect(page).toHaveURL(/\/geografia\/intentos\//);
  const examId=new URL(page.url()).pathname.split('/').at(-1)!;
  let exam=(await(await context.request.get(`/api/geografia/intentos/${examId}`)).json()).attempt as GeographyAttempt;
  expect(exam.questions.every(q=>!q.feedback&&!('correctOptionId'in q))).toBe(true);
  await expect(page.getByRole('radio')).toHaveCount(4);
  await page.route('**/api/geografia/intentos/*/respuestas',route=>route.abort('failed'),{times:1});
  await page.getByRole('radio').first().check();await page.getByRole('button',{name:'Guardar respuesta',exact:true}).click();await expect(page.getByRole('main').getByRole('alert')).toBeVisible();
  await expect(page.getByRole('radio').first()).toBeChecked();await page.getByRole('button',{name:'Guardar respuesta',exact:true}).click();await expect(page.getByText('Respuesta guardada',{exact:true})).toBeVisible();
  await page.getByRole('link',{name:'Dejar para después',exact:true}).click();await expect(page.getByText('1 de 24 respuestas guardadas.',{exact:true})).toBeVisible();
  const secondPage=await second.newPage();await secondPage.goto(`/geografia/intentos/${examId}`);await expect(secondPage.getByText('Pregunta 2 de 24',{exact:false})).toBeVisible();
  await page.getByRole('button',{name:'Continuar desafío',exact:true}).click();await expect(page.getByRole('radio')).toHaveCount(4);
  await secondPage.getByRole('radio').first().check();await secondPage.getByRole('button',{name:'Guardar respuesta',exact:true}).click();await expect(secondPage.getByText('Respuesta guardada',{exact:true})).toBeVisible();
  await page.getByRole('radio').last().check();await page.getByRole('button',{name:'Guardar respuesta',exact:true}).click();await expect(page.getByRole('button',{name:'Ver estado actualizado',exact:true})).toBeVisible();await page.getByRole('button',{name:'Ver estado actualizado',exact:true}).click();await expect(page.getByText('Pregunta 3 de 24',{exact:false})).toBeVisible();
  const stored=(await pool.query('SELECT questions FROM geography_attempts WHERE id=$1',[examId])).rows[0].questions as {id:string;correctOptionId:string}[];
  exam=(await(await context.request.get(`/api/geografia/intentos/${examId}`)).json()).attempt;
  for(const q of stored){const response=await context.request.post(`/api/geografia/intentos/${examId}/respuestas`,{headers:{Origin:baseURL!},data:{operationId:randomUUID(),version:exam.version,questionId:q.id,optionId:q.correctOptionId}});expect(response.status()).toBe(200);exam=(await response.json()).attempt;expect(exam.questions.every(q=>!q.feedback)).toBe(true);}
  await page.reload();await page.getByRole('button',{name:'Revisar respuestas',exact:true}).click();await page.getByRole('button',{name:/^Pregunta 1: Respondida/}).click();
  const firstExamQuestion=exam.questions[0],firstCorrectId=stored[0].correctOptionId,firstWrongOption=firstExamQuestion.options.find(option=>option.id!==firstCorrectId)!;
  await page.getByRole('radio',{name:firstWrongOption.label,exact:true}).check();await page.getByRole('button',{name:'Guardar y volver a la revisión',exact:true}).click();await expect(page.getByRole('heading',{name:'Revisá tus respuestas',exact:true})).toBeVisible();
  await page.getByRole('button',{name:/^Pregunta 1: Respondida/}).click();const firstCorrectOption=firstExamQuestion.options.find(option=>option.id===firstCorrectId)!;
  await page.getByRole('radio',{name:firstCorrectOption.label,exact:true}).check();await page.getByRole('button',{name:'Guardar y volver a la revisión',exact:true}).click();await page.getByRole('button',{name:'Terminar desafío',exact:true}).click();await expect(page.getByRole('heading',{name:'¡Sudamérica completada!',exact:true})).toBeVisible();expect((await new AxeBuilder({page}).analyze()).violations).toEqual([]);await page.screenshot({path:test.info().outputPath('exam-result.png'),fullPage:true});
  await page.getByRole('link',{name:'← Volver a mis partidas',exact:true}).click();await page.getByRole('button',{name:'Empezar práctica',exact:true}).click();await expect(page).toHaveURL(/\/geografia\/intentos\//);
  const practiceId=new URL(page.url()).pathname.split('/').at(-1)!;let practice=(await(await context.request.get(`/api/geografia/intentos/${practiceId}`)).json()).attempt as GeographyAttempt;
  await page.getByRole('button',{name:'Consultar fichas',exact:true}).click();await expect(page.getByRole('dialog',{name:'Fichas de Sudamérica'})).toBeVisible();await expect(page.getByRole('button',{name:'Cerrar fichas',exact:true})).toBeFocused();await page.keyboard.press('Escape');await expect(page.getByRole('dialog')).toHaveCount(0);await expect(page.getByRole('button',{name:'Consultar fichas',exact:true})).toBeFocused();
  const questions=(await pool.query('SELECT questions FROM geography_attempts WHERE id=$1',[practiceId])).rows[0].questions as {id:string;correctOptionId:string;options:{id:string}[]}[];
  const first=questions[0],wrong=first.options.find(o=>o.id!==first.correctOptionId)!;
  const firstOption=practice.questions[0].options.find(o=>o.id===wrong.id)!;await page.getByRole('radio',{name:firstOption.label,exact:true}).check();await page.getByRole('button',{name:'Comprobar',exact:true}).click();await expect(page.getByText('Para recordar:',{exact:false})).toBeVisible();
  await expect(page.getByRole('button',{name:'Ver resultado',exact:true})).toHaveCount(0);await page.getByRole('button',{name:'Siguiente',exact:true}).click();await expect(page.getByRole('heading',{name:practice.questions[1].prompt,exact:true})).toBeVisible();await page.getByRole('button',{name:'Siguiente',exact:true}).click();await expect(page.getByRole('heading',{name:practice.questions[2].prompt,exact:true})).toBeVisible();await page.getByRole('button',{name:'Anterior',exact:true}).click();await expect(page.getByRole('heading',{name:practice.questions[1].prompt,exact:true})).toBeVisible();
  expect((await new AxeBuilder({page}).analyze()).violations).toEqual([]);await page.screenshot({path:test.info().outputPath('practice-feedback.png'),fullPage:true});
  practice=(await(await context.request.get(`/api/geografia/intentos/${practiceId}`)).json()).attempt;
  for(const q of questions.slice(1)){const r=await context.request.post(`/api/geografia/intentos/${practiceId}/respuestas`,{headers:{Origin:baseURL!},data:{operationId:randomUUID(),version:practice.version,questionId:q.id,optionId:q.correctOptionId}});expect(r.status()).toBe(200);practice=(await r.json()).attempt;}
  await page.reload();await expect(page.getByText('Tramo completado',{exact:true})).toBeVisible();await page.getByRole('button',{name:'Ver resultado',exact:true}).click();await page.getByRole('button',{name:'Repasar esta pregunta',exact:true}).click();await expect(page.getByRole('heading',{name:practice.questions[0].prompt,exact:true})).toBeVisible();
 }finally{await second.close();if(familyId)await pool.query('DELETE FROM families WHERE id=$1',[familyId]);for(const id of users)await pool.query('DELETE FROM "user" WHERE id=$1',[id]);await pool.end();}
});
