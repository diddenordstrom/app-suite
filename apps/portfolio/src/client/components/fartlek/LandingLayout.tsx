import { useEffect, useState, useSyncExternalStore, type ReactNode } from "react";
import { tShared } from "@homelab/i18n";
import { appUrl, demoUrl, REPO_URL } from "@/shared/apps";
import { LANGS, lang, setLang, t, type Lang } from "../../i18n";
import { getTheme, MARKS, SegmentedControl, setTheme, type ThemeMode } from "../../ui";
import { ButtonLink } from "../ButtonLink";
import { Menu, Moon, Sun } from "./icons";

export const HOME = "/fartlek";
export const FORMULAS_PATH = "/fartlek/formler";
export const TOOLS_URL = `${appUrl("fartlek")}/tools`;
/** The page's column. */
export const COLUMN = "mx-auto w-full max-w-[1160px] px-6";

const LINKS = [
  { href: FORMULAS_PATH, label: t("fartlek.landing.nav.formulas") },
  { href: TOOLS_URL, label: t("fartlek.landing.nav.tools") },
];
const focus = "rounded-lg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring";
const quiet = `inline-flex min-h-11 items-center gap-2.5 text-base text-foreground/80 transition hover:text-foreground ${focus}`;

export function DemoButton({ className }: { className?: string }) {
  return <ButtonLink href={demoUrl("fartlek")} className={`rounded-full bg-foreground font-semibold text-background ${className ?? ""}`}>{t("app.demo")}</ButtonLink>;
}

const darkQuery = "(prefers-color-scheme: dark)";
/** The visitor's choice, and whether the page is dark now (their system decides on "system"). */
function useTheme() {
  const [mode, setMode] = useState<ThemeMode>(getTheme);
  const system = useSyncExternalStore(
    (cb) => { const m = matchMedia(darkQuery); m.addEventListener("change", cb); return () => m.removeEventListener("change", cb); },
    () => matchMedia(darkQuery).matches,
  );
  const choose = (m: ThemeMode) => { setTheme(m); setMode(m); };
  return { mode, choose, dark: mode === "system" ? system : mode === "dark" };
}
type Theme = ReturnType<typeof useTheme>;

/** The frame around the Fartlek pages: header, footer, and the theme both of them can change. */
export function LandingLayout({ title, children }: { title: string; children: ReactNode }) {
  const theme = useTheme();
  useEffect(() => {
    const before = document.title;
    document.title = title;
    return () => { document.title = before; };
  }, [title]);
  return (
    <div className="app-fartlek min-h-dvh overflow-x-clip">
      <Header theme={theme} />
      <main>{children}</main>
      <Footer theme={theme} />
    </div>
  );
}

function Header({ theme }: { theme: Theme }) {
  const Mark = MARKS.fartlek;
  const other: Lang = lang === "sv" ? "en" : "sv";
  const themeLabel = t(theme.dark ? "fartlek.landing.nav.toLight" : "fartlek.landing.nav.toDark");
  const ThemeIcon = theme.dark ? Sun : Moon;
  const flip = () => theme.choose(theme.dark ? "light" : "dark");
  const links = LINKS.map((l) => <a key={l.href} href={l.href} aria-current={l.href === location.pathname ? "page" : undefined} className={`${quiet} aria-[current]:font-semibold aria-[current]:text-foreground`}>{l.label}</a>);
  const language = <button type="button" lang={other} onClick={() => setLang(other)} className={quiet}>{t("fartlek.landing.nav.toLang")}</button>;
  return (
    <header className="wr-dark relative z-10 bg-background text-foreground">
      <div className={`${COLUMN} flex min-h-[76px] items-center gap-3 md:gap-7`}>
        <a href={HOME} className={`mr-auto flex min-h-11 items-center gap-2.5 text-xl font-semibold tracking-tight ${focus}`}>
          <Mark className="size-8" />
          Fartlek
        </a>
        <nav aria-label={t("fartlek.landing.nav.label")} className="hidden items-center gap-7 md:flex">{links}</nav>
        <div className="hidden items-center gap-5 md:flex">
          {language}
          <button type="button" onClick={flip} aria-label={themeLabel} title={themeLabel} className={`grid size-11 place-items-center rounded-full! bg-card transition hover:bg-muted ${focus}`}><ThemeIcon className="size-5" /></button>
        </div>
        <DemoButton className="whitespace-nowrap" />
        <details className="relative md:hidden">
          <summary aria-label={t("fartlek.landing.nav.menu")} className={`grid size-11 cursor-pointer list-none place-items-center [&::-webkit-details-marker]:hidden ${focus}`}><Menu className="size-6" /></summary>
          <nav aria-label={t("fartlek.landing.nav.menu")} className="absolute top-13 right-0 flex min-w-56 flex-col items-start rounded-card bg-muted px-5 py-2.5 shadow-pop">
            {links}
            <button type="button" onClick={flip} className={quiet}><ThemeIcon className="size-5" />{themeLabel}</button>
            {language}
          </nav>
        </details>
      </div>
    </header>
  );
}

function Footer({ theme }: { theme: Theme }) {
  return (
    <footer className="wr-dark border-t border-border bg-background text-foreground">
      <div className={`${COLUMN} flex flex-col gap-5 pt-7 pb-10`}>
        <div className="flex flex-wrap items-center gap-x-7 gap-y-1">
          <span className="mr-auto text-base text-muted-foreground">{t("fartlek.landing.footer.text")}</span>
          <a href="/" className={quiet}>{t("fartlek.landing.back")}</a>
          {LINKS.map((l) => <a key={l.href} href={l.href} className={quiet}>{l.label}</a>)}
          <a href={REPO_URL} className={quiet}>{t("fartlek.landing.footer.source")}</a>
        </div>
        <div className="flex flex-wrap gap-3">
          <SegmentedControl<ThemeMode> value={theme.mode} onChange={theme.choose} aria-label={tShared("settings.theme")}
            options={[{ value: "system", label: tShared("theme.system") }, { value: "light", label: tShared("theme.light") }, { value: "dark", label: tShared("theme.dark") }]} />
          <SegmentedControl<Lang> value={lang} options={LANGS} onChange={setLang} aria-label={t("settings.language")} />
        </div>
      </div>
    </footer>
  );
}
