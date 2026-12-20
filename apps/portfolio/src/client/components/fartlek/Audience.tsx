import type { ComponentType } from "react";
import { t } from "../../i18n";
import { AUDIENCE } from "./content";
import { Bulb, Calendar, Flag, Trend } from "./icons";

const ICONS: Record<(typeof AUDIENCE)[number], ComponentType<{ className?: string }>> = {
  race: Flag,
  why: Bulb,
  plan: Calendar,
  long: Trend,
};

/** "Who is Fartlek for?": four cards, two by two on wide screens and a list on phones, then who it isn't for. */
export function Audience() {
  return (
    <section id="for-vem" aria-labelledby="fartlek-audience-title" className="mx-auto max-w-[1120px] scroll-mt-6 px-6 pt-[88px]">
      <div className="flex max-w-[640px] flex-col gap-3">
        <h2 id="fartlek-audience-title" className="text-[2rem] leading-tight font-extrabold md:text-[2.5rem]">{t("fartlek.landing.audience.title")}</h2>
        <p className="text-lg leading-relaxed">{t("fartlek.landing.audience.lead")}</p>
      </div>
      <ul className="mt-8 grid gap-4 md:grid-cols-2">
        {AUDIENCE.map((a) => {
          const Icon = ICONS[a];
          return (
            <li key={a} className="flex gap-4 rounded-card bg-card p-6 shadow-card">
              <span className="inline-flex size-11 shrink-0 items-center justify-center rounded-full bg-sg-soft text-sg-fg">
                <Icon className="size-5" />
              </span>
              <div className="flex flex-col gap-1.5">
                <h3 className="text-[17px] font-extrabold">{t(`fartlek.landing.audience.${a}.title`)}</h3>
                <p className="text-[15px] leading-normal text-muted-foreground">{t(`fartlek.landing.audience.${a}.text`)}</p>
              </div>
            </li>
          );
        })}
      </ul>
      <p className="mt-6 max-w-[640px] text-sm leading-normal text-muted-foreground">{t("fartlek.landing.audience.not")}</p>
    </section>
  );
}
