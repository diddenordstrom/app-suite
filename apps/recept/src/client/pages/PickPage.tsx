import { useState } from "react";
import { Navigate, useNavigate, useParams } from "react-router-dom";
import type { Recipe, State } from "@/shared/api";
import { isDay, mondayOf } from "@/shared/week";
import { addMeal } from "../api";
import { Finder, rowClass } from "../components/Finder";
import { Back, Page, Title } from "../components/Page";
import { dayName, upper } from "../format";
import { act, problem } from "../store";
import { ErrorText } from "../ui";

/** A dish for one day. */
export function PickPage({ state }: { state: State }) {
  const { day } = useParams();
  const navigate = useNavigate();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  if (!isDay(day)) return <Navigate to="/veckan" replace />;
  const week = `/veckan?v=${mondayOf(day)}`;
  const pick = async (r: Recipe) => {
    setBusy(true);
    setError(null);
    try { await act(addMeal({ recipeId: r.id, date: day, servings: r.servings })); navigate(week, { replace: true }); } catch (e) { setError(problem(e)); setBusy(false); }
  };
  return (
    <Page>
      <div><Back to={week} /></div>
      <Title className="mt-2 text-[2rem]">{upper(dayName(day))}</Title>
      <ErrorText>{error}</ErrorText>
      <Finder state={state} choose row={(r, content) => <button type="button" disabled={busy} onClick={() => void pick(r)} className={rowClass}>{content}</button>} />
    </Page>
  );
}
