import type { RoutineLibraryState } from "./routine-library";
export async function unifiedTimerCall(scope: string, body?: Record<string, unknown>) {
  if (body && body.action !== "session") body.operationId ??= crypto.randomUUID();
  const response = await fetch("/api/training/timer/v3", { method: body ? "POST" : "GET", credentials: "same-origin", cache: "no-store", headers: { "Content-Type": "application/json", "X-Timer-Scope": scope }, ...(body ? { body: JSON.stringify(body) } : {}) });
  const data = await response.json();
  if (!response.ok) throw Object.assign(new Error(data.error ?? "No se pudo confirmar el cambio. Tu copia se conserva."), { status: response.status, code: data.code });
  if (data.scope !== scope) throw new Error("El perfil cambió. Volvé a abrir Entrenamiento.");
  return data as RoutineLibraryState & { item: unknown; today: string };
}
