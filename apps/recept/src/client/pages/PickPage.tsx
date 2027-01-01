import { useState } from "react";
import { Link, Navigate, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { NOTES, type State } from "@/shared/api";
import { courseOf, served, servingsBeside } from "@/shared/planning";
import { isDay } from "@/shared/week";
import { setNote } from "../api";
import { Finder, rowClass } from "../components/Finder";
import { Back, Page, textButton, Title } from "../components/Page";
import { dayName, inWords, upper } from "../format";
import { t } from "../i18n";
import { act, problem } from "../store";
import type { Picking } from "./RecipePage";
import { ErrorText } from "../ui";

/** A dish for one day. Each opens as a recipe, and is put on the day from there. */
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
      {/* With a main course there already, it is mostly a starter or a dessert that is wanted. */}
      <Finder state={state} choose={{ day, sides: there.some((x) => courseOf(x.meal, x.recipe) === "main") }} row={(r, content) => <Link to={`/recept/${r.id}?dag=${day}&port=${servingsBeside(r, day, state)}`} state={{ week } satisfies Picking} className={rowClass}>{content}</Link>} />
    </Page>
  );
}
