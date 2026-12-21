import type { ReactNode } from "react";
import { appUrl } from "@/shared/apps";
import { t as ft } from "@fartlek/client/i18n";
import { t } from "../../i18n";
import { ButtonLink } from "../ButtonLink";
import { ArrowUpRight } from "../icons";

/** Fartlek's open calculators (/tools in the app): one card per calculator, each a link straight to it. */
const TOOLS: { path: string; title: () => string; text: () => string; icon: ReactNode }[] = [
  {
    path: "/tools/pace",
    title: () => ft("tools.pace"),
    text: () => t("fartlek.landing.tools.pace"),
    icon: <path d="M12 21a8 8 0 1 0 0-16 8 8 0 0 0 0 16ZM12 13l3.5-3.5M10 3h4" />,
  },
  {
    path: "/tools/fuel",
    title: () => ft("tools.fuel"),
    text: () => t("fartlek.landing.tools.fuel"),
    icon: <path d="M9 3h6M10 3v3.5L6.5 13a5.5 5.5 0 1 0 11 0L14 6.5V3" />,
  },
  {
    path: "/tools/race",
    title: () => ft("tools.race"),
    text: () => t("fartlek.landing.tools.race"),
    icon: <path d="M4 19l5-6 4 3 7-9" />,
  },
];

export function Tools() {
  return (
    <section id="raknare" aria-labelledby="fartlek-tools-title" className="mx-auto max-w-[1120px] scroll-mt-6 px-6 pt-[88px]">
      <div className="grid items-center gap-8 md:grid-cols-[minmax(0,2fr)_minmax(0,3fr)] md:gap-12">
        <div className="flex max-w-[480px] flex-col gap-3">
          <h2 id="fartlek-tools-title" className="text-[2rem] leading-tight font-extrabold">{t("fartlek.landing.tools.title")}</h2>
          <p className="text-lg leading-relaxed text-muted-foreground">{t("fartlek.landing.tools.text")}</p>
          <ButtonLink variant="outline" href={`${appUrl("fartlek")}/tools`} className="mt-1 self-start">
            {t("fartlek.landing.tools.all")}
            <ArrowUpRight className="size-4" />
          </ButtonLink>
        </div>
        <ul className="grid gap-4">
          {TOOLS.map((tool) => (
            <li key={tool.path}>
              <a href={`${appUrl("fartlek")}${tool.path}`} className="group flex items-start gap-4 rounded-2xl border border-border bg-card p-5 transition hover:border-primary/40 hover:bg-accent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring">
                <span className="grid size-12 shrink-0 place-items-center rounded-[14px] bg-accent text-primary">
                  <svg viewBox="0 0 24 24" className="size-6" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden>{tool.icon}</svg>
                </span>
                <span className="min-w-0 flex-1">
                  <span className="flex items-center gap-2 text-[17px] font-extrabold">{tool.title()}<ArrowUpRight className="size-4 text-muted-foreground transition group-hover:text-primary" /></span>
                  <span className="mt-1 block text-[15px] leading-normal text-muted-foreground">{tool.text()}</span>
                </span>
              </a>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
