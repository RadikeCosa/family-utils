import { test,expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { diaryDatabase,diaryServer,diaryProfile } from "../training-diary-fixture.mjs";
let db:Awaited<ReturnType<typeof diaryDatabase>>,server:Awaited<ReturnType<typeof diaryServer>>;
test.beforeAll(async()=>{db=await diaryDatabase();await db.pool.query("SELECT training_diary_transition()");server=await diaryServer(db.url,true,true,true,true,true,true,true);});
test.afterAll(async()=>{await server?.close();await db?.close();});
test.beforeEach(async({context,page})=>{const person=await diaryProfile(server,"Alex",db.pool);await context.addCookies(person.cookie.split("; ").map((cookie:string)=>{const[name,...rest]=cookie.split("=");return{name,value:rest.join("="),url:server.origin};}));page.on("dialog",d=>d.accept(d.type()==="prompt"?"Bloque guardado":undefined));});
test("create a simple personal timer, reuse a block and edit several blocks",async({page},info)=>{
 await page.goto(`${server.origin}/entrenamiento?seccion=temporizador`);
 await page.getByRole("button",{name:"Nuevo temporizador",exact:true}).click();
 await page.getByLabel("Nombre",{exact:true}).fill("Circuito ficticio");
 await expect(page.getByLabel("Guardar para")).toHaveValue("personal");
 const group=page.locator("section[class*=group]").first();
 await group.getByText("Ajustes del bloque",{exact:true}).click();await group.getByLabel("Vueltas",{exact:true}).fill("2");
 await group.getByRole("button",{name:"Guardar este bloque",exact:true}).click();
 await expect(page.getByRole("status").filter({hasText:"Bloque guardado"})).toBeVisible();
 await page.getByRole("button",{name:"Agregar bloque",exact:true}).click();
 await expect(page.locator("section[class*=group]")).toHaveCount(2);
 await page.getByRole("button",{name:"Guardar",exact:true}).click();
 const card=page.getByRole("listitem").filter({has:page.getByRole("heading",{name:"Circuito ficticio",exact:true})});await expect(card).toContainText("Personal");await expect(card).toContainText("2 bloques");
 await card.getByRole("button",{name:"Editar Circuito ficticio",exact:true}).click();
 await expect(page.locator("section[class*=group]")).toHaveCount(2);
 await page.getByRole("button",{name:"Guardar cambios",exact:true}).click();
 await page.getByRole("button",{name:"Bloques",exact:true}).click();await expect(page.getByRole("heading",{name:"Bloque guardado",exact:true})).toBeVisible();
 await page.getByRole("button",{name:"Guardados",exact:true}).click();await page.getByRole("button",{name:"Nuevo temporizador",exact:true}).click();
 await page.getByLabel("Nombre",{exact:true}).fill("Combinado ficticio");await page.getByText("Agregar bloque guardado",{exact:true}).click();await page.getByRole("button",{name:"Bloque guardado · Personal",exact:true}).click();await expect(page.locator("section[class*=group]")).toHaveCount(2);
 const a11y=await new AxeBuilder({page}).include("main").analyze();expect(a11y.violations).toEqual([]);
 for(const width of [360,390,1440]){await page.setViewportSize({width,height:844});expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);await page.evaluate(()=>{(document.activeElement as HTMLElement)?.blur();window.scrollTo(0,0);});await page.screenshot({path:info.outputPath(`unified-editor-${width}.png`),fullPage:true});}
 await page.setViewportSize({width:390,height:844});await page.evaluate(()=>{document.documentElement.style.fontSize="200%";});expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);await page.getByLabel("Nombre",{exact:true}).focus();await page.keyboard.press("Tab");await expect(page.locator(":focus")).toBeVisible();await page.screenshot({path:info.outputPath("unified-editor-text-200.png"),fullPage:true});
});
test("one click starts a saved timer; pause, reload recovery and diary registration work",async({page})=>{
 await page.goto(`${server.origin}/entrenamiento?seccion=temporizador`);await page.getByRole("button",{name:"Nuevo temporizador",exact:true}).click();await page.getByLabel("Nombre",{exact:true}).fill("Temporizador de prueba");await page.getByRole("button",{name:"Guardar",exact:true}).click();
 await page.getByRole("button",{name:"Iniciar Temporizador de prueba",exact:true}).click();await expect(page.getByRole("button",{name:"Pausar",exact:true})).toBeVisible();await page.getByRole("button",{name:"Pausar",exact:true}).click();
 await page.reload();await page.getByRole("button",{name:"Recuperar sesión",exact:true}).click();await page.getByRole("button",{name:"Recuperar en pausa",exact:true}).click();await expect(page.getByRole("button",{name:"Reanudar",exact:true})).toBeVisible();
 await page.getByRole("button",{name:"Reanudar",exact:true}).click();await page.waitForTimeout(1200);await page.getByRole("button",{name:"Más opciones",exact:true}).click();await page.getByRole("button",{name:"Terminar y revisar",exact:true}).click();await page.getByRole("button",{name:"Registrar en mi diario",exact:true}).click();await expect(page.getByRole("status").filter({hasText:"Registrada en tu diario"})).toBeVisible();
});

test("profile changes hide the previous library and editor",async({page})=>{
 await page.goto(`${server.origin}/entrenamiento?seccion=temporizador`);
 await page.getByRole("button",{name:"Nuevo temporizador",exact:true}).click();await page.getByLabel("Nombre",{exact:true}).fill("Borrador privado ficticio");
 await page.evaluate(()=>{const channel=new BroadcastChannel("family-training-identity:v1");channel.postMessage({scope:"different-profile"});setTimeout(()=>channel.close(),100);});
 await expect(page.locator("main").getByRole("alert")).toContainText("El perfil cambió");await expect(page.getByLabel("Nombre",{exact:true})).toHaveCount(0);await expect(page.getByRole("link",{name:"Volver a abrir Entrenamiento",exact:true})).toBeVisible();
});
