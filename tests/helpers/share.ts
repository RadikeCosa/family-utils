import type { Page } from "@playwright/test";
export type ShareMode = "native" | "pending" | "cancel" | "error" | "absent" | "clipboard-error" | "clipboard-absent";
declare global {
  interface Window {
    shareProbe: { calls: ShareData[]; copies: string[]; gestures: boolean[]; resolve?: () => void; reject?: (error: {name: string}) => void };
  }
}
export async function stubSharing(page: Page, mode: ShareMode) {
  await page.addInitScript(mode => {
    const probe = window.shareProbe = { calls: [], copies: [], gestures: [] } as Window["shareProbe"];
    let inClick = false;
    document.addEventListener("click", () => { inClick = true; }, true);
    document.addEventListener("click", () => { inClick = false; });
    Object.defineProperty(navigator, "share", { configurable: true, value: mode === "absent" || mode.startsWith("clipboard-") ? undefined : (message: ShareData) => {
      probe.calls.push(message); probe.gestures.push(inClick);
      if (mode === "pending") return new Promise<void>((resolve, reject) => { probe.resolve = resolve; probe.reject = reject; });
      if (mode === "cancel") return Promise.reject({ name: "AbortError" });
      if (mode === "error") return Promise.reject({ name: "NotAllowedError" });
      return Promise.resolve();
    } });
    Object.defineProperty(navigator, "clipboard", { configurable: true, value: mode === "clipboard-absent" ? undefined : { writeText: (text: string) => {
      probe.copies.push(text);
      return mode === "clipboard-error" ? Promise.reject(new Error("denied")) : Promise.resolve();
    } } });
  }, mode);
}
