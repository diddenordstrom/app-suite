import { useState } from "react";
import { Link } from "react-router-dom";
import { PALETTES } from "@/shared/palettes";
import { WALL } from "@/shared/places";
import { Beta } from "../components/Beta";
import { factsFor, Finder } from "../components/Finder";
import { LANGS, lang, setLang, t, type Lang } from "../i18n";
import { KitWall } from "./Backgrounds";
import { Experiment, RangesWall } from "./Own";
import { SkyWall } from "./Sky";
import { Questions } from "../components/Questions";
import { ParksWall } from "./Parks";
import { Hanging, Pick } from "./Photo";
import { WHOLE } from "./Several";
import { anyNumber } from "../number";
import { Logo, SegmentedControl, SuiteLink, ThemePicker } from "../ui";

/** Counts up when the pictures are taken anew: the network in between keeps an old answer for hours, a missing one too. */
const TAKE = "?2";

/** How each print hangs on the wall; public/wall/ has pictures of just these (tools/wall.mjs). */
const HUNG: Record<string, string> = { kebnekaise: "?motiv=splatter", kungsleden: "?farg=isbjorn", galdhopiggen: "?motiv=splatter&farg=padda", stadjan: "?farg=rav", treparksmotet: "", sonfjallet: "?farg=padda" };
const heading = "font-display text-[2.1rem] leading-[1.05] font-medium tracking-[-0.025em] text-balance sm:text-[2.9rem]";
const ring = "focus-visible:outline-2 focus-visible:outline-offset-6 focus-visible:outline-ring";

