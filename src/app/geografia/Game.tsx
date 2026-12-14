"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import Image from "next/image";
import { useRouter } from "next/navigation";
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
    <p className={styles.kicker}>Sudamérica · A tu ritmo</p><h1 id="games-title">De conocer a recordar</h1><p>Practicá cuanto quieras. Cuando estés listo, buscá las 24 respuestas correctas en la prueba final.</p>
    {error?<p role="alert" className={styles.error}>{error} <button onClick={()=>void load()}>Volver a cargar</button></p>:null}
    {!progress&&!error?<p role="status">Buscando tu avance…</p>:null}
    {progress?<>
      {progress.approved?<p className={styles.feedback} role="status">¡Ya aprobaste Sudamérica! Podés seguir practicando y volver a rendir sin perder tu logro.</p>:null}
      <div className={styles.modes}>
        <article><h2>Práctica</h2><p>Banderas y capitales con corrección en cada respuesta. Al terminar, podés repasar los errores.</p><p>{progress.practice?`${Object.keys(progress.practice.answers).length} de ${progress.practice.questions.length} respuestas guardadas.`:'Podés pausar y seguir desde otro dispositivo.'}</p><button className={styles.primary} disabled={busy} onClick={()=>void begin('practice')}>{progress.practice?'Retomar práctica':'Empezar práctica'}</button></article>
        <article><h2>Prueba final</h2><p>24 preguntas, sin reloj. La corrección aparece al terminar y se aprueba con 24 de 24.</p><p>{progress.exam?`${Object.keys(progress.exam.answers).length} de 24 respuestas guardadas.`:'Reintentá las veces que quieras.'}</p><button className={styles.primary} disabled={busy} onClick={()=>void begin('exam')}>{progress.exam?'Retomar prueba':'Empezar prueba final'}</button></article>
      </div>
      <div className={styles.history}>{progress.latestPractice?<Link href={`/geografia/intentos/${progress.latestPractice.id}`}>Ver mi última práctica</Link>:null}{progress.latestExam?<Link href={`/geografia/intentos/${progress.latestExam.id}`}>Ver mi última prueba</Link>:null}</div>
    </>:null}
  </section>;
}

