import { t } from "../../i18n";
import { Features } from "./Features";
import { Forecast } from "./Forecast";
import { Formulas } from "./Formulas";
import { Calculators, CtaBand, Faq, Reviews } from "./LandingClosing";
import { LandingHero } from "./LandingHero";
import { LandingLayout } from "./LandingLayout";
import { Research } from "./Research";
import { Choice, Steps, Web } from "./Showcase";

/** Fartlek's landing page at /fartlek (docs/decisions/fartlek-landing-page.md). */
export function FartlekPage() {
  return (
    <LandingLayout title={t("fartlek.landing.meta.title")}>
      <LandingHero />
      <Web />
      <Steps />
      <Features />
      <Forecast />
      <Choice />
      <Calculators />
      <Reviews />
      <Faq />
      <CtaBand />
    </LandingLayout>
  );
}

/** Every formula and the studies behind them, at /fartlek/formler. */
export function FormulasPage() {
  return (
    <LandingLayout title={t("fartlek.landing.meta.formulas")}>
      <div className="pb-22">
        <Formulas />
        <Research />
      </div>
    </LandingLayout>
  );
}
