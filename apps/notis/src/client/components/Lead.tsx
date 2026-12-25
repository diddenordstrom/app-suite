import { Link } from "react-router-dom";
import { snoozeUntil, type Suggestion } from "@/shared/people";
import { agoLabel, inDaysLabel } from "../format";
import { t } from "../i18n";
import { offerUndo, savePerson } from "../store";
import { textButton } from "./Page";

export const personPath = (tag: string) => `/folk/${encodeURIComponent(tag.slice(1))}`;

export function headline(s: Suggestion): string {
  if (s.reason === "birthday") return s.days ? t("lead.birthdaySoon", { name: s.name, when: inDaysLabel(s.days) }) : t("lead.birthday", { name: s.name });
  if (s.reason === "day") return t("lead.day", { name: s.name, label: s.day!.years ? t("lead.years", { label: s.day!.label, n: s.day!.years }) : s.day!.label, when: s.days ? inDaysLabel(s.days) : t("ago.today") });
  return t(s.reason === "thread" ? "lead.thread" : "lead.time", { name: s.name });
}
export function snooze(s: Suggestion, before: number | null = null) {
  void savePerson(s.tag, { snoozedUntil: snoozeUntil(s, Date.now()) });
  offerUndo(t("lead.snoozed", { name: s.name }), () => void savePerson(s.tag, { snoozedUntil: before }));
}

/** What there is to say, in the user's own words. */
export function Topics({ s }: { s: Suggestion }) {
  const dated = s.reason === "birthday" || s.reason === "day";
  if (dated && s.gifts.length) return <Quotes label={t("lead.gifts")} lines={s.gifts.slice(0, 3)} />;
  if (s.topics.length) return <Quotes label={t(s.reason === "thread" ? "lead.said" : "lead.last")} lines={s.topics} />;
  return s.days === null || dated ? null : <p className="mt-2 text-base text-muted-foreground">{t("lead.ago", { ago: agoLabel(s.days) })}</p>;
}
const Quotes = ({ label, lines }: { label: string; lines: string[] }) => (
  <div className="mt-2"><p className="text-sm text-muted-foreground">{label}</p>
    <ul className="mt-0.5 font-display text-lg leading-7">{lines.map((l) => <li key={l}>“{l}”</li>)}</ul></div>
);

/** The heap's lead story: one person to get in touch with, never a list of them. */
export function Lead({ s }: { s: Suggestion }) {
  return (
    <section aria-label={t("lead.label")} className="border-b border-foreground pt-5 pb-2">
      <h2 className="font-display text-3xl font-medium tracking-tight text-balance"><Link to={personPath(s.tag)} className="focus-visible:outline-2 focus-visible:outline-ring">{headline(s)}</Link></h2>
      <Topics s={s} />
      <div className="mt-1 flex gap-7">
        <Link to={personPath(s.tag)} className={textButton}>{t("lead.open", { name: s.name })}</Link>
        <button type="button" className="min-h-11 text-base text-muted-foreground focus-visible:outline-2 focus-visible:outline-ring" onClick={() => snooze(s)}>{t("lead.notNow")}</button>
      </div>
    </section>
  );
}
