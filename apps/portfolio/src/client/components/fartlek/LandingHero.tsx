import { t } from "../../i18n";
import { cn } from "../../ui";
import { Phone } from "./Device";
import { COLUMN, DemoButton } from "./LandingLayout";
import { Lead } from "./text";

/** Today's session, 3×2 km at threshold, drawn as Fartlek draws one: [share of the width, hard]. */
const PROFILE: [number, boolean][] = [[12, false], [6, true], [2, false], [6, true], [2, false], [6, true], [12, false]];

/** One slogan, one line, one button, and the app in three phones. Dark in both themes: Fartlek at its best. */
export function LandingHero() {
  return (
    <section aria-labelledby="fartlek-hero-title" className="wr-dark relative overflow-hidden bg-background text-foreground">
      <div className={`${COLUMN} flex flex-col items-center gap-7 pt-14 text-center md:pt-18`}>
        <h1 id="fartlek-hero-title" className="text-[clamp(2.75rem,7vw,5.5rem)] leading-none font-[650] tracking-[-0.045em] text-balance">
          <span className="block">{t("fartlek.landing.hero.title1")}</span>{" "}
          <span className="block">{t("fartlek.landing.hero.title2")}</span>
        </h1>
        <Lead className="max-w-[600px] text-[21px] text-balance text-foreground/80">{t("fartlek.landing.hero.lead")}</Lead>
        <DemoButton className="min-h-13 px-6.5 text-[17px]" />
      </div>
      <div className="relative">
        <div aria-hidden className="absolute inset-x-0 bottom-0 flex items-end gap-1.5">
          {PROFILE.map(([share, hard], i) => <div key={i} style={{ flexGrow: share }} className={cn("basis-0 rounded-t-xl", hard ? "h-16 bg-signature" : "h-[22px] bg-seq-2/70")} />)}
        </div>
        <div className="relative flex items-center justify-center gap-6 pt-16 pb-28 md:pt-18">
          <Phone screen="week" dark className="hidden w-[258px] brightness-[0.72] md:block" />
          <Phone screen="today" dark className="w-[312px]" />
          <Phone screen="progress" dark className="hidden w-[258px] brightness-[0.72] md:block" />
        </div>
      </div>
    </section>
  );
}
