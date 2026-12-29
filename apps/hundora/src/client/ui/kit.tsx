/** Hundöra's own pieces: folded corners, faces, bookmarks, the menu. */
import { useState, type ReactNode } from "react";
import { NavLink, useNavigate } from "react-router-dom";
import { cn, DemoBanner, Dialog } from "@homelab/ui";
import type { Person } from "@/shared/api";
import { t, decimal } from "../i18n";
import { api, forgetAll, useAction } from "../api";
import { useMe } from "../me";

/** The folded corner. `under` is the colour of what lies behind, seen where the corner is gone. */
export function Fold({ size, under = "var(--background)", fold = "var(--tone-fold)" }: { size: number; under?: string; fold?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 10 10" aria-hidden className="absolute top-0 right-0 block">
      <path d="M0 0h10v10z" fill={under} /><path d="M0 0v10h10z" fill={fold} />
    </svg>
  );
}

export function Marks({ onGreen = false, className }: { onGreen?: boolean; className?: string }) {
  const page = (x: number, paper: string, fold: string) => (
    <g transform={`translate(${x} 0)`}><path d="M0 0h14l11 11v19H0z" fill={paper} /><path d="M14 0v11h11z" fill={fold} /></g>
  );
  return (
    <svg viewBox="0 0 81 30" aria-hidden className={cn("w-[76px]", className)}>
      {onGreen ? page(0, "var(--mint)", "#d6f2e3") : page(0, "var(--green)", "var(--mint)")}
      {page(28, "var(--pink)", onGreen ? "var(--dark)" : "light-dark(#0c231b, #ffffff)")}
      {page(56, "var(--orange)", "var(--apricot)")}
    </svg>
  );
}

const FACES = ["var(--orange)", "var(--mint)", "var(--pink)", "var(--apricot)", "var(--lavender)", "var(--sky)", "var(--sun)"];
/** Somebody who was removed has no colour of theirs. */
export const faceColor = (p: Person) => (p.gone ? "var(--cream-line)" : FACES[p.id % FACES.length]);

/** A drop with an initial, always the same colour for the same person. Beside a name, so hidden from screen readers. */
export function Face({ person, size = 32, me = false, onPink = false }: { person: Person; size?: number; me?: boolean; onPink?: boolean }) {
  const ground = onPink && faceColor(person) === "var(--pink)" ? "light-dark(#ffffff, #ffb5d0)" : faceColor(person);
  return (
    <span aria-hidden className="inline-flex shrink-0 items-center justify-center font-bold"
      style={{ width: size, height: size, fontSize: me ? size * 0.38 : size * 0.46, borderRadius: "50% 50% 50% 0", background: me ? "var(--foreground)" : ground, color: me ? "var(--background)" : "var(--dark)" }}>
      {me ? t("club.you") : person.gone ? "–" : [...person.name][0]?.toUpperCase()}
    </span>
  );
}

export const Faces = ({ people, size = 38 }: { people: Person[]; size?: number }) => (
  <span className="flex pr-2">{people.slice(0, 7).map((p) => <span key={p.id} className="-mr-2 flex"><Face person={p} size={size} /></span>)}</span>
);

/** A rating in half steps, 0 to 10, as five bookmarks. */
export function Bookmarks({ rating, color = "var(--orange)", empty = "var(--empty)" }: { rating: number; color?: string; empty?: string }) {
  const half = Math.round(rating);
  return (
    <svg width="61" height="17" viewBox="0 0 61 17" role="img" aria-label={t("rating.of", { n: decimal(rating / 2) })} className="block shrink-0">
      {[0, 1, 2, 3, 4].map((i) => {
        const d = half >= i * 2 + 2 ? "M0 0h9v17l-4.5-3.6L0 17z" : half === i * 2 + 1 ? "M0 0h9v9l-4.5-3.6L0 9z" : "M0 0h9v4H0z";
        return <path key={i} transform={`translate(${i * 13} 0)`} d={d} fill={half > i * 2 ? color : empty} />;
      })}
    </svg>
  );
}

const stroke = { fill: "none", stroke: "currentColor", strokeWidth: 2.2, "aria-hidden": true } as const;
export const BackIcon = () => <svg width="24" height="24" viewBox="0 0 24 24" {...stroke}><path d="M15 4 7 12l8 8" /></svg>;
export const CloseIcon = () => <svg width="24" height="24" viewBox="0 0 24 24" {...stroke}><path d="M5 5l14 14M19 5 5 19" /></svg>;

/** Back to where one came from, or home when the page was opened from a link. */
export function Back() {
  const navigate = useNavigate();
  const back = () => { if ((history.state as { idx?: number } | null)?.idx) navigate(-1); else navigate("/", { replace: true }); };
  return <button type="button" aria-label={t("nav.back")} onClick={back} className="-ml-1.5 flex size-11 items-center"><BackIcon /></button>;
}

/** In a demo, above every page with a menu: that it is one, and the way out. */
function Demo() {
  const demo = useMe().data?.authMode === "demo";
  if (!demo) return null;
  const end = async () => { try { await api("POST", "/auth/logout"); } finally { forgetAll(); location.assign("/"); } };
  return <div className="px-5 pt-[calc(0.75rem+env(safe-area-inset-top))] [&>*]:mb-3"><DemoBanner onEnd={() => void end()} /></div>;
}

export function Screen({ children, className, menu = true }: { children: ReactNode; className?: string; menu?: boolean }) {
  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-[430px] flex-col overflow-x-clip bg-background text-foreground">
      <Demo />
      <main tabIndex={-1} className={cn("flex flex-1 flex-col", className)}>{children}</main>
      {menu && <Menu />}
    </div>
  );
}