export function GeographyPlay({id}:{id:string}) {
  const [attempt,setAttempt]=useState<GeographyAttempt|null>(null),[index,setIndex]=useState(0),[choices,setChoices]=useState<Record<string,string>>({});
  const [error,setError]=useState(''),[busy,setBusy]=useState(false),[conflict,setConflict]=useState(false);
  const title=useRef<HTMLHeadingElement>(null);const operation=useRef<{fingerprint:string;key:string}|null>(null);
  const start=useStart();
  const load=useCallback(async(signal?:AbortSignal)=>{
    try {
      const result=await request<{attempt:GeographyAttempt}>(`/api/geografia/intentos/${id}`,undefined,signal);
      setAttempt(result.attempt);setChoices(result.attempt.answers);setIndex(Math.max(0,result.attempt.questions.findIndex(q=>!result.attempt.answers[q.id])));setError('');setConflict(false);operation.current=null;
    }catch(error){if(!signal?.aborted)setError(message(error));}
  },[id]);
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
      if(action==='finalizar')requestAnimationFrame(()=>title.current?.focus());
    }catch(error){setError(message(error));setConflict(error instanceof RequestError && error.code==='VERSION_CONFLICT');}
    finally{setBusy(false);}
  }
  function move(next:number) {setIndex(next);setError('');requestAnimationFrame(()=>title.current?.focus());}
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
    <Link className={styles.secondary} href="/geografia/jugar" onClick={event=>{if(busy||dirty&&!closed){event.preventDefault();setError('Confirmá o deshacé tu elección antes de pausar.');}}}>{closed?'← Volver a mis partidas':'Pausar y volver'}</Link>
    <p className={styles.kicker}>Sudamérica · {attempt.mode==='exam'?'Prueba final':'Práctica'}</p>
    <h1 id="play-title" ref={title} tabIndex={-1}>{closed?(attempt.passed?'¡Sudamérica aprobada!':'Tu resultado'):question.prompt}</h1>
    {error?<p className={styles.error} role="alert">{error}</p>:null}
    {conflict?<button className={styles.secondary} disabled={busy} onClick={()=>void load()}>Actualizar intento</button>:null}
    {closed?<>
      <p className={styles.score}>{attempt.score} de {attempt.questions.length} correctas</p>
      <p>{attempt.mode==='practice'?'Cada repaso te ayuda a recordar.':attempt.passed?'Conseguiste las 24 respuestas correctas.':'Para aprobar necesitás 24 de 24. Podés practicar y volver a intentar, sin límite.'}</p>
      <div className={styles.actions}>{errors.length?<button className={styles.primary} disabled={busy} onClick={()=>void again('practice',true)}>{errors.length===1?"Repasar mi error":`Repasar mis ${errors.length} errores`}</button>:null}<button className={styles.secondary} disabled={busy} onClick={()=>void again(attempt.mode)}>{attempt.mode==='exam'?'Volver a rendir':'Nueva práctica'}</button></div>
      <details className={styles.review}><summary>Ver mis respuestas</summary><ol>{attempt.questions.map(q=><li key={q.id}><h2>{q.prompt}</h2><p>Elegiste: {q.options.find(o=>o.id===attempt.answers[q.id])?.label}</p><p>{q.feedback?.correct?'Correcta.':'Para repasar.'} {q.feedback?.explanation}</p></li>)}</ol></details>
    </>:<>
      <p>Pregunta {index+1} de {attempt.questions.length} · {Object.keys(attempt.answers).length} {Object.keys(attempt.answers).length===1?"respuesta guardada":"respuestas guardadas"}</p>
      <progress className={styles.progress} value={Object.keys(attempt.answers).length} max={attempt.questions.length} aria-label="Respuestas guardadas" />
      <div className={styles.question}>
        <Image className={styles.illustration} src={question.image.src} alt={question.image.alt} width={640} height={480} priority />
        <fieldset className={styles.options} disabled={busy||conflict||attempt.mode==='practice'&&!!saved}><legend>Elegí una respuesta</legend>{question.options.map(option=><label key={option.id} className={selected===option.id?styles.selected:undefined}><input type="radio" name="answer" value={option.id} checked={selected===option.id} onChange={()=>setChoices({...choices,[question.id]:option.id})}/><span>{option.label}</span></label>)}</fieldset>
      </div>
      {question.feedback?<p className={question.feedback.correct?styles.feedback:styles.feedbackWrong} role="status">{question.feedback.correct?'¡Correcto!':'Para recordar:'} {question.feedback.explanation}</p>:null}
      <div className={styles.actions}><button className={styles.primary} disabled={busy||conflict||!selected||!dirty} onClick={()=>void mutate('respuestas')}>{busy?'Guardando…':'Confirmar respuesta'}</button>{dirty?<button className={styles.secondary} disabled={busy} onClick={()=>setChoices({...choices,[question.id]:saved??''})}>Deshacer elección</button>:saved?<span role="status">Respuesta guardada</span>:null}</div>
      <nav className={styles.actions} aria-label="Preguntas"><button className={styles.secondary} disabled={busy||dirty||index===0} onClick={()=>move(index-1)}>Anterior</button><button className={styles.secondary} disabled={busy||dirty||index===attempt.questions.length-1} onClick={()=>move(index+1)}>Siguiente</button>{complete?<button className={styles.primary} disabled={busy||dirty||conflict} onClick={()=>void mutate('finalizar')}>Terminar y ver resultado</button>:null}</nav>
      <p className={styles.hint}>Tus respuestas confirmadas quedan guardadas. Podés pausar y continuar desde otro dispositivo.</p>
    </>}
  </section>;
}
