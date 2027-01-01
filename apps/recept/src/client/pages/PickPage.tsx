import { useState } from "react";
import { Navigate, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { NOTES, type Recipe, type State } from "@/shared/api";
import { served, servingsBeside } from "@/shared/planning";
import { isDay } from "@/shared/week";
import { addMeal, setNote } from "../api";
import { Finder, rowClass } from "../components/Finder";
import { Back, Page, textButton, Title } from "../components/Page";
import { dayName, inWords, upper } from "../format";
import { t } from "../i18n";
import { act, problem } from "../store";
import { ErrorText } from "../ui";

/** A dish for one day. */
export function PickPage({ state }: { state: State }) {
  const { day } = useParams();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  if (!isDay(day)) return <Navigate to="/veckan" replace />;
  // Back to where the day was asked for: the plan being made, or the week.
  const week = params.get("resten") ? `/planera/resten?v=${params.get("resten")}&antal=${params.get("antal") ?? 1}` : `/veckan?v=${day}`;
  const there = served(day, state.meals, state.recipes);
  const pick = (r: Recipe) => put(() => addMeal({ recipeId: r.id, date: day, servings: servingsBeside(r, day, state) }));
  const put = async (what: () => Promise<unknown>) => {
    setBusy(true);
    setError(null);
    try { await act(what()); navigate(week, { replace: true }); } catch (e) { setError(problem(e)); setBusy(false); }
  };
  return (
    <Page>
      <div><Back to={week} /></div>
      <Title className="mt-2 text-[2rem]">{upper(dayName(day))}</Title>
      <ErrorText>{error}</ErrorText>
      {there.length > 0 && <p className="mt-1 text-muted-foreground text-pretty">{t("week.beside", { dishes: inWords(there.map((x) => x.recipe.title)) })}</p>}
      {!there.length && <div className="flex gap-7">{NOTES.map((kind) => <button key={kind} type="button" disabled={busy} className={textButton} onClick={() => void put(() => setNote(day, kind))}>{t(`note.${kind}`)}</button>)}</div>}
      <Finder state={state} choose={day} row={(r, content) => <button type="button" disabled={busy} onClick={() => void pick(r)} className={rowClass}>{content}</button>} />
    </Page>
  );
}
