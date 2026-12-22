import type { ScreenId } from "../../fartlek-demo/screens";
import { t } from "../../i18n";
import { Browser, Phone } from "./Device";
import { COLUMN } from "./LandingLayout";
import { CROP, H2, Lead } from "./text";

const intro = "flex flex-col items-center gap-4.5 text-center";

/** It is a website: the same plan on a computer and on a phone. */
export function Web() {
  return (
    <section aria-labelledby="fartlek-web-title" className={`${COLUMN} flex flex-col gap-10 pt-18 md:gap-14 md:pt-32`}>
      <div className={intro}>
        <H2 id="fartlek-web-title">{t("fartlek.landing.web.title")}</H2>
        <Lead className="max-w-[600px] text-balance">{t("fartlek.landing.web.text")}</Lead>
      </div>
      {/* On a phone the window runs off the edge, so the plan in it can be read. */}
      <div className="relative max-md:w-[150%] md:pr-[14.5%] md:pb-14">
        <Browser screen="month" path="/plan" width={1280} height={800} />
        <Phone screen="week" className="absolute right-0 bottom-0 hidden w-[21.5%] md:block" />
      </div>
    </section>
  );
}

const STEPS = ["race", "blocks", "today"] as const satisfies readonly ScreenId[];

/** Three steps from a race to today's session; side by side, or swiped through on a phone. */
export function Steps() {
  return (
    <section aria-labelledby="fartlek-steps-title" className={`${COLUMN} flex flex-col gap-10 pt-18 md:gap-16 md:pt-34`}>
      <div className={intro}>
        <H2 id="fartlek-steps-title">{t("fartlek.landing.steps.title")}</H2>
        <Lead className="max-w-[600px] text-balance">{t("fartlek.landing.steps.text")}</Lead>
      </div>
      <ol className="flex gap-5 max-md:-mx-6 max-md:snap-x max-md:snap-mandatory max-md:[scrollbar-width:none] max-md:overflow-x-auto max-md:px-12 md:justify-between">
        {STEPS.map((id, i) => (
          <li key={id} className="flex w-[286px] shrink-0 snap-center flex-col items-center gap-7 text-center md:w-auto md:min-w-0 md:flex-1">
            <div className={`w-full max-w-[290px] ${CROP}`}><Phone screen={id} /></div>
            <div className="flex max-w-[310px] flex-col gap-2">
              <h3 className="text-[23px] leading-tight font-[650] tracking-tight">{i + 1}. {t(`fartlek.landing.steps.${id}.title`)}</h3>
              <Lead className="text-[17px] text-balance">{t(`fartlek.landing.steps.${id}.text`)}</Lead>
            </div>
          </li>
        ))}
      </ol>
    </section>
  );
}

/** Suggestions can be turned down, and doing nothing changes nothing. */
export function Choice() {
  return (
    <section aria-labelledby="fartlek-choice-title" className={`${COLUMN} flex flex-col items-center gap-12 pt-18 md:flex-row md:justify-between md:gap-22 md:pt-32`}>
      <div className="flex flex-col gap-5.5 md:max-w-[640px]">
        <H2 id="fartlek-choice-title">{t("fartlek.landing.choice.title")}</H2>
        <Lead>{t("fartlek.landing.choice.text")}</Lead>
        <Lead className="font-semibold text-foreground">{t("fartlek.landing.choice.promise")}</Lead>
      </div>
      <div className={`w-[308px] shrink-0 ${CROP}`}><Phone screen="spice" /></div>
    </section>
  );
}
