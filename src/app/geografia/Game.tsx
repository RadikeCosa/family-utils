"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import Image from "next/image";
import { useRouter } from "next/navigation";
import { countries } from "@/lib/geography/content";
import type { GeographyAttempt, GeographyMode, GeographyProgress } from "@/lib/geography/types";
import styles from "./game.module.css";

class RequestError extends Error { constructor(message:string,public code?:string){super(message);} }
async function request<T>(path:string,body?:unknown,signal?:AbortSignal):Promise<T> {
  const response=await fetch(path,{method:body?'POST':'GET',headers:body?{'Content-Type':'application/json'}:undefined,body:body?JSON.stringify(body):undefined,signal,cache:'no-store'});
  const result=await response.json();
  if (!response.ok) throw new RequestError(result.error??'No pudimos completar la acción.',result.code);
  return result as T;
}
function message(error:unknown) {return error instanceof RequestError?error.message:'No pudimos conectar. Volvé a intentar.';}
function useStart() {
  const router=useRouter(); const operations=useRef(new Map<string,string>());
  return async(mode:GeographyMode,reviewAttemptId?:string)=>{
    const fingerprint=JSON.stringify([mode,reviewAttemptId]);
    let operationId=operations.current.get(fingerprint);
    if (!operationId) {operationId=crypto.randomUUID();operations.current.set(fingerprint,operationId);}
    const {attempt}=await request<{attempt:GeographyAttempt}>('/api/geografia/intentos',{mode,operationId,...(reviewAttemptId?{reviewAttemptId}:{})});
    operations.current.delete(fingerprint);router.push(`/geografia/intentos/${attempt.id}`);
  };
}

export function GeographyGames() {
  const [progress,setProgress]=useState<GeographyProgress|null>(null),[error,setError]=useState(''),[busy,setBusy]=useState(false);
  const start=useStart();
  const load=useCallback(async(signal?:AbortSignal)=>{
    try {setError('');setProgress(await request<GeographyProgress>('/api/geografia',undefined,signal));}
    catch(error){if(!signal?.aborted)setError(message(error));}
  },[]);
  useEffect(()=>{
    const controller=new AbortController();
    void request<GeographyProgress>('/api/geografia',undefined,controller.signal).then(value=>{if(!controller.signal.aborted)setProgress(value);}).catch(error=>{if(!controller.signal.aborted)setError(message(error));});
    return()=>controller.abort();
  },[]);
  async function begin(mode:GeographyMode) {
    setBusy(true);setError('');try{await start(mode);}catch(error){setError(message(error));setBusy(false);}
  }
  return <section className={styles.games} aria-labelledby="games-title">
    <Link className={styles.secondary} href="/geografia">← Explorar Sudamérica</Link>
    <p><Link className={styles.familyLink} href="/geografia/familia">Ver el avance familiar →</Link></p>
    <p className={styles.kicker}>Sudamérica · Tu recorrido</p><h1 id="games-title">Seguí explorando</h1><p>Practicá a tu ritmo o probá el desafío de 24 preguntas.</p>
    {error?<p role="alert" className={styles.error}>{error} <button onClick={()=>void load()}>Volver a cargar</button></p>:null}
    {!progress&&!error?<p role="status">Buscando tu avance…</p>:null}
    {progress?<>
      {progress.approved?<p className={styles.feedback} role="status">¡Sudamérica completada! Tu logro queda guardado. Podés seguir practicando o volver al desafío.</p>:null}
      <div className={styles.modes}>
        <article><h2>Practicar</h2><p>Banderas y capitales. Comprobá cada respuesta y repasá las que quieras recordar.</p><p>{progress.practice?`${Object.keys(progress.practice.answers).length} de ${progress.practice.questions.length} respuestas guardadas.`:'Podés pausar y seguir desde otro dispositivo.'}</p><button className={styles.primary} disabled={busy} onClick={()=>void begin('practice')}>{progress.practice?'Continuar práctica':'Empezar práctica'}</button></article>
        <article><h2>Desafío de Sudamérica</h2><p>24 preguntas. Sin reloj. Acertá todas para completar Sudamérica. Podés volver a intentar.</p><p>{progress.exam?`${Object.keys(progress.exam.answers).length} de 24 respuestas guardadas.`:'Las respuestas se corrigen al terminar.'}</p><button className={styles.primary} disabled={busy} onClick={()=>void begin('exam')}>{progress.exam?'Continuar desafío':'Empezar desafío'}</button></article>
      </div>
      <div className={styles.history}>{progress.latestPractice?<Link href={`/geografia/intentos/${progress.latestPractice.id}`}>Ver mi última práctica</Link>:null}{progress.latestExam?<Link href={`/geografia/intentos/${progress.latestExam.id}`}>Ver mi última prueba</Link>:null}</div>
    </>:null}
  </section>;
}

