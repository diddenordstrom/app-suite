import { useState } from "react";
import { Navigate, useNavigate, useParams } from "react-router-dom";
import { NOTES, type Recipe, type State } from "@/shared/api";
import { isDay, mondayOf } from "@/shared/week";
import { addMeal, setNote } from "../api";
import { Finder, rowClass } from "../components/Finder";
import { Back, Page, textButton, Title } from "../components/Page";
import { dayName, upper } from "../format";
import { t } from "../i18n";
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
  const pick = (r: Recipe) => put(() => addMeal({ recipeId: r.id, date: day, servings: r.servings }));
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
      {!state.meals.some((m) => m.date === day) && <div className="flex gap-7">{NOTES.map((kind) => <button key={kind} type="button" disabled={busy} className={textButton} onClick={() => void put(() => setNote(day, kind))}>{t(`note.${kind}`)}</button>)}</div>}
      <Finder state={state} choose={day} row={(r, content) => <button type="button" disabled={busy} onClick={() => void pick(r)} className={rowClass}>{content}</button>} />
    </Page>
  );
}
