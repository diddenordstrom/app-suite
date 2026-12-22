import { t } from "../../i18n";
import { ButtonLink } from "../ButtonLink";
import { FAQ } from "./content";
import { Phone } from "./Device";
import { Plus } from "./icons";
import { COLUMN, DemoButton, TOOLS_URL } from "./LandingLayout";
import { H2, Lead } from "./text";

/** The open calculators: something to use at once, without an account. */
export function Calculators() {
  return (
    <section aria-labelledby="fartlek-tools-title" className={`${COLUMN} pt-18 md:pt-34`}>
      <div className="flex items-center justify-between gap-14 overflow-hidden rounded-[36px] bg-accent p-8 md:p-16 md:pb-0">
        <div className="flex max-w-[440px] flex-col items-start gap-5 md:pb-14">
          <H2 id="fartlek-tools-title">{t("fartlek.landing.tools.title")}</H2>
          <Lead className="text-accent-foreground">{t("fartlek.landing.tools.text")}</Lead>
          <ButtonLink href={TOOLS_URL} className="min-h-13 rounded-full px-6.5 text-[17px] font-semibold">{t("fartlek.landing.tools.open")}</ButtonLink>
        </div>
        <div className="hidden h-[430px] md:flex">
          <Phone screen="pace" className="mt-12 hidden w-[236px] lg:block" />
          <Phone screen="fuel" className="relative w-[256px] lg:-ml-9" />
        </div>
      </div>
    </section>
  );
}

const REVIEWS = ["built", "genius", "request", "support", "anon"] as const;

/** A joke: every review is by the one person who builds Fartlek, and the note under them says so. Keep the note. */
export function Reviews() {
  return (
    <section aria-labelledby="fartlek-reviews-title" className={`${COLUMN} flex flex-col gap-8 pt-18 md:gap-11 md:pt-32`}>
      <H2 id="fartlek-reviews-title">{t("fartlek.landing.review.title")}</H2>
      <ul className="grid gap-4 md:grid-cols-2">
        {REVIEWS.map((id) => (
          <li key={id} className="md:last:odd:col-span-2">
            <figure className="flex h-full flex-col justify-between gap-5 rounded-[24px] border border-border bg-card p-6 md:p-8">
              <blockquote className="font-display text-[24px] leading-snug text-balance md:text-[27px]">{t(`fartlek.landing.review.${id}.text`)}</blockquote>
              <figcaption className="text-[17px] text-muted-foreground">{t(`fartlek.landing.review.${id}.by`)}</figcaption>
            </figure>
          </li>
        ))}
      </ul>
      <p className="max-w-[640px] text-sm leading-relaxed text-pretty text-muted-foreground">{t("fartlek.landing.review.note")}</p>
    </section>
  );
}

export function Faq() {
  return (
    <section aria-labelledby="fartlek-faq-title" className={`${COLUMN} grid gap-8 py-18 md:grid-cols-[minmax(0,1fr)_minmax(0,2fr)] md:gap-18 md:py-32`}>
      <H2 id="fartlek-faq-title">{t("fartlek.landing.faq.title")}</H2>
      <div>
        {FAQ.map((q) => (
          <details key={q} className="group border-b border-border">
            <summary className="flex cursor-pointer list-none items-center justify-between gap-5 rounded-lg py-5.5 text-xl font-semibold tracking-tight focus-visible:outline-2 focus-visible:outline-ring [&::-webkit-details-marker]:hidden">
              {t(`fartlek.landing.faq.${q}.q`)}
              <Plus className="size-5 flex-none text-primary transition group-open:rotate-45 motion-reduce:transition-none" />
            </summary>
            <p className="pr-10 pb-6 text-lg leading-[1.55] text-muted-foreground">{t(`fartlek.landing.faq.${q}.a`)}</p>
          </details>
        ))}
      </div>
    </section>
  );
}

export function CtaBand() {
  return (
    <section aria-labelledby="fartlek-cta-title" className="wr-dark overflow-hidden bg-band text-foreground">
      <div className={`${COLUMN} flex items-center justify-between gap-14 pt-18 md:pt-26`}>
        <div className="flex flex-col items-start gap-5.5 pb-18 md:pb-22">
          <H2 id="fartlek-cta-title">{t("fartlek.landing.cta.title")}</H2>
          <Lead className="max-w-[440px] text-foreground/80">{t("fartlek.landing.cta.text")}</Lead>
          <DemoButton className="min-h-13 px-6.5 text-[17px]" />
        </div>
        <div className="hidden h-[470px] pt-2.5 md:flex">
          <Phone screen="reps" dark className="mt-14 hidden w-[236px] lg:block" />
          <Phone screen="race" dark className="relative w-[262px] lg:-ml-11" />
        </div>
      </div>
    </section>
  );
}
