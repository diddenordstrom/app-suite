import { useEffect, useRef, type ButtonHTMLAttributes, type InputHTMLAttributes, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { t } from "../i18n";

const BASE = "flex w-full cursor-pointer items-center justify-center rounded-[0.875rem] border-2 border-foreground px-5 py-3 text-center text-xl font-semibold no-underline transition-transform active:scale-[.98] disabled:cursor-not-allowed disabled:opacity-60 motion-reduce:transition-none min-h-[3.75rem]";
const MAIN = `${BASE} bg-primary text-primary-foreground`;
const OTHER = `${BASE} bg-card text-foreground`;
const SMALL = "flex min-h-12 shrink-0 cursor-pointer items-center justify-center rounded-[0.875rem] border-2 border-foreground bg-card px-4 py-2 text-lg font-semibold text-foreground no-underline";

type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & { other?: boolean };
export const Button = ({ other, ...p }: ButtonProps) => <button type="button" {...p} className={other ? OTHER : MAIN} />;
export const LinkButton = ({ to, other, children }: { to: string; other?: boolean; children: ReactNode }) => <Link to={to} className={other ? OTHER : MAIN}>{children}</Link>;
export const SmallButton = (p: ButtonHTMLAttributes<HTMLButtonElement>) => <button type="button" {...p} className={SMALL} />;
export const SmallLink = ({ to, label, children }: { to: string; label: string; children: ReactNode }) => <Link to={to} aria-label={label} className={SMALL}>{children}</Link>;
export const MailButton = ({ href, children }: { href: string; children: ReactNode }) => <a href={href} className={MAIN}>{children}</a>;

let first = true;
/** One thing on each page. The heading takes focus when the page changes, so that a screen reader starts there. */
export function Page({ title, heading = true, children, foot }: { title: string; heading?: boolean; children?: ReactNode; foot?: ReactNode }) {
  const h = useRef<HTMLHeadingElement>(null);
  useEffect(() => { document.title = `${title} · Klapp`; if (first) first = false; else { window.scrollTo(0, 0); h.current?.focus({ preventScroll: true }); } }, [title]);
  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-[27rem] flex-col gap-6 px-[clamp(1rem,7vw,1.875rem)] pt-[calc(2.5rem+env(safe-area-inset-top))] pb-[calc(2.5rem+env(safe-area-inset-bottom))]">
      <h1 ref={h} tabIndex={-1} className={heading ? "text-4xl/[1.17]" : "sr-only"}>{title}</h1>
      {children}
      {foot && <div className="mt-auto flex flex-col gap-4 pt-4">{foot}</div>}
    </main>
  );
}

export const Heading = ({ children }: { children: ReactNode }) => <h2 className="text-[1.625rem]/[1.25]">{children}</h2>;
export const Quiet = ({ children }: { children: ReactNode }) => <p className="text-muted-foreground">{children}</p>;
export const Wrong = ({ children }: { children: ReactNode }) => <p role="alert" className="rounded-[0.875rem] bg-signature-soft px-4 py-3 text-signature-foreground">{children}</p>;
export const Notice = ({ children }: { children: ReactNode }) => <p className="rounded-[0.875rem] bg-muted px-5 py-4">{children}</p>;

export function Field({ label, id, hint, ...p }: InputHTMLAttributes<HTMLInputElement> & { label: string; id: string; hint?: string }) {
  return (
    <div className="flex flex-col gap-2">
      <label htmlFor={id} className="font-semibold">{label}</label>
      {hint && <p id={`${id}-hint`} className="text-lg text-muted-foreground">{hint}</p>}
      <input id={id} type="text" autoComplete="off" aria-describedby={hint ? `${id}-hint` : undefined} {...p} className="min-h-[3.75rem] w-full min-w-0 rounded-[0.875rem] border-2 border-foreground bg-card px-4 py-3 text-xl text-foreground" />
    </div>
  );
}

/** A name with what can be done about it. The button goes under the name when there is no room beside it. */
export const Row = ({ name, sub, children }: { name: string; sub?: string; children: ReactNode }) => (
  <li className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2 border-b border-border py-2.5">
    <span className="min-w-0 font-semibold">{name}{sub && <span className="block text-lg font-normal text-muted-foreground">{sub}</span>}</span>
    {children}
  </li>
);

/** Names to press on and off. */
export function Chips({ options, picked, toggle, label }: { options: { id: string; name: string }[]; picked: string[]; toggle: (id: string) => void; label: string }) {
  return (
    <div role="group" aria-label={label} className="flex flex-wrap gap-2.5">
      {options.map((o) => {
        const on = picked.includes(o.id);
        return <button key={o.id} type="button" aria-pressed={on} onClick={() => toggle(o.id)} className={`min-h-[3.25rem] max-w-full cursor-pointer rounded-[0.875rem] border-2 border-foreground px-4 py-2.5 text-xl font-semibold ${on ? "bg-foreground text-background" : "bg-card text-foreground"}`}>{on && <span aria-hidden="true">✓ </span>}{o.name}</button>;
      })}
    </div>
  );
}

/** A gift tag. Closed is red and open is white, so the name of the one who opens is never taken for the one to give to. */
export function Tag({ over, name, under, closed, turn }: { over: string; name: string; under?: string; closed?: boolean; turn?: boolean }) {
  return (
    <div className={turn ? "turn" : undefined}>
      <svg aria-hidden="true" viewBox="0 0 330 150" className="-mb-px block h-auto w-full">
        <path d="M1.25 150 V112 L56 58 H274 L328.75 112 V150" className={`stroke-foreground ${closed ? "fill-slip" : "fill-card"}`} strokeWidth="2.5" strokeLinejoin="round" />
        <circle cx="165" cy="88" r="11" className="fill-background stroke-foreground" strokeWidth="2.5" />
        <path d="M160 90 L165 40 L170 90 M165 40 C142 6 108 12 114 32 C120 50 150 46 165 40 C180 46 210 50 216 32 C222 12 188 6 165 40 M165 40 C158 52 148 58 134 70 M165 40 C172 52 184 60 198 68" className={`fill-none ${closed ? "stroke-slip-ink" : "stroke-signature"}`} strokeWidth="4.5" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
      <div className={`rounded-b-[0.875rem] border-[2.5px] border-t-0 border-foreground px-4 pb-7 text-center ${closed ? "bg-slip text-slip-foreground" : "bg-card"}`}>
        <div className={closed ? undefined : "text-muted-foreground"}>{over}</div>
        <div lang="sv" className="hyphens-auto font-display text-[clamp(2rem,12vw,2.875rem)]/[1.1] font-medium tracking-tight">{name}</div>
        {under && <div className={`mt-3 ${closed ? "" : "text-muted-foreground"}`}>{under}</div>}
      </div>
    </div>
  );
}

export function Failed({ gone, retry }: { gone: boolean; retry: () => void }) {
  return gone
    ? <Page title={t("error.gone")} foot={<LinkButton to="/" other>{t("error.home")}</LinkButton>}><p>{t("error.goneText")}</p></Page>
    : <Page title={t("error.failed")} foot={<Button onClick={retry}>{t("error.retry")}</Button>} />;
}
export const Loading = () => <Page title={t("loading")} heading={false}><Quiet>{t("loading")}</Quiet></Page>;