export function GeographyPlay({id}:{id:string}) {
  const router=useRouter();
  const [attempt,setAttempt]=useState<GeographyAttempt|null>(null),[index,setIndex]=useState(0),[choices,setChoices]=useState<Record<string,string>>({});
  const [review,setReview]=useState(false),[help,setHelp]=useState(false),[returnToReview,setReturnToReview]=useState(false),[rejectedChoice,setRejectedChoice]=useState<{questionId:string;optionId:string}|null>(null);
  const [error,setError]=useState(''),[busy,setBusy]=useState(false),[conflict,setConflict]=useState(false);
  const title=useRef<HTMLHeadingElement>(null);const operation=useRef<{fingerprint:string;key:string}|null>(null);
  const helpTrigger=useRef<HTMLButtonElement>(null),helpClose=useRef<HTMLButtonElement>(null);
  const start=useStart();
  const load=useCallback(async(signal?:AbortSignal)=>{
    try {
      const result=await request<{attempt:GeographyAttempt}>(`/api/geografia/intentos/${id}`,undefined,signal);
      if(conflict&&attempt){const q=attempt.questions[index];const option=choices[q.id];if(option&&result.attempt.questions.find(item=>item.id===q.id)?.options.some(item=>item.id===option))setRejectedChoice({questionId:q.id,optionId:option});}
      setAttempt(result.attempt);setChoices(result.attempt.answers);setIndex(Math.max(0,result.attempt.questions.findIndex(q=>!result.attempt.answers[q.id])));setError('');setConflict(false);operation.current=null;
    }catch(error){if(!signal?.aborted)setError(message(error));}
  },[id,conflict,attempt,index,choices]);
  useEffect(()=>{
    const controller=new AbortController();
    void request<{attempt:GeographyAttempt}>(`/api/geografia/intentos/${id}`,undefined,controller.signal).then(({attempt})=>{
      if(controller.signal.aborted)return;
      setAttempt(attempt);setChoices(attempt.answers);setIndex(Math.max(0,attempt.questions.findIndex(q=>!attempt.answers[q.id])));
    }).catch(error=>{if(!controller.signal.aborted)setError(message(error));});
    return()=>controller.abort();
  },[id]);
  async function mutate(action:'respuestas'|'finalizar') {
    if(!attempt)return;
    const question=attempt.questions[index];
    const payload={version:attempt.version,...(action==='respuestas'?{questionId:question.id,optionId:choices[question.id]}:{})};
    const fingerprint=JSON.stringify([action,payload]);
    if(operation.current?.fingerprint!==fingerprint)operation.current={fingerprint,key:crypto.randomUUID()};
    setBusy(true);setError('');
    try {
      const result=await request<{attempt:GeographyAttempt}>(`/api/geografia/intentos/${id}/${action}`,{...payload,operationId:operation.current!.key});
      setAttempt(result.attempt);setChoices(result.attempt.answers);operation.current=null;setConflict(false);
      if(action==='respuestas'&&returnToReview){setReturnToReview(false);setReview(true);}
      if(action==='finalizar')requestAnimationFrame(()=>title.current?.focus());
    }catch(error){setError(message(error));setConflict(error instanceof RequestError && error.code==='VERSION_CONFLICT');}
    finally{setBusy(false);}
  }
  function move(next:number) {if(dirty&&!window.confirm('Tenés una elección sin guardar. ¿Descartarla y cambiar de pregunta?'))return;if(dirty)setChoices({...choices,[question.id]:saved??''});setIndex(next);setReview(false);setError('');requestAnimationFrame(()=>title.current?.focus());}
  function openHelp(){setHelp(true);requestAnimationFrame(()=>helpClose.current?.focus());}
  function closeHelp(){setHelp(false);requestAnimationFrame(()=>helpTrigger.current?.focus());}
  useEffect(()=>{if(!help)return;const key=(event:KeyboardEvent)=>{if(event.key==='Escape'){event.preventDefault();closeHelp();return;}if(event.key==='Tab'){const panel=document.querySelector<HTMLElement>('[data-geography-help]');const controls=panel?[...panel.querySelectorAll<HTMLElement>('button,a,[tabindex]:not([tabindex="-1"])')].filter(el=>!el.hasAttribute('disabled')):[];if(!controls.length)return;const first=controls[0],last=controls[controls.length-1];if(event.shiftKey&&document.activeElement===first){event.preventDefault();last.focus();}else if(!event.shiftKey&&document.activeElement===last){event.preventDefault();first.focus();}}};window.addEventListener('keydown',key);return()=>window.removeEventListener('keydown',key);},[help]);
  async function again(mode:GeographyMode,review?:boolean) {
    setBusy(true);setError('');try{await start(mode,review?attempt!.id:undefined);}catch(error){setError(message(error));setBusy(false);}
  }
  if(!attempt)return <section className={styles.games}><h1>Tu partida</h1>{error?<p role="alert">{error} <button onClick={()=>void load()}>Volver a cargar</button></p>:<p role="status">Cargando tu partida…</p>}<Link href="/geografia/jugar">Volver a Geografía</Link></section>;
  const question=attempt.questions[index],saved=attempt.answers[question.id],selected=choices[question.id];
  const dirty=selected!==saved;
  const complete=attempt.questions.every(q=>!!attempt.answers[q.id]);
  const errors=attempt.questions.filter(q=>q.feedback&&!q.feedback.correct);
  const closed=attempt.status==='completed';
  return <section className={styles.games} aria-labelledby="play-title">
    <Link className={styles.secondary} href="/geografia/jugar" onClick={event=>{if(busy){event.preventDefault();return;}if(dirty&&!window.confirm('La elección actual todavía no se guardó. ¿Descartarla y dejar la partida para después?'))event.preventDefault();}}>{closed?'← Volver a mis partidas':'Dejar para después'}</Link>
    <p className={styles.kicker}>Sudamérica · {attempt.mode==='exam'?'Desafío':'Práctica'}</p>
    <h1 id="play-title" ref={title} tabIndex={-1}>{closed?(attempt.passed?'¡Sudamérica completada!':'Tu resultado'):question.prompt}</h1>
    {error?<p className={styles.error} role="alert">{error}</p>:null}
    {conflict?<div role="alert" className={styles.error}><p>Esta partida cambió en otro dispositivo. La elección actual no se guardó.</p><button className={styles.secondary} disabled={busy} onClick={()=>void load()}>Ver estado actualizado</button></div>:null}
    {rejectedChoice&&!conflict&&<p className={styles.hint}>La elección de la pregunta {attempt.questions.findIndex(q=>q.id===rejectedChoice.questionId)+1} no se guardó. <button className={styles.secondary} onClick={()=>{setIndex(attempt.questions.findIndex(q=>q.id===rejectedChoice.questionId));setChoices({...choices,[rejectedChoice.questionId]:rejectedChoice.optionId});setRejectedChoice(null);requestAnimationFrame(()=>title.current?.focus());}}>Revisar esa pregunta</button></p>}
    {closed?<>
      <p className={styles.score}>{attempt.score} de {attempt.questions.length} correctas</p>
      <p>{attempt.mode==='practice'?'Cada repaso te ayuda a recordar.':attempt.passed?'¡Sudamérica completada! Conseguiste las 24 respuestas correctas.':'Conseguiste '+attempt.score+' de 24. '+(errors.length===1?'Repasá esta pregunta;':'Repasá estas '+errors.length+' preguntas;')+' en el próximo desafío necesitás acertar las 24. Podés volver a intentar.'}</p>
      <div className={styles.actions}>{errors.length?<button className={styles.primary} disabled={busy} onClick={()=>void again('practice',true)}>{errors.length===1?"Repasar esta pregunta":`Repasar estas ${errors.length}`}</button>:null}<button className={styles.secondary} disabled={busy} onClick={()=>void again(attempt.mode)}>{attempt.mode==='exam'?'Volver al desafío':'Nueva práctica'}</button></div>
      <details className={styles.review}><summary>Ver mis respuestas</summary><ol>{attempt.questions.map(q=><li key={q.id}><h2>{q.prompt}</h2><Image className={styles.illustration} src={q.image.src} alt={q.image.alt} width={640} height={480}/><p>Elegiste: {q.options.find(o=>o.id===attempt.answers[q.id])?.label}</p><p>{q.feedback?.correct?'Correcta.':'Para repasar.'} {q.feedback?.explanation}</p></li>)}</ol></details>
    </>:<>
      {attempt.mode==='practice'&&<button ref={helpTrigger} className={styles.secondary} onClick={openHelp}>Consultar fichas</button>}
      {attempt.mode==='exam'&&<div className={styles.actions}><button className={styles.secondary} onClick={()=>setReview(value=>!value)}>{review?'Volver a la pregunta':'Revisar respuestas'}</button></div>}
      {review&&attempt.mode==='exam'?<section aria-label="Revisión del desafío"><h2>Revisá tus respuestas</h2><ol>{attempt.questions.map((q,i)=><li key={q.id}><button className={styles.secondary} onClick={()=>{setIndex(i);setReturnToReview(true);setReview(false);requestAnimationFrame(()=>title.current?.focus());}}>Pregunta {i+1}: {attempt.answers[q.id]?'Respondida':'Pendiente'} — {q.prompt}</button></li>)}</ol><p>{attempt.questions.filter(q=>!attempt.answers[q.id]).length?`Faltan ${attempt.questions.filter(q=>!attempt.answers[q.id]).length} respuestas. Volvé a las pendientes para continuar.`:'Todas las preguntas tienen respuesta guardada.'}</p>{complete&&<button className={styles.primary} disabled={busy||dirty||conflict} onClick={()=>void mutate('finalizar')}>Terminar desafío</button>}</section>:<>
      <p>Pregunta {index+1} de {attempt.questions.length} · {Object.keys(attempt.answers).length} {Object.keys(attempt.answers).length===1?"respuesta guardada":"respuestas guardadas"}</p>
      <progress className={styles.progress} value={Object.keys(attempt.answers).length} max={attempt.questions.length} aria-label="Respuestas guardadas" />
      <div className={styles.question}>
        <Image className={styles.illustration} src={question.image.src} alt={question.image.alt} width={640} height={480} priority />
        <fieldset className={styles.options} disabled={busy||conflict||attempt.mode==='practice'&&!!saved}><legend>Elegí una respuesta</legend>{question.options.map(option=><label key={option.id} className={selected===option.id?styles.selected:undefined}><input type="radio" name="answer" value={option.id} checked={selected===option.id} onChange={()=>setChoices({...choices,[question.id]:option.id})}/><span>{option.label}</span></label>)}</fieldset>
      </div>
      {question.feedback?<p className={question.feedback.correct?styles.feedback:styles.feedbackWrong} role="status">{question.feedback.correct?'¡Correcto!':'Para recordar:'} {question.feedback.explanation}</p>:null}
      <div className={styles.actions}><button className={styles.primary} disabled={busy||conflict||!selected||!dirty} onClick={()=>void mutate('respuestas')}>{busy?'Guardando…':attempt.mode==='exam'&&returnToReview?'Guardar y volver a la revisión':attempt.mode==='practice'?'Comprobar':'Guardar respuesta'}</button>{dirty?<button className={styles.secondary} disabled={busy} onClick={()=>{setChoices({...choices,[question.id]:saved??''});if(returnToReview){setReturnToReview(false);setReview(true);}}}>Descartar elección</button>:saved?<span role="status">Respuesta guardada</span>:null}</div>
      {attempt.mode==='practice'&&<><p className={styles.hint}>Tramo {Math.floor(index/6)+1} de {Math.ceil(attempt.questions.length/6)} · Pregunta {index%6+1} de {Math.min(6,attempt.questions.length-Math.floor(index/6)*6)}</p>{attempt.questions.slice(Math.floor(index/6)*6,Math.min(attempt.questions.length,Math.floor(index/6)*6+6)).every(q=>!!attempt.answers[q.id])&&<div className={styles.feedback} role="status"><strong>Tramo completado</strong><p>Ya respondiste todas las preguntas de este tramo.</p><button className={styles.secondary} onClick={()=>router.push('/geografia/jugar')}>Dejar para después</button>{index<attempt.questions.length-1&&<button className={styles.primary} onClick={()=>move(Math.floor(index/6)*6+6)}>Seguir explorando</button>}</div>}</>}
      <nav className={styles.actions} aria-label="Preguntas"><button className={styles.secondary} disabled={busy||index===0} onClick={()=>move(index-1)}>Anterior</button><button className={styles.secondary} disabled={busy||index===attempt.questions.length-1} onClick={()=>move(index+1)}>Siguiente</button>{complete?<button className={styles.primary} disabled={busy||dirty||conflict} onClick={()=>void mutate('finalizar')}>{attempt.mode==='exam'?'Terminar desafío':'Ver resultado'}</button>:null}</nav>
      </>}
      <p className={styles.hint}>Tus respuestas confirmadas quedan guardadas. Podés pausar y continuar desde otro dispositivo.</p>
    </>}
    {help&&<div role="dialog" aria-modal="true" aria-labelledby="help-title" className={styles.help}><section data-geography-help><h2 id="help-title">Fichas de Sudamérica</h2><button ref={helpClose} className={styles.secondary} onClick={closeHelp}>Cerrar fichas</button><ul>{countries.map(country=><li key={country.id}><Link href={`/geografia/${country.id}`}><strong>{country.name}</strong> · {country.capital}</Link><p>{country.capitalLocation}</p></li>)}</ul></section></div>}
  </section>;
}
