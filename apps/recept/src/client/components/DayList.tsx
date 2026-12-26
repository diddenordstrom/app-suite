import type { State } from "@/shared/api";
import { addDays, today } from "@/shared/week";
import { shortWeekday, upper } from "../format";
import { t } from "../i18n";

/** Two weeks of days to choose from, with what is on them already. */
export function DayList({ state, from, busy, not, onPick }: { state: State; from?: string; busy: boolean; not?: string; onPick: (day: string) => void }) {
  const now = today();
  const start = from && from > now ? from : now;
  return (
    <ul>
      {Array.from({ length: 14 }, (_, n) => addDays(start, n)).filter((day) => day !== not).map((day) => {
        const note = state.notes.find((x) => x.date === day);
        const there = [...state.meals.filter((m) => m.date === day).map((m) => state.recipes.find((x) => x.id === m.recipeId)?.title), note && t(`note.${note.kind}`)].filter(Boolean).join(", ");
        return (
          <li key={day} className="border-t border-border">
            <button type="button" disabled={busy} onClick={() => onPick(day)} className="grid min-h-12 w-full grid-cols-[4.5rem_minmax(0,1fr)] items-center text-left focus-visible:outline-2 focus-visible:outline-ring">
              <span className="font-semibold">{shortWeekday(day)} {Number(day.slice(8))}</span>
              <span className="truncate text-muted-foreground">{there || (day === now && upper(t("recipe.today")))}</span>
            </button>
          </li>
        );
      })}
    </ul>
  );
}
