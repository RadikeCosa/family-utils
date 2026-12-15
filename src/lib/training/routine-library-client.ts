import type { RoutineLibraryState } from "./routine-library";
export async function routineLibraryCall(scope: string, body?: Record<string, unknown>) {
  const response = await fetch("/api/training/timer/v2", { method: body ? "POST" : "GET", cache: "no-store", credentials: "same-origin", headers: { "Content-Type": "application/json", "X-Timer-Scope": scope }, ...(body ? { body: JSON.stringify(body) } : {}) });
  const data = await response.json();
  if (!response.ok) throw Object.assign(new Error(data.error ?? "No se pudo consultar o guardar. Conservamos tu copia."), { status: response.status, code: data.code });
  if (data.scope !== scope) throw new Error("El perfil cambió. Volvé a abrir Entrenamiento.");
  return data as RoutineLibraryState & { item: unknown; today: string };
}
