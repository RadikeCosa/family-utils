"use client";
import ThemeSelector from "@/components/theme/ThemeSelector";

import Link from "next/link";
import { useEffect, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { createAuthClient } from "@/lib/family-auth-client";
import { clearLibraryDrafts } from "@/lib/library/drafts";
import styles from "../platform.module.css";

const authClient = createAuthClient();

async function postJson<T>(url: string, body?: unknown): Promise<T> {
  const response = await fetch(url, {
    method: "POST",
    cache: "no-store",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body ?? {}),
  });
  const result = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(typeof result.error === "string" ? result.error : "No se pudo completar el acceso.");
  return result as T;
}

export default function AccessPage() {
  const router = useRouter();
  const { data: session, isPending, refetch } = authClient.useSession();
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [signingIn, setSigningIn] = useState(false);
  const [googleError, setGoogleError] = useState("");
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [membershipSessionId, setMembershipSessionId] = useState<string | null>(null);
  const [bootstrapSessionId, setBootstrapSessionId] = useState<string | null>(null);
  const sessionUserId = session?.user?.id;
  const sessionEmailVerified = session?.user?.emailVerified;
  const sessionIsAnonymous = session?.user?.email.endsWith("@anonymous.family-utils.invalid") ?? false;
  const hasMembership = !!sessionUserId && membershipSessionId === sessionUserId;
  const canBootstrap = !!sessionUserId && bootstrapSessionId === sessionUserId;

  useEffect(() => { if (!isPending && !sessionUserId) clearLibraryDrafts(); }, [isPending, sessionUserId]);

  useEffect(() => {
    let active = true;
    const userId = sessionUserId;
    if (!userId) return () => { active = false; };
    async function resolveAccess() {
      try {
        let familyResponse = await fetch("/api/family", { cache: "no-store" });
        if (familyResponse.ok) {
          if (active) { setMembershipSessionId(userId!); setBootstrapSessionId(null); }
          return;
        }
        if (active) setMembershipSessionId(null);

        if (!sessionIsAnonymous && sessionEmailVerified) {
          const linkResponse = await fetch("/api/access/link-google", { method: "POST", cache: "no-store" });
          const linkResult = await linkResponse.json().catch(() => ({}));
          if (linkResponse.ok && linkResult.linked === true) {
            familyResponse = await fetch("/api/family", { cache: "no-store" });
            if (familyResponse.ok) {
              if (active) { setMembershipSessionId(userId!); setBootstrapSessionId(null); }
              router.replace("/");
              return;
            }
          } else if (!linkResponse.ok && typeof linkResult.requestId === "string" && active) {
            setError(`${linkResult.error ?? "No se pudo vincular el perfil."} Referencia: ${linkResult.requestId}`);
          }
        }

        const bootstrapResponse = await fetch("/api/family/bootstrap", { cache: "no-store" });
        const bootstrap = await bootstrapResponse.json().catch(() => ({}));
        if (active) setBootstrapSessionId(bootstrap.canBootstrap === true ? userId! : null);
      } catch {
        if (active) { setMembershipSessionId(null); setBootstrapSessionId(null); }
      }
    }
    void resolveAccess();
    return () => { active = false; };
  }, [sessionUserId, sessionEmailVerified, sessionIsAnonymous, router]);

  async function signIn() {
    setBusy(true); setSigningIn(true); setError(""); setGoogleError("");
    let retryAfterSeconds = 900;
    try {
      const result = await authClient.signIn.social({ provider: "google", callbackURL: `${window.location.origin}/acceso` }, {
        timeout: 15_000,
        onResponse: ({ response }) => {
          const seconds = Number(response.headers.get("X-Retry-After"));
          if (Number.isFinite(seconds) && seconds > 0) retryAfterSeconds = seconds;
        },
      });
      if (result.error?.status === 429) {
        const minutes = Math.max(1, Math.ceil(retryAfterSeconds / 60));
        setGoogleError(`Se alcanzó el límite de intentos. Esperá ${minutes} ${minutes === 1 ? "minuto" : "minutos"} antes de volver a intentar.`);
      } else if (result.error) {
        setGoogleError("No se pudo iniciar con Google. Comprobá la conexión y volvé a intentarlo.");
      }
    }
    catch { setGoogleError("No se pudo conectar con Google. Comprobá la conexión y volvé a intentarlo."); }
    finally { setBusy(false); setSigningIn(false); }
  }

  async function redeem(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setBusy(true); setError(""); setGoogleError(""); setMessage("");
    try {
      if (!session?.user) await postJson("/api/access/prepare");
      await postJson("/api/access/redeem", { code });
      setCode("");
      await refetch();
      setMessage("Acceso vinculado. Entrando a tu familia…");
      router.push("/");
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "No se pudo completar el acceso.");
      await refetch();
    } finally { setBusy(false); }
  }

  async function bootstrap() {
    setBusy(true); setError("");
    try {
      await postJson("/api/family/bootstrap");
      router.push("/");
    } catch (caught) { setError(caught instanceof Error ? caught.message : "No se pudo iniciar la familia."); }
    finally { setBusy(false); }
  }

  const hasGoogleSession = !!session?.user && !sessionIsAnonymous && !!session.user.emailVerified;
  return (
    <main className={styles.page}>
      <header data-legacy-chrome className={styles.header}><Link className={styles.brand} href="/"><span className={styles.mark}>f</span>family<span>utils</span></Link><Link className={styles.signIn} href="/">Volver al inicio</Link></header>
      <section className={styles.accessWrap}>
        <p className={styles.eyebrow}>TU ESPACIO FAMILIAR</p>
        <ThemeSelector />
        <h1 className={styles.accessTitle}>Entrá a tu familia.</h1>
        <p className={styles.intro}>Si vas a usar Family Utils desde el teléfono, instalala primero y abrila desde el icono. Iniciá sesión desde esta pantalla, dentro de la app.</p>
        <div className={styles.accessCard}>
          {hasMembership ? <>
            <h2>Ya estás dentro</h2>
            <p>Elegí qué querés abrir.</p>
            <Link className={styles.primaryButton} href="/tareas">Abrir Tareas y rutinas</Link>
            <Link className={styles.textLink} href="/familia">Ver mi familia</Link>
            <button className={styles.logoutLink} onClick={() => void authClient.signOut().then(() => { void refetch(); router.refresh(); })}>Cerrar sesión para usar otro perfil</button>
          </> : <>
            {canBootstrap && <><h2>Primera persona administradora</h2><p>Tu cuenta autorizada puede iniciar la familia y vincular su perfil adulto.</p><button className={styles.primaryButton} onClick={() => void bootstrap()} disabled={busy}>Crear o abrir mi familia</button><div className={styles.separator}><span>o</span></div></>}
            <h2>Adultos</h2>
            <p>Iniciá con la cuenta Google asignada a tu perfil familiar. Si reinstalaste la app, usá la misma cuenta para recuperar tu acceso. Si es tu primer ingreso y la vinculación automática todavía no está habilitada, ingresá la invitación que te compartió un administrador.</p>
            <button className={styles.googleButton} onClick={() => void signIn()} disabled={busy} aria-busy={signingIn}>{signingIn ? "Conectando con Google…" : "Continuar con Google"}</button>
            {googleError && <p className={styles.error} role="alert">{googleError}</p>}
            {hasGoogleSession && <p className={styles.intro}>Sesión Google abierta: <strong>{session?.user?.email}</strong></p>}
            <div className={styles.separator}><span>o, si ya tenés un código</span></div>
            <h2>{hasGoogleSession ? "Vincular perfil adulto" : "Entrar con un código"}</h2>
            <p>{hasGoogleSession ? "Para una invitación de Google, ingresá el código destinado a tu perfil adulto. Si recibiste un código alternativo para entrar sin Google, cerrá esta sesión primero." : "Ingresá el código que te compartió un administrador. También sirve para adultos que necesitan entrar sin Google."}</p>
            <form className={styles.accessForm} onSubmit={redeem}>
              <label htmlFor="access-code">Código de invitación o recuperación</label>
              <input id="access-code" value={code} onChange={(event) => setCode(event.target.value.toUpperCase())} placeholder="XXXXX-XXXXX" autoComplete="one-time-code" maxLength={12} required />
              <button className={styles.primaryButton} type="submit" disabled={busy || code.replace(/[\s-]/g, "").length !== 10}>{busy ? "Verificando…" : "Ingresar a la familia"}</button>
            </form>
          </>}
          {error && <p className={styles.error} role="alert">{error}</p>}
          {message && <p className={styles.success} role="status">{message}</p>}
        </div>
        {hasGoogleSession && !hasMembership && !canBootstrap && <p className={styles.sessionNotice}>Sesión Google activa para {session?.user.email}. Si tu perfil está autorizado, se vinculará automáticamente; si todavía no, ingresá la invitación que te compartió un administrador.</p>}
        {session?.user && !hasMembership && <button className={styles.logoutLink} onClick={() => void authClient.signOut().then(() => { void refetch(); router.refresh(); })}>Cerrar sesión para cambiar el tipo de acceso</button>}
      </section>
      <section className={styles.installGuide} id="instalar" aria-labelledby="install-heading">
        <p className={styles.eyebrow}>INSTALACIÓN</p>
        <h2 id="install-heading">Primero instalá Family Utils.</h2>
        <p>Después abrí el icono nuevo e iniciá sesión desde esa ventana. Google se vincula así con el lugar donde vas a usar la app.</p>
        <div className={styles.installSteps}>
          <article><strong>iPhone</strong><span>En Safari, tocá Compartir → Agregar a pantalla de inicio, activá “Abrir como app” y tocá Agregar.</span></article>
          <article><strong>Android</strong><span>En Chrome, abrí el menú ⋮ → Instalar y crear acceso directo → Instalar.</span></article>
        </div>
      </section>
      <footer className={styles.footer}>Family Utils <span>Tu información queda en tu familia.</span></footer>
    </main>
  );
}