export function Wall() {
  const [number] = useState(anyNumber);
  return (
    <div className="mx-auto flex min-h-dvh max-w-[1440px] flex-col overflow-x-clip">
      <header className="relative z-10 flex items-center gap-2 px-5 pt-[calc(0.75rem+env(safe-area-inset-top))] font-display text-[1.65rem] leading-none font-medium tracking-tight sm:px-10 sm:pt-6"><Logo className="size-7 text-primary" />Röse<Beta className="ml-1.5" /></header>
      <main className="flex flex-1 flex-col">
        <div className="relative px-5 pt-7 pb-8 sm:px-10 sm:pt-12 sm:pb-14">
          {/* A splatter off to the side, from the same paint as the prints. */}
          <img src={`/wall/farg.webp${TAKE}`} alt="" width={900} height={900} className="pointer-events-none absolute rotate-180 -top-24 -right-32 w-[24rem] opacity-55 mix-blend-multiply dark:hidden sm:-right-44 sm:w-[30rem] lg:-top-44 lg:-right-10 lg:w-[46rem] lg:opacity-80" />
          <div className="relative flex flex-wrap items-end justify-between gap-x-16 gap-y-7">
            <div>
              <h1 className="max-w-[9.6em] font-display text-[2.75rem] leading-none font-medium tracking-[-0.035em] text-balance sm:text-[4.6rem]">{t("wall.title")}</h1>
              <p className="mt-5 max-w-[30rem] text-lg leading-snug sm:text-xl">{t("wall.lead")}</p>
            </div>
            <Finder className="w-full sm:w-[25rem]" />
          </div>
        </div>

        <ul className="no-bar relative mx-3 flex snap-x scroll-px-6 gap-6 overflow-x-auto rounded-[2.4rem_1.8rem_2.6rem_2rem] bg-wall px-6 pt-8 pb-7 sm:mx-6 sm:grid sm:grid-cols-3 sm:gap-x-10 sm:gap-y-12 sm:p-12 lg:gap-x-20 lg:gap-y-16 lg:px-24 lg:py-20">
          {WALL.map((p) => (
            <li key={p.id} className="w-[13.5rem] flex-none snap-start sm:w-auto">
              <Link to={`/${p.id}${HUNG[p.id]}`} aria-label={t("wall.open", { place: p.name })} className={`group block rounded-sm ${ring}`}>
                <span className="oak block transition-transform duration-300 motion-safe:group-hover:-translate-y-1.5"><img src={`/wall/${p.id}.webp${TAKE}`} alt="" width={700} height={980} className="block h-auto w-full bg-[#fbf9f5]" /></span>
                <span className="mt-5 block font-display text-[1.5rem] leading-tight font-medium tracking-[-0.01em]">{p.name}</span>
                <span className="mt-0.5 block text-muted-foreground">{factsFor(p)}</span>
              </Link>
            </li>
          ))}
        </ul>
        <p className="mx-auto max-w-[44rem] px-5 pt-7 text-center text-lg leading-snug text-balance"><Beta className="mr-2 align-[0.1em]" />{t("beta.wall")}</p>

        <section className="grid items-center gap-x-16 gap-y-7 px-5 pt-16 sm:px-10 sm:pt-24 lg:grid-cols-[1fr_1.2fr]">
          <Link to={WHOLE} aria-label={t("several.whole")} className={`order-last mx-auto block w-full max-w-[21rem] rounded-sm lg:order-none ${ring}`}><span className="oak block transition-transform duration-300 motion-safe:hover:-translate-y-1.5"><img src={`/wall/flera.webp${TAKE}`} alt="" width={700} height={980} loading="lazy" className="block h-auto w-full bg-[#fbf9f5]" /></span></Link>
          <div>
            <h2 className={heading}>{t("several.wall")}</h2>
            <p className="mt-5 max-w-[62ch] text-lg leading-relaxed">{t("several.wallBody")}</p>
            <div className="mt-6 flex flex-wrap items-center gap-3">
              <Link to="/flera" className="dab inline-flex min-h-14 items-center px-8 text-lg font-semibold focus-visible:outline-2 focus-visible:outline-offset-3 focus-visible:outline-ring">{t("several.start")}</Link>
              <Link to={WHOLE} className="rim inline-flex min-h-14 items-center px-6 text-lg font-semibold focus-visible:outline-2 focus-visible:outline-offset-3 focus-visible:outline-ring">{t("several.whole")}</Link>
            </div>
          </div>
        </section>

        <RangesWall heading={heading} />

        <ParksWall heading={heading} ring={ring} />

        <section className="mx-3 mt-16 grid items-center gap-x-16 gap-y-5 rounded-[2rem_2.6rem_1.8rem_2.4rem] bg-muted px-6 py-9 sm:mx-6 sm:mt-24 sm:px-12 sm:py-12 lg:grid-cols-[1fr_1.2fr]">
          <div><Experiment /><h2 className={`${heading} mt-3`}>{t("own.link")}</h2></div>
          <div>
            <p className="max-w-[62ch] text-lg leading-relaxed">{t("own.linkBody")}</p>
            <Link to="/egen" className="dab mt-6 inline-flex min-h-14 items-center px-8 text-lg font-semibold focus-visible:outline-2 focus-visible:outline-offset-3 focus-visible:outline-ring">{t("own.link")}</Link>
          </div>
        </section>

        <section className="grid items-center gap-x-16 gap-y-7 px-5 pt-16 sm:px-10 sm:pt-24 lg:grid-cols-[1.2fr_1fr]">
          <div>
            <h2 className={heading}>{t("photo.wall")}</h2>
            <p className="mt-5 max-w-[62ch] text-lg leading-relaxed">{t("photo.wallBody")}</p>
            <Pick className="mt-6" />
          </div>
          <Hanging className="flex flex-wrap justify-center gap-8" />
        </section>

        <SkyWall heading={heading} ring={ring} />

        <KitWall heading={heading} ring={ring} />

        <section className="px-5 pt-16 sm:px-10 sm:pt-24">
          <h2 className={heading}>{t("wall.palettes")}</h2>
          <ul className="mt-7 grid grid-cols-2 gap-x-4 gap-y-8 sm:mt-10 sm:grid-cols-3 sm:gap-x-8 lg:grid-cols-6">
            {PALETTES.map((p, i) => (
              <li key={p.id}>
                <Link to={`/kebnekaise?motiv=splatter${i ? `&farg=${p.id}` : ""}`} className={`group block rounded-3xl ${ring}`}>
                  <span style={{ background: p.wall[0] }} className="block overflow-hidden rounded-[2.2rem_1.7rem_2.4rem_1.8rem/1.8rem_2.2rem_1.7rem_2.3rem]"><img src={`/wall/farg-${p.id}.webp${TAKE}`} alt="" width={600} height={600} loading="lazy" className="block h-auto w-full mix-blend-multiply transition-transform duration-700 motion-safe:group-hover:scale-104" /></span>
                  <span className="mt-4 block font-display text-[1.5rem] leading-tight font-medium">{t(`palette.${p.id}`)}</span>
                  <span className="mt-0.5 block text-muted-foreground">{t(`palette.${p.id}.note`)}</span>
                </Link>
              </li>
            ))}
          </ul>
        </section>

        <section className="grid items-center gap-x-16 gap-y-5 px-5 pt-16 sm:px-10 sm:pt-24 lg:grid-cols-[1fr_1.2fr]">
          <h2 className={heading}>{t("wall.own")}</h2>
          <div>
            <p className="max-w-[62ch] text-lg leading-relaxed">{t("wall.ownBody")}</p>
            <Link to={`/kebnekaise?motiv=splatter&nr=${number}`} className="dab mt-6 inline-flex min-h-14 items-center px-8 text-lg font-semibold focus-visible:outline-2 focus-visible:outline-offset-3 focus-visible:outline-ring">{t("wall.ownButton")}</Link>
          </div>
        </section>

        <section className="grid gap-x-16 gap-y-5 px-5 pt-16 sm:px-10 sm:pt-24 lg:grid-cols-[1fr_1.2fr]">
          <h2 className={heading}>{t("made.title")}</h2>
          <div className="max-w-[62ch] text-lg leading-relaxed">
            <p>{t("made.body")}</p>
            <dl className="mt-6 grid gap-x-8 gap-y-3 sm:grid-cols-[auto_1fr]">{(["ground", "ways", "stars"] as const).map((k) => <div key={k} className="contents"><dt className="font-semibold max-sm:-mb-3">{t(`made.${k}`)}</dt><dd className="text-muted-foreground">{t(`made.${k}.from`)}</dd></div>)}</dl>
          </div>
        </section>

        <section className="grid gap-x-16 gap-y-5 px-5 pt-16 sm:px-10 sm:pt-24 lg:grid-cols-[1fr_1.2fr]">
          <h2 className={heading}>{t("ask.title")}</h2>
          <Questions />
        </section>
      </main>
      <footer className="flex flex-wrap items-center justify-between gap-x-10 gap-y-5 px-5 pt-20 pb-[calc(1.75rem+env(safe-area-inset-bottom))] sm:px-10">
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
