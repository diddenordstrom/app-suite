import { Field, Input, SegmentedControl, Textarea } from "./ui";
import { useFmt } from "./prefs";
import { lang, t, tm, tn } from "./i18n";
import { courseText, courseTotals, parseCourse, totalsCourse } from "@/shared/swimrun";
import type { Course, Msg } from "@/shared/types";

/*
 * A swimrun's legs as the runner gives them (docs/decisions/fartlek-swimrun.md), the same for a session and a race:
 * leg by leg as text, or only the total run and swim. Both may be left empty.
 */

export interface CourseDraft { mode: "legs" | "totals"; text: string; run: string; swim: string }

export const emptyCourse: CourseDraft = { mode: "legs", text: "", run: "", swim: "" };

export function courseDraft(c: Course | null | undefined, fmt: ReturnType<typeof useFmt>): CourseDraft {
  if (!c) return emptyCourse;
  const sums = courseTotals(c);
  return c.totals
    ? { mode: "totals", text: "", run: sums.runM ? String(fmt.distNum(sums.runM / 1000)) : "", swim: sums.swimM ? String(sums.swimM) : "" }
    : { ...emptyCourse, text: courseText(c, fmt.units, lang === "sv" ? "sv" : "en") };
}

/** A total as a number; NaN when something was written that isn't one. */
const amount = (s: string) => (s.trim() ? Number(s.replace(/\s/g, "").replace(",", ".")) : 0);

export function courseOf(d: CourseDraft, fmt: ReturnType<typeof useFmt>): { course: Course | null; errors: Msg[] } {
  if (d.mode === "legs") return d.text.trim() ? parseCourse(d.text, fmt.units) : { course: null, errors: [] };
  const run = amount(d.run), swim = amount(d.swim);
  const bad = [[run, d.run], [swim, d.swim]].filter(([n]) => !(Number(n) >= 0 && Number(n) <= 200_000)).map(([, text]) => ({ key: "swimrun.err.total", params: { text: String(text) } }));
  return bad.length ? { course: null, errors: bad } : { course: totalsCourse(run ? fmt.fromUser(run) * 1000 : 0, swim), errors: [] };
}

/** "10 km löpning · 2 000 m sim" */
export function courseSumText(c: Course | null | undefined, fmt: ReturnType<typeof useFmt>): string {
  const sums = courseTotals(c);
  return [
    sums.runM ? t("swimrun.sum.run", { d: fmt.dist(sums.runM / 1000, Number.isInteger(fmt.distNum(sums.runM / 1000)) ? 0 : 1) }) : null,
    sums.swimM ? t("swimrun.sum.swim", { d: fmt.metres(sums.swimM) }) : null,
  ].filter(Boolean).join(" · ");
}

export function CourseFields({ draft: d, onChange }: { draft: CourseDraft; onChange: (d: CourseDraft) => void }) {
  const fmt = useFmt();
  const { course, errors } = courseOf(d, fmt);
  const set = (x: Partial<CourseDraft>) => onChange({ ...d, ...x });
  // Going between the two ways keeps what was written where it can be said both ways.
  const mode = (next: CourseDraft["mode"]) => {
    if (next === d.mode) return;
    const sums = courseTotals(course);
    if (next === "totals") set({ mode: next, ...(course ? { run: sums.runM ? String(fmt.distNum(sums.runM / 1000)) : "", swim: sums.swimM ? String(sums.swimM) : "" } : {}) });
    else set({ mode: next });
  };
  const sum = course && !course.totals ? [courseSumText(course, fmt), tn("swimrun.sum.legs", courseTotals(course).legs)].join(" · ") : null;
  return (
    <div className="space-y-2">
      <SegmentedControl<CourseDraft["mode"]> id="course-mode" className="[&>button]:min-h-11" aria-label={t("swimrun.mode")} value={d.mode} onChange={mode}
        options={(["legs", "totals"] as const).map((m) => ({ value: m, label: t(`swimrun.mode.${m}`) }))} />
      {d.mode === "legs" ? (
        <Field label={t("swimrun.legs")} hint={t("swimrun.legsHint")}>
          <Textarea rows={2} value={d.text} onChange={(e) => set({ text: e.target.value })} placeholder={t("swimrun.legsPlaceholder")} />
        </Field>
      ) : (
        <div className="grid grid-cols-2 gap-3">
          <Field label={t("swimrun.run", { unit: fmt.unit })}><Input inputMode="decimal" value={d.run} onChange={(e) => set({ run: e.target.value })} /></Field>
          <Field label={t("swimrun.swim")}><Input inputMode="numeric" value={d.swim} onChange={(e) => set({ swim: e.target.value })} /></Field>
        </div>
      )}
      <div role="status" className="text-sm">
        {errors.map((e, i) => <p key={i} className="text-danger">{tm(e)}</p>)}
        {sum && <p className="font-medium tabular-nums">{sum}</p>}
      </div>
    </div>
  );
}
