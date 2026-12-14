"use client";
import { useEffect,useRef,useState } from "react";
import Link from "next/link";
import type { GeographyFamilyBoard } from "@/lib/geography/types";
import game from "../game.module.css";
import styles from "./family.module.css";
const labels={'not-started':'Por explorar','in-progress':'En camino',approved:'Sudamérica completada'};
const clock=new Intl.DateTimeFormat('es-AR',{hour:'2-digit',minute:'2-digit',timeZone:'America/Argentina/Buenos_Aires'});

export default function GeographyFamily(){
 const[board,setBoard]=useState<GeographyFamilyBoard|null>(null),[error,setError]=useState(''),[updated,setUpdated]=useState<number|null>(null);
 const refreshRef=useRef<(()=>void)|null>(null);
 useEffect(()=>{
  const controller=new AbortController();let inFlight=false;
  const refresh=()=>{
   if(inFlight||document.visibilityState!=='visible')return;
   inFlight=true;
   void fetch('/api/geografia/familia',{cache:'no-store',signal:controller.signal}).then(async response=>{
    const data=await response.json();
    if(!response.ok){if(response.status===403)setBoard(null);throw new Error(data.error??'No pudimos consultar el tablero.');}
    return data as GeographyFamilyBoard;
   }).then(data=>{if(!controller.signal.aborted){setBoard(data);setUpdated(Date.now());setError('');}})
    .catch(error=>{if(!controller.signal.aborted)setError(error instanceof Error&&error.name!=='TypeError'?error.message:'No pudimos conectar. El tablero puede estar desactualizado.');})
    .finally(()=>{inFlight=false;});
  };
  refreshRef.current=refresh;refresh();
  const interval=setInterval(refresh,30_000);
  document.addEventListener('visibilitychange',refresh);window.addEventListener('focus',refresh);window.addEventListener('online',refresh);
  return()=>{controller.abort();clearInterval(interval);document.removeEventListener('visibilitychange',refresh);window.removeEventListener('focus',refresh);window.removeEventListener('online',refresh);refreshRef.current=null;};
 },[]);
 const approved=board?.members.filter(member=>member.state==='approved').length??0;
 return <section className={game.games} aria-labelledby="family-title">
  <Link className={game.secondary} href="/geografia/jugar">← Mis partidas</Link><p className={game.kicker}>Sudamérica · En familia</p><h1 id="family-title">Un viaje compartido</h1><p>Cada uno juega a su ritmo. Acá celebramos lo que vamos aprendiendo juntos.</p>
  {error?<p role="alert" className={game.error}>{error}</p>:null}
  {!board&&!error?<p role="status">Buscando el avance familiar…</p>:null}
  {board?<>
   <p role="status" className={styles.summary}>{approved} de {board.members.length} integrantes aprobaron Sudamérica.</p>
   {board.allApproved?<p className={game.feedback}>¡La familia completó Sudamérica!</p>:null}
   {board.members.length?<ul className={styles.members} aria-label="Avance por integrante">{board.members.map(member=><li key={member.id}><strong>{member.name}</strong><span className={member.state==='approved'?styles.approved:styles.state}>{member.state==='approved'?<span aria-hidden="true">✓ </span>:null}{labels[member.state]}</span></li>)}</ul>:<p>Todavía no hay integrantes activos.</p>}
  </>:null}
  <div className={game.actions}><button className={game.secondary} onClick={()=>refreshRef.current?.()}>Actualizar tablero</button>{updated?<span className={game.hint}>Última actualización: {clock.format(updated)}</span>:null}</div>
  <p><Link className={game.familyLink} href="/geografia">Volver a explorar Sudamérica</Link></p>
 </section>;
}
