"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { unifiedTimerCall } from "@/lib/training/unified-timer-client";
import { newUnifiedTimer, type TimerVisibility } from "@/lib/training/unified-timer";
import { clearRoutineRecovery, readRoutineCheckpoint } from "@/lib/training/routine-recovery";
import { routineTotalSeconds } from "@/lib/training/routine-editor";
import type { RoutineTimerConfig } from "@/lib/training/routine-timer";
import type { LibraryRoutine, RoutineLibraryState } from "@/lib/training/routine-library";
import type { RoutineEditorOrigin } from "@/lib/training/routine-editor-client";
import type { EntryResponse } from "@/lib/training/diary-client";
import { focusClock } from "@/lib/training/focus-presentation";
import UnifiedTimerEditor from "./UnifiedTimerEditor";
import ExerciseCatalog from "./ExerciseCatalog";
import RoutineTimer from "./RoutineTimer";
import styles from "./unified-timers.module.css";
type Props = { scope: string; active: boolean; timeZone: string; onSaved: (entry: EntryResponse["item"]) => void; onUncertainChange: (value:boolean) => void };
export default function UnifiedTimers({ scope,active,timeZone,onSaved,onUncertainChange }: Props) {
  const [invalidated,setInvalidated]=useState(false);
  const [library,setLibrary]=useState<RoutineLibraryState|null>(null),[error,setError]=useState(""),[busy,setBusy]=useState(false);
  const [tab,setTab]=useState<"timers"|"blocks"|"exercises">("timers"),[filter,setFilter]=useState<"all"|TimerVisibility>("all"),[query,setQuery]=useState(""),[deleted,setDeleted]=useState(false);
  const [editor,setEditor]=useState<{origin:RoutineEditorOrigin;kind:"timer"|"block";visibility:TimerVisibility}|null>(null);
  const [player,setPlayer]=useState<{config?:RoutineTimerConfig;sourceId?:string|null;audio?:AudioContext}|null>(null),[recoverable,setRecoverable]=useState(false),[catalogDirty,setCatalogDirty]=useState(false),[unconfirmed,setUnconfirmed]=useState(false);
  const returnTarget=useRef<string|null>(null),returnScroll=useRef(0);
  const heading=useRef<HTMLHeadingElement>(null),generation=useRef(0),pending=useRef<Record<string,unknown>|null>(null);
  const refresh=useCallback(async()=>{const current=++generation.current;try{const data=await unifiedTimerCall(scope);if(current!==generation.current)return;setLibrary(data);setError("");try{setRecoverable(!!readRoutineCheckpoint(localStorage,scope));}catch{setError("La recuperación local no está disponible.");}}catch(failure){if(current===generation.current)setError((failure as Error).message);}},[scope]);
  useEffect(()=>{const tracker=generation;if(!active)return;let live=true;queueMicrotask(()=>{if(live)void refresh();});return()=>{live=false;tracker.current++;};},[active,refresh]);
  useEffect(()=>{const current=generation;return()=>{current.current++;};},[]);
  useEffect(() => {
    const invalidate = () => { generation.current++; setInvalidated(true); setLibrary(null); setEditor(null); setPlayer(null); pending.current=null; setUnconfirmed(false); onUncertainChange(false); };
    const identity = (event: Event) => { if ((event as CustomEvent).detail?.scope !== scope) invalidate(); };
    let channel: BroadcastChannel | undefined;
    try { channel=new BroadcastChannel("family-training-identity:v1"); channel.onmessage=event => { if (event.data?.scope !== scope) invalidate(); }; } catch { /* Server scope checks still protect every request. */ }
    window.addEventListener("family-training-identity",identity);
    return () => { channel?.close(); window.removeEventListener("family-training-identity",identity); };
  },[scope,onUncertainChange]);
  useEffect(() => { if (invalidated) clearRoutineRecovery(); },[invalidated]);
  useEffect(()=>{if(editor||player)return;const target=returnTarget.current;requestAnimationFrame(()=>{(target?document.getElementById(target):heading.current)?.focus({preventScroll:true});if(target)window.scrollTo({top:returnScroll.current});});},[editor,player]);
  async function mutate(body?:Record<string,unknown>):Promise<boolean>{if(busy)return false;setBusy(true);setError("");try{if(body){pending.current??=body;setUnconfirmed(true);onUncertainChange(true);}const result=await unifiedTimerCall(scope,pending.current??undefined);setLibrary(result);pending.current=null;setUnconfirmed(false);onUncertainChange(false);return true;}catch(failure){setError((failure as Error).message);if((failure as {status?:number}).status){pending.current=null;setUnconfirmed(false);onUncertainChange(false);}return false;}finally{setBusy(false);}}
  function start(config:RoutineTimerConfig,sourceId:string|null){if(!editor){returnTarget.current=sourceId?`timer-card-${sourceId}`:null;returnScroll.current=window.scrollY;}let audio:AudioContext|undefined;try{audio=new AudioContext();void audio.resume().catch(()=>{});}catch{/* Player reports unavailable audio. */}setPlayer({config,sourceId,audio});setEditor(null);}
  function open(config:RoutineTimerConfig,item?:LibraryRoutine,kind:"timer"|"block"="timer",resumed=false){if(!library)return;returnTarget.current=item?`timer-card-${item.id}`:null;returnScroll.current=window.scrollY;if(kind==="timer"&&library.draft&&!resumed&&!window.confirm("Hay un borrador guardado. ¿Reemplazarlo por este temporizador?"))return;setEditor({kind,visibility:item?.visibility??"personal",origin:{config:structuredClone(config),sourceId:item?.id??null,sourceVersion:item?.version??null,draftVersion:kind==="timer"?library.draft?.version??0:0,resumed}});}
  function resumeDraft(){if(!library?.draft)return;const d=library.draft;setEditor({kind:"timer",visibility:library.routines.find(r=>r.id===d.sourceId)?.visibility??"personal",origin:{config:d.config,sourceId:d.sourceId,sourceVersion:d.sourceVersion??null,draftVersion:d.version,resumed:true}});}
  async function rename(item:LibraryRoutine){const name=window.prompt("Nuevo nombre",item.config.name);if(!name?.trim())return;await mutate({action:tab==="blocks"?"saveBlock":"saveRoutine",config:{...item.config,name:name.trim()},version:item.version,visibility:item.visibility??"family"});}
  async function duplicate(item:LibraryRoutine){const config={...structuredClone(item.config),id:crypto.randomUUID(),name:`Copia · ${item.config.name}`.slice(0,120)};await mutate({action:tab==="blocks"?"saveBlock":"saveRoutine",config,version:0,visibility:item.visibility??"family"});}
  if(invalidated)return <section className={styles.library}><p role="alert">El perfil cambió. Volvé a abrir Entrenamiento para continuar.</p><a href="/entrenamiento">Volver a abrir Entrenamiento</a></section>;
  if(player)return <RoutineTimer scope={scope} active={active} timeZone={timeZone} unified={player} onSaved={onSaved} onUncertainChange={onUncertainChange} onExit={()=>{setPlayer(null);void refresh();}} />;
  if(editor&&library)return <UnifiedTimerEditor key={`${editor.origin.config.id}-${editor.kind}`} scope={scope} {...editor} library={library} onLibraryChange={setLibrary} onClose={()=>{setEditor(null);void refresh();}} onSaved={data=>{setLibrary(data);setEditor(null);}} onStart={start} onUncertainChange={onUncertainChange} />;
  const items=tab==="blocks"?library?.blocks??[]:library?.routines??[];
  const visible=items.filter(item=>Boolean(item.deletedAt)===deleted&&(filter==="all"||item.visibility===filter)&&item.config.name.toLocaleLowerCase("es").includes(query.toLocaleLowerCase("es")));
  return <section className={styles.library} aria-label="Biblioteca de temporizadores">
    <header className={styles.header}><h2 ref={heading} tabIndex={-1}>Temporizadores</h2>{library&&tab!=="exercises"&&<button className={styles.primary} disabled={busy||!library.writable||unconfirmed} onClick={()=>open(newUnifiedTimer(),undefined,tab==="blocks"?"block":"timer")}>{tab==="blocks"?"Nuevo bloque":"Nuevo temporizador"}</button>}</header>
    {error&&<p role="alert" className={styles.notice}>{error}<button disabled={busy} onClick={()=>pending.current?void mutate():void refresh()}>Reintentar</button></p>}
    {!library?<p role="status">Cargando biblioteca…</p>:<>
      <nav className={styles.tabs} aria-label="Biblioteca">{([["timers","Guardados"],["blocks","Bloques"],["exercises","Ejercicios"]] as const).map(([value,label])=><button key={value} aria-current={tab===value?"page":undefined} disabled={busy||unconfirmed} onClick={()=>{if(catalogDirty&&!window.confirm("¿Descartar los cambios de la ficha?"))return;setCatalogDirty(false);setTab(value);setQuery("");setDeleted(false);}}>{label}</button>)}</nav>
      {tab==="exercises"?<ExerciseCatalog state={library} busy={busy} mutate={mutate} onDirty={setCatalogDirty}/>:<>
        {tab==="timers"&&recoverable&&<section className={styles.notice}><strong>Hay una sesión para recuperar</strong><button disabled={busy||unconfirmed} onClick={()=>setPlayer({})}>Recuperar sesión</button></section>}
        {tab==="timers"&&library.draft&&<section className={styles.notice}><strong>{library.draft.config.name}</strong><button disabled={busy||unconfirmed} onClick={resumeDraft}>Continuar borrador</button><button disabled={busy||unconfirmed||!library.writable} onClick={()=>{if(window.confirm("¿Descartar el borrador? Los guardados se conservan."))void mutate({action:"clearDraft",version:library.draft!.version});}}>Descartar borrador</button></section>}
        <div className={styles.filters}><label>Buscar<span className={styles.srOnly}> {tab==="timers"?"temporizadores":"bloques"}</span><input type="search" value={query} maxLength={120} onChange={e=>setQuery(e.target.value)}/></label><label>Mostrar<select value={filter} onChange={e=>setFilter(e.target.value as typeof filter)}><option value="all">Todos</option><option value="personal">Personales</option><option value="family">Familiares</option></select></label></div>
        <ul className={styles.cards}>{visible.map(item=><li key={item.id} id={`timer-card-${item.id}`} tabIndex={-1} className={styles.card}><div className={styles.cardHeading}><h3>{item.config.name}</h3><span className={styles.badge}>{item.visibility==="personal"?"Personal":"Familiar"}</span></div><p className={styles.cardMetrics}><strong>{focusClock(routineTotalSeconds(item.config)*1000)}</strong><span>{item.config.circuits.length} {item.config.circuits.length===1?"bloque":"bloques"}</span></p>
          {!deleted&&<div className={styles.actions}>{tab==="timers"&&<button className={styles.primary} disabled={busy||recoverable||unconfirmed} onClick={()=>start(item.config,item.id)} aria-label={`Iniciar ${item.config.name}`}>Iniciar</button>}<button disabled={busy||!library.writable||unconfirmed} onClick={()=>open(item.config,item,tab==="blocks"?"block":"timer")} aria-label={`Editar ${item.config.name}`}>Editar</button></div>}
          <details><summary>Más opciones<span className={styles.srOnly}> de {item.config.name}</span></summary><div className={styles.actions}>{!deleted&&<><button disabled={busy||!library.writable||unconfirmed} onClick={()=>void rename(item)}>Renombrar</button><button disabled={busy||!library.writable||unconfirmed} onClick={()=>void duplicate(item)}>Duplicar</button></>}<button disabled={busy||!library.writable||unconfirmed} onClick={()=>{if(!deleted&&!window.confirm(`¿Eliminar «${item.config.name}»? Podés restaurarlo.`))return;void mutate({action:tab==="blocks"?(deleted?"restoreBlock":"deleteBlock"):(deleted?"restore":"delete"),...(tab==="timers"?{kind:"routine"}:{}),id:item.id,version:item.version});}}>{deleted?"Restaurar":"Eliminar"}</button></div></details>
        </li>)}</ul>
        {!visible.length&&<p className={styles.empty}>{query?"No hay coincidencias.":deleted?"No hay elementos eliminados.":tab==="blocks"?"Guardá bloques para combinarlos en tus temporizadores.":"Creá tu primer temporizador."}</p>}
        <details><summary>Más opciones de biblioteca</summary><div className={styles.actions}><label><input type="checkbox" checked={deleted} onChange={e=>setDeleted(e.target.checked)}/>Ver eliminados</label><button disabled={busy||unconfirmed} onClick={()=>void refresh()}>Actualizar</button>{tab==="timers"&&<button disabled={busy||!library.writable||unconfirmed} onClick={()=>void mutate({action:"initialize"})}>Agregar plantilla de fuerza y ejercicios</button>}</div></details>
        {tab==="timers"&&<>
          {!!library.legacyDrafts?.length&&<details><summary>Borradores anteriores</summary>{library.legacyDrafts.map((d,i)=><div key={i} className={styles.notice}><span>{d.label}</span><button disabled={busy||!library.writable||unconfirmed} onClick={()=>open(d.config)}>Recuperar copia</button></div>)}</details>}
          {!!library.recent.length&&<details><summary>Mis recientes</summary>{library.recent.map(item=><div key={item.id} className={styles.notice}><span>{item.config.name}</span><button disabled={busy||unconfirmed||!library.writable} onClick={()=>open({...item.config,id:crypto.randomUUID()})}>Usar copia</button></div>)}</details>}
        </>}
      </>}
    </>}
  </section>;
}
