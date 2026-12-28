/** What the phone itself can do: remember a draw, share, copy and take a shortcut. */
const DRAWS = "klapp.draws";

export function myDraws(): string[] {
  try { const v: unknown = JSON.parse(localStorage.getItem(DRAWS) ?? "[]"); return Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : []; } catch { return []; }
}
const store = (list: string[]) => { try { localStorage.setItem(DRAWS, JSON.stringify(list.slice(0, 10))); } catch { /* private mode */ } };
/** The latest first. */
export const remember = (token: string) => store([token, ...myDraws().filter((x) => x !== token)]);
export const forget = (token: string) => store(myDraws().filter((x) => x !== token));

export async function copy(text: string): Promise<boolean> {
  try { await navigator.clipboard.writeText(text); return true; } catch { return false; }
}
/** The phone's own share sheet, or the clipboard where there is none. */
export async function share(text: string, url: string): Promise<"shared" | "copied" | "failed"> {
  if (navigator.share) {
    try { await navigator.share({ text, url }); return "shared"; }
    catch (err) { if ((err as Error).name === "AbortError") return "shared"; }
  }
  return (await copy(`${text} ${url}`)) ? "copied" : "failed";
}

interface InstallPrompt extends Event { prompt: () => Promise<unknown> }
let prompt: InstallPrompt | null = null;
const listeners = new Set<() => void>();
if (typeof window !== "undefined") {
  window.addEventListener("beforeinstallprompt", (e) => { e.preventDefault(); prompt = e as InstallPrompt; listeners.forEach((f) => f()); });
  window.addEventListener("appinstalled", () => { prompt = null; listeners.forEach((f) => f()); });
}
export const onShortcutChange = (f: () => void) => { listeners.add(f); return () => { listeners.delete(f); }; };

/** "ask" when the browser can ask by itself (Android), "guide" on an iPhone, and null where it can't be done or already is. */
export function shortcut(ua = navigator.userAgent, touches = navigator.maxTouchPoints): "ask" | "guide" | null {
  if (matchMedia("(display-mode: standalone)").matches) return null;
  if (prompt) return "ask";
  const apple = /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && touches > 1);
  // Browsers inside chat apps have no way to do it, and mostly leave "Safari" out of their name.
  return apple && /Safari\//.test(ua) && !/FBAN|FBAV|Instagram|Line\/|GSA\/|Snapchat/.test(ua) ? "guide" : null;
}
export async function askForShortcut() { const p = prompt; prompt = null; await p?.prompt(); listeners.forEach((f) => f()); }

/** Points the phone at a manifest for this very page, so that a shortcut opens it and not the first page. */
export function manifestFor(path: string) {
  let link = document.querySelector<HTMLLinkElement>("link[rel=manifest]");
  if (!link) { link = document.createElement("link"); link.rel = "manifest"; document.head.append(link); }
  const href = `/api/manifest?start=${encodeURIComponent(path)}`;
  if (link.getAttribute("href") !== href) link.setAttribute("href", href);
}
