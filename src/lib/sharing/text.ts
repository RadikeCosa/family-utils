export type ShareMessage = { title: string; text: string };
export type ShareResult = "shared" | "cancelled" | "copied" | "manual";
type ShareBrowser = {
  share?: (message: ShareMessage) => Promise<void>;
  clipboard?: { writeText: (text: string) => Promise<void> };
};

/** Called directly from a click: no asynchronous work before native share. */
export async function shareText(message: ShareMessage, browser: ShareBrowser = navigator): Promise<ShareResult> {
  if (browser.share) {
    try {
      await browser.share({ title: message.title, text: message.text });
      return "shared";
    } catch (error) {
      if (error && typeof error === "object" && "name" in error && error.name === "AbortError") return "cancelled";
    }
  }
  try {
    if (!browser.clipboard) return "manual";
    await browser.clipboard.writeText(message.text);
    return "copied";
  } catch {
    return "manual";
  }
}
