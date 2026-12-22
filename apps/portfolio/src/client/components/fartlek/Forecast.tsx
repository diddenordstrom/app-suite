import forecast from "../../fartlek-demo/recording/forecast.json";
import { t, type MsgKey } from "../../i18n";
import { cn } from "../../ui";
import { COLUMN, FORMULAS_PATH } from "./LandingLayout";
import { H2, Lead, TextLink } from "./text";

const clock = (s: number) => `${Math.floor(s / 3600)}:${String(Math.floor((s % 3600) / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;

/** The demo runner's marathon by each of Fartlek's three models. From the recording, so it says what the screens say. */
export function Forecast() {
  return (
    <section aria-labelledby="fartlek-forecast-title" className="wr-dark mt-18 bg-band text-foreground md:mt-36">
      <div className={`${COLUMN} flex flex-col gap-10 py-18 md:gap-12 md:py-28`}>
        <div className="grid items-end gap-6 md:grid-cols-2 md:gap-16">
          <H2 id="fartlek-forecast-title">{t("fartlek.landing.forecast.title")}</H2>
          <Lead className="text-foreground/80">{t("fartlek.landing.forecast.text")}</Lead>
        </div>
        <ul className="grid gap-4 md:grid-cols-3">
          {forecast.estimates.map(({ model, seconds }) => (
            <li key={model} className={cn("flex flex-col gap-2 rounded-card px-7 py-6.5", seconds === forecast.seconds ? "bg-accent" : "bg-card")}>
              <span className={cn("text-[clamp(2.25rem,4vw,3.125rem)] leading-tight font-[650] tracking-[-0.035em] tabular-nums", seconds !== forecast.seconds && "text-foreground/80")}>{clock(seconds)}</span>
              <span className="text-[17px] leading-snug text-foreground/80">{t(`fartlek.landing.forecast.${model}` as MsgKey)}</span>
            </li>
          ))}
        </ul>
        <div className="flex flex-wrap items-center justify-between gap-x-10 gap-y-3">
          <p className="font-display text-[26px] leading-tight text-signature-foreground italic">{t("fartlek.landing.forecast.line", { time: clock(forecast.seconds), goal: clock(forecast.goalSeconds), weeks: forecast.weeksLeft })}</p>
          <TextLink href={FORMULAS_PATH}>{t("fartlek.landing.nav.formulas")}</TextLink>
        </div>
      </div>
    </section>
  );
}
