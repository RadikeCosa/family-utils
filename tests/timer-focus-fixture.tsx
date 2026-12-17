import React, { useState } from "react";
import { createRoot } from "react-dom/client";
import TimerFocus from "../src/app/entrenamiento/TimerFocus";
import platform from "../src/components/platform/platform.module.css";
import training from "../src/app/entrenamiento/training.module.css";
import type { FocusPresentation } from "../src/lib/training/focus-presentation";

type RoutineDetails = { instruction?: string; note?: string | null };
declare global { interface Window { renderTimerFocus: (model: FocusPresentation, routineDetails?: RoutineDetails) => void; updateTimerFocus: (model: FocusPresentation) => void; focusActions: string[] } }
window.focusActions = [];
function Fixture({ model, routineDetails }: { model: FocusPresentation; routineDetails?: RoutineDetails }) {
  const [paused, setPaused] = useState(model.paused), [sound, setSound] = useState(true);
  return <div className={platform.shell}><div className={platform.content}><div className={training.page}><section className={training.hiit}><TimerFocus model={{...model,paused}} routineDetails={routineDetails} unified={!!routineDetails} sound={sound} onPause={() => setPaused(true)} onResume={() => setPaused(false)} onSound={() => setSound(value => !value)} actions={[
    {label:"Terminar y revisar",onClick:() => window.focusActions.push("finish")},
    {label:"Descartar",destructive:true,onClick:() => window.focusActions.push("discard")},
    {label:"Acción deshabilitada",disabled:true,destructive:true,onClick:() => window.focusActions.push("disabled")},
  ]} /></section></div></div></div>;
}
const root = createRoot(document.getElementById("root")!);
let id = 0;
window.renderTimerFocus = (model, routineDetails) => root.render(<Fixture key={++id} model={model} routineDetails={routineDetails} />);

window.updateTimerFocus = model => root.render(<Fixture key={id} model={model} />);