/** A whole screen in one colour, for the moments: getting in, writing a slip, closing a book. */
export function Moment({ tone, children, className }: { tone: string; children: ReactNode; className?: string }) {
  return (
    <div className={cn("block-tone min-h-dvh overflow-x-clip", tone)}>
      <main tabIndex={-1} className={cn("mx-auto flex min-h-dvh w-full max-w-[430px] flex-col gap-5 px-5 pt-[calc(0.75rem+env(safe-area-inset-top))] pb-[calc(1.125rem+env(safe-area-inset-bottom))]", className)}>{children}</main>
    </div>
  );
}

function Menu() {
  const item = "flex min-h-13 min-w-15 flex-col items-center justify-center gap-0.5 text-[0.8125rem] aria-[current=page]:font-bold";
  return (
    <nav aria-label={t("nav.menu")} className="sticky bottom-0 z-20 flex items-center justify-around bg-bar px-3 pt-2 pb-[calc(0.625rem+env(safe-area-inset-bottom))] text-white [--ring:#fff]">
      <NavLink to="/" end className={item}><svg width="24" height="24" viewBox="0 0 24 24" {...stroke}><path d="M4 11 12 4l8 7v9H4z" /></svg>{t("nav.home")}</NavLink>
      <NavLink to="/sok" className={item}><svg width="24" height="24" viewBox="0 0 24 24" {...stroke}><path d="M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14M16 16l5 5" /></svg>{t("nav.search")}</NavLink>
      <NavLink to="/logga" className="flex min-h-13 items-center gap-2 rounded-full bg-orange px-5 font-bold text-dark"><svg width="20" height="20" viewBox="0 0 24 24" {...stroke}><path d="M12 4v16M4 12h16" /></svg>{t("nav.log")}</NavLink>
      <NavLink to="/jag" className={item}><svg width="24" height="24" viewBox="0 0 24 24" {...stroke}><path d="M12 4a4 4 0 1 0 0 8 4 4 0 0 0 0-8M4 21c1-5 4-7 8-7s7 2 8 7" /></svg>{t("nav.me")}</NavLink>
    </nav>
  );
}

export const ErrorLine = ({ children }: { children?: ReactNode }) => (children ? <p role="alert" className="font-bold">{children}</p> : null);

/** A quiet button that asks once more before it does something that is hard to undo. */
export function Ask({ label, title, text, yes, onYes, className = "quiet" }: { label: ReactNode; title: string; text: string; yes: string; onYes: () => Promise<unknown>; className?: string }) {
  const [open, setOpen] = useState(false);
  const { run, busy, error } = useAction();
  return (
    <>
      <button type="button" className={className} onClick={() => setOpen(true)}>{label}</button>
      <Dialog open={open} onClose={() => setOpen(false)} title={title}>
        <div className="tone-page flex flex-col gap-3">
          <p>{text}</p>
          <ErrorLine>{error}</ErrorLine>
          <button type="button" className="pill" disabled={busy} onClick={() => void run(onYes).then((ok) => { if (ok) setOpen(false); })}>{yes}</button>
          <button type="button" className="quiet" onClick={() => setOpen(false)}>{t("common.cancel")}</button>
        </div>
      </Dialog>
    </>
  );
}

/** Loading, or what went wrong. Nothing is drawn for a load that is over in a moment. */
export function Waiting({ error }: { error?: { message: string } }) {
  return <Screen><p role={error ? "alert" : "status"} className="p-5 pt-16 font-bold">{error?.message ?? <span className="sr-only">{t("common.loading")}</span>}</p></Screen>;
}

/** Shares a link with the phone's own sheet, or copies it. True when it was copied. */
export async function share(url: string, text: string): Promise<boolean> {
  if (navigator.share && matchMedia("(pointer: coarse)").matches) {
    try { await navigator.share({ text, url }); return false; } catch (e) { if ((e as Error).name === "AbortError") return false; }
  }
  await navigator.clipboard.writeText(url);
  return true;
}

/** On or off, with what it means beside it. */
export function Switch({ on, onFlip, label, text, disabled }: { on: boolean; onFlip: () => void; label: string; text: string; disabled?: boolean }) {
  return (
    <button type="button" role="switch" aria-checked={on} disabled={disabled} onClick={onFlip} className="grid min-h-12 w-full grid-cols-[minmax(0,1fr)_58px] items-center gap-3.5 text-left">
      <span><b>{label}</b><span className="mt-0.5 block text-[0.9375rem]">{text}</span></span>
      <svg width="58" height="34" viewBox="0 0 58 34" aria-hidden>
        {on ? <><rect width="58" height="34" rx="17" fill="light-dark(#0b5a43, #8fd0b4)" /><circle cx="41" cy="17" r="13" fill="light-dark(#ffffff, #0c231b)" /></>
          : <><rect x="1.5" y="1.5" width="55" height="31" rx="15.5" fill="none" stroke="currentColor" strokeWidth="3" /><circle cx="17" cy="17" r="9" fill="currentColor" /></>}
      </svg>
    </button>
  );
}

/** Parts of a page to change between, in a rounded row. */
export function Tabs<T extends string>({ label, value, options, onChange }: { label: string; value: T; options: { value: T; label: string }[]; onChange: (v: T) => void }) {
  return (
    <div role="group" aria-label={label} className="grid auto-cols-fr grid-flow-col rounded-full bg-muted p-1">
      {options.map((o) => <button key={o.value} type="button" aria-pressed={value === o.value} onClick={() => onChange(o.value)} className={cn("min-h-11.5 rounded-full font-bold", value === o.value && "bg-foreground text-background")}>{o.label}</button>)}
    </div>
  );
}
