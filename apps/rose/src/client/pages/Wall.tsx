import { Link } from "react-router-dom";
import { PLACES } from "@/shared/places";
import { factsFor, Finder } from "../components/Finder";
import { LANGS, lang, setLang, t, type Lang } from "../i18n";
import { Logo, SegmentedControl, SuiteLink, ThemePicker } from "../ui";

/** How each print hangs on the wall; public/wall/ has pictures of just these (tools/wall.mjs). */
const HUNG: Record<string, string> = { kungsleden: "", galdhopiggen: "?motiv=linjer", kebnekaise: "?profil=1", stadjan: "" };

export function Wall() {
  return (
    <div className="mx-auto flex min-h-dvh max-w-[1440px] flex-col">
      <header className="flex items-center gap-2 px-5 pt-[calc(0.75rem+env(safe-area-inset-top))] font-display text-[1.65rem] leading-none font-medium tracking-tight sm:px-10 sm:pt-6"><Logo className="size-7" />Röse</header>
      <main className="flex flex-1 flex-col">
        <div className="flex flex-wrap items-end justify-between gap-x-16 gap-y-6 px-5 pt-7 pb-7 sm:px-10 sm:pt-10 sm:pb-11">
          <h1 className="max-w-[8.8em] font-display text-[2.75rem] leading-none font-medium tracking-[-0.035em] text-balance sm:text-[5rem]">{t("wall.title")}</h1>
          <Finder className="w-full sm:w-[27rem]" />
        </div>
        <ul className="no-bar mx-3 flex snap-x scroll-px-6 gap-5 overflow-x-auto rounded-3xl bg-terrain px-6 pt-7 pb-6 sm:mx-6 sm:grid sm:grid-cols-2 sm:gap-12 sm:rounded-[2rem] sm:p-14 sm:pb-10 lg:grid-cols-4">
          {PLACES.map((p) => (
            <li key={p.id} className="w-[13.25rem] flex-none snap-start sm:w-auto">
              <Link to={`/${p.id}${HUNG[p.id]}`} aria-label={t("wall.open", { place: p.name })} className="group block rounded-sm focus-visible:outline-2 focus-visible:outline-offset-8 focus-visible:outline-ring">
                <span className="block border-[6px] border-[#1b181d] bg-white shadow-[0_2px_3px_rgb(18_16_20/0.14),0_16px_32px_rgb(18_16_20/0.17)] transition-transform duration-200 motion-safe:group-hover:-translate-y-1 motion-safe:group-active:translate-y-0">
                  <img src={`/wall/${p.id}.webp`} alt="" width={600} height={840} className="block h-auto w-full" />
                </span>
                <span className="mt-4 block font-display text-[1.5rem] leading-tight font-medium tracking-[-0.01em] sm:mt-5">{p.name}</span>
                <span className="mt-0.5 block text-muted-foreground">{factsFor(p)}</span>
              </Link>
            </li>
          ))}
        </ul>
      </main>
      <footer className="flex flex-wrap items-center justify-between gap-x-10 gap-y-5 px-5 pt-10 pb-[calc(1.75rem+env(safe-area-inset-bottom))] sm:px-10">
        <div className="max-w-[70ch] text-sm leading-relaxed text-muted-foreground">
          <p>{t("footer.care")}</p>
          <p>{t("footer.data")}<a href="https://www.openstreetmap.org/copyright" className="underline underline-offset-2">{t("footer.osm")}</a>.</p>
          <SuiteLink className="mt-3" />
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <SegmentedControl<Lang> value={lang} options={LANGS} onChange={setLang} aria-label={t("settings.language")} />
          <ThemePicker />
        </div>
      </footer>
    </div>
  );
}
