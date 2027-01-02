import { useState } from "react";
import { Link } from "react-router-dom";
import type { State } from "@/shared/api";
import { closeIntro } from "../api";
import { t } from "../i18n";
import { act, problem } from "../store";
import { ErrorText } from "../ui";
import { outlineButton, panel } from "./Page";

/** Nothing planned yet, and nobody has closed the note. Not for a guest, who comes to a household that is up and running. */
export const isNew = (s: State): boolean => !s.rights.guest && !s.prefs.introDone && !s.meals.length && !s.periods.length;

/** What there is to know, with the way to what has to be turned on. Nothing here has to be chosen. */
export function HowItWorks({ state }: { state: State }) {
  const parts = [
    { name: t("intro.plan"), text: t("intro.planText"), to: "/planera", go: t("intro.planGo") },
    { name: t("diet.title"), text: t("intro.dietText"), to: "/installningar#kost", go: t("intro.dietGo") },
    { name: t("intro.shop"), text: t(state.ica === "off" ? "intro.shopText" : "intro.shopIca"), ...(state.ica === "possible" && { to: "/installningar#ica", go: t("intro.icaGo") }) },
    { name: t("intro.remind"), text: t("intro.remindText"), to: "/installningar#frysen", go: t("intro.remindGo") },
  ];
  return (
    <dl>
      {parts.map((p) => (
        <div key={p.name} className="border-t border-border py-2.5 first:border-t-0">
          <dt className="font-semibold">{p.name}</dt>
          <dd className="text-[0.95rem] text-muted-foreground text-pretty">{p.text} {p.to && <Link to={p.to} className="font-semibold whitespace-nowrap text-signature focus-visible:outline-2 focus-visible:outline-ring">{p.go}</Link>}</dd>
        </div>
      ))}
    </dl>
  );
}

/** Above the recipes the first time, until it is closed or something is planned. */
export function Intro({ state }: { state: State }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  if (!isNew(state)) return null;
  const close = async () => { setBusy(true); setError(null); try { await act(closeIntro()); } catch (e) { setError(problem(e)); } setBusy(false); };
  return (
    <section aria-label={t("intro.title")} className={`${panel} mt-4`}>
      <h2 className="text-[1.06rem] font-bold">{t("intro.title")}</h2>
      <HowItWorks state={state} />
      <button type="button" disabled={busy} className={`${outlineButton} mt-1.5`} onClick={() => void close()}>{t("intro.close")}</button>
      <ErrorText>{error}</ErrorText>
    </section>
  );
}
