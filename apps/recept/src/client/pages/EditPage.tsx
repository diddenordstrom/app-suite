import { useRef, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { ingredientLine, ingredientLines, isForeign, orLine, parseIngredient, parseIngredients, parseOr, toMetric } from "@/shared/amounts";
import { DIFFICULTIES, type Difficulty, type Draft, type Ingredient, MAX_SERVINGS, MAX_TAGS, MAX_TITLE, type Recipe, type RecipeInput, type State } from "@/shared/api";
import { canEdit, canRemove, countTags } from "@/shared/recipes";
import { FIRST_TAGS, parseTag, QUICK, QUICK_MINUTES, STEERS, tagsInTitle } from "@/shared/tags";
import { addRecipe, ApiError, pictureUrl, readLink, removePicture, removeRecipe, savePicture, saveRecipe } from "../api";
import { Back, field, inkButton, Page, textButton, Title, tray, trayPiece } from "../components/Page";
import { useAutosave } from "../components/useAutosave";
import { inOrder, TagButton } from "../components/Tags";
import { t } from "../i18n";
import { shrink } from "../picture";
import { act, problem } from "../store";
import { cn, Dialog, DialogActions, ErrorText, Spinner } from "../ui";

export function EditPage({ state }: { state: State }) {
  const { id } = useParams();
  const recipe = state.recipes.find((r) => r.id === Number(id));
  if (id && !recipe) return <Page className="gap-4"><div><Back to="/recept" /></div><p className="mt-8 font-display text-xl">{t("recipe.missing")}</p></Page>;
  if (recipe && !canEdit(recipe, state.rights)) return <Page className="gap-4"><div><Back to={`/recept/${recipe.id}`} /></div><p className="mt-8 font-display text-xl text-pretty">{t("edit.notYours")}</p></Page>;
  return <Editor key={id ?? "ny"} recipe={recipe} state={state} />;
}

const Label = ({ text, children, className }: { text: string; children: React.ReactNode; className?: string }) => <label className={cn("block", className)}><span className="text-sm text-muted-foreground">{text}</span>{children}</label>;
const lines = (s: string) => s.split("\n").map((l) => l.trim()).filter(Boolean);

function Editor({ recipe, state }: { recipe?: Recipe; state: State }) {
  const navigate = useNavigate();
  const [from, setFrom] = useState<RecipeInput | undefined>(recipe);
  const [title, setTitle] = useState(recipe?.title ?? "");
  const [minutes, setMinutes] = useState(recipe?.minutes ? String(recipe.minutes) : "");
  const [difficulty, setDifficulty] = useState<Difficulty | null>(recipe?.difficulty ?? null);
  const [servings, setServings] = useState(String(recipe?.servings ?? 4));
  const [tags, setTags] = useState(recipe?.tags ?? []);
  const [ingredients, setIngredients] = useState(recipe?.ingredients.flatMap(ingredientLines).join("\n") ?? "");
  const [steps, setSteps] = useState(recipe?.steps.join("\n") ?? "");
  const [source, setSource] = useState(recipe?.source ?? "");
  const [imageUrl, setImageUrl] = useState<string | null>(null);
  const [picture, setPicture] = useState<{ data: Blob; url: string } | "none" | null>(null);
  const [link, setLink] = useState("");
  const [linkSaid, setLinkSaid] = useState<string | null>(null);
  const [newTag, setNewTag] = useState("");
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState<"link" | "save" | null>(null);
  const [error, setError] = useState<string | null>(null);
  /** A new recipe is saved but its picture is not: the next try must not save it a second time. */
  const saved = useRef<number | null>(null);

  const known = [...new Set([...FIRST_TAGS, ...countTags(state.recipes).map((x) => x.tag), ...tags])].filter((x) => !STEERS.includes(x) && (x !== QUICK || !minutes)).sort(inOrder);
  const choices = (some: string[]) => <div className="-mx-2.5 flex flex-wrap gap-x-1">{some.map((tag) => <TagButton key={tag} tag={tag} on={tags.includes(tag)} onClick={() => setTags(tags.includes(tag) ? tags.filter((x) => x !== tag) : atMost([...tags, tag]))} />)}</div>;

  /** A line that was not touched is the same ingredient as before, with the step it belongs to. */
  function read(): Ingredient[] {
    const before = new Map(from?.ingredients.map((i) => [ingredientLine(i), { ...i, or: undefined }]));
    const others = new Map(from?.ingredients.flatMap((i) => (i.or ? [[orLine(i.or), i.or] as const] : [])));
    const byName = new Map(from?.ingredients.map((i) => [i.name, i.step]));
    return parseIngredients(lines(ingredients), (l) => before.get(l) ?? parseIngredient(l), (l) => others.get(l) ?? parseOr(l)).map((i) => ({ ...i, step: i.step ?? byName.get(i.name) ?? null }));
  }
  const foreign = read().some((i) => isForeign(i) || (i.or && isForeign(i.or)));
  /** Only the lines it is about; the others stay as they were typed. */
  const convert = () => setIngredients(ingredients.split("\n").map((l) => { const or = parseOr(l); if (or) return isForeign(or) ? orLine(toMetric(or)) : l; const i = parseIngredient(l); return i && isForeign(i) ? ingredientLine(toMetric(i)) : l; }).join("\n"));

  function fill(d: Draft) {
    setFrom(d); setTitle(d.title); setMinutes(d.minutes ? String(d.minutes) : ""); setDifficulty(d.difficulty); setServings(String(d.servings)); setTags(d.tags);
    setIngredients(d.ingredients.flatMap(ingredientLines).join("\n")); setSteps(d.steps.join("\n")); setSource(d.source); setImageUrl(d.imageUrl);
  }
  const fetchLink = async () => {
    setBusy("link"); setLinkSaid(null);
    const url = /^https?:\/\//i.test(link.trim()) ? link.trim() : `https://${link.trim()}`;
    try { fill(await readLink(url)); setLinkSaid(t("edit.linkDone")); } catch (e) {
      const known = e instanceof ApiError && (e.status === 424 || e.status === 400);
      setLinkSaid(!known ? problem(e) : e.message === "no recipe" ? t("edit.linkNone") : t("edit.linkFailed"));
    }
    setBusy(null);
  };
  /** None that is there goes to make room: together with everyone's, the household's own can be more than one may add. */
  const atMost = (next: string[]) => next.slice(0, Math.max(MAX_TAGS, tags.length));
  /** Tags the title gave while it was typed, which go again if the word does. One taken off by hand stays off. */
  const given = useRef<string[]>([]);
  const rename = (next: string) => {
    const own = countTags(state.recipes).map((x) => x.tag), was = tagsInTitle(title, own), is = tagsInTitle(next, own);
    const come = is.filter((x) => !was.includes(x) && !tags.includes(x)), go = given.current.filter((x) => !is.includes(x));
    given.current = [...given.current.filter((x) => !go.includes(x)), ...come];
    setTitle(next);
    if (come.length || go.length) setTags(atMost([...tags.filter((x) => !go.includes(x)), ...come]));
  };
  const addTag = () => {
    const tag = parseTag(newTag);
    if (!tag) return setError(t("edit.badTag"));
    setError(null); setNewTag("");
    if (!tags.includes(tag)) setTags(atMost([...tags, tag]));
  };
  const choose = async (file: File | undefined) => {
    if (!file) return;
    setError(null);
    try { const data = await shrink(file); await putPicture({ data, url: URL.createObjectURL(data) }); } catch { setError(t("edit.badPicture")); }
  };

  const nextSteps = lines(steps);
  // The steps an ingredient points at may have moved or gone.
  const place = (i: Ingredient): Ingredient => {
    if (i.step === null) return i;
    const same = nextSteps.indexOf(from?.steps[i.step] ?? "");
    return { ...i, step: same >= 0 ? same : nextSteps.length === from?.steps.length ? i.step : null };
  };
  const input: RecipeInput = {
    title: title.trim(), minutes: Number(minutes) || null, difficulty, servings: Number(servings) || 4, tags, ingredients: read().map(place), steps: nextSteps, source: source.trim(),
    sourceUrl: source.trim() ? from?.sourceUrl ?? null : null,
  };
  const tell = (e: unknown) => setError(e instanceof ApiError && e.status === 400 ? e.message : problem(e));

  // A recipe that is there is saved as it is changed. `from` stays what it was when the page was opened, so a line
  // that is half typed at one save finds its step again at the next.
  const auto = useAutosave(recipe && input.title ? input : null, async (r) => { await act(saveRecipe(recipe!.id, r)); setError(null); }, tell);
  const leave = async () => { if (await auto.flush()) return true; if (!input.title) setError(t("edit.needsName")); return false; };
  const putPicture = async (p: { data: Blob; url: string } | "none") => {
    setPicture(p);
    if (!recipe) return;
    try { await act(p === "none" ? removePicture(recipe.id) : savePicture(recipe.id, p.data)); } catch (e) { setPicture(null); tell(e); }
  };

  const save = async () => {
    setBusy("save"); setError(null);
    try {
      await act((async () => {
        if (saved.current) await saveRecipe(saved.current, input);
        else saved.current = await addRecipe({ ...input, imageUrl: picture ? null : imageUrl });
        if (picture && picture !== "none") await savePicture(saved.current, picture.data);
      })());
      // The new recipe takes this page's place.
      navigate(`/recept/${saved.current}`, { replace: true });
    } catch (e) { tell(e); setBusy(null); }
  };
  const remove = async () => {
    setBusy("save");
    try { await auto.stop(); await act(removeRecipe(recipe!.id)); navigate("/recept", { replace: true }); } catch (e) { setError(e instanceof ApiError && e.status === 409 ? t("edit.plannedElsewhere") : problem(e)); setBusy(null); setAsking(false); }
  };

  const shown = picture === "none" ? null : picture?.url ?? (recipe?.picture ? pictureUrl(recipe.id, recipe.picture) : null);
  return (
    <Page>
      <div className="sticky top-0 z-10 -mx-6 flex items-center justify-between bg-background px-6">
        <Back to={recipe ? `/recept/${recipe.id}` : "/recept"} before={recipe && leave} />
        <span role="status" className="text-muted-foreground">{auto.status === "saving" ? t("edit.saving") : auto.status === "saved" ? t("common.saved") : ""}</span>
      </div>
      {recipe && <ErrorText>{error}</ErrorText>}
      <Title className="mt-2">{recipe ? t("edit.title") : t("edit.new")}</Title>
      {recipe && !recipe.mine && <p className="mt-2 text-muted-foreground text-pretty">{t("edit.shared")}</p>}
      {!recipe && (
        <form className="mt-5" onSubmit={(e) => { e.preventDefault(); if (link.trim()) void fetchLink(); }}>
          <Label text={t("edit.link")}>
            <span className="flex items-end gap-3">
              <input value={link} onChange={(e) => setLink(e.target.value)} inputMode="url" autoCapitalize="none" autoCorrect="off" placeholder="https://" className={field} />
              <button type="submit" disabled={!link.trim() || busy !== null} className={textButton}>{busy === "link" ? <Spinner /> : t("edit.fetch")}</button>
            </span>
          </Label>
          {linkSaid && <p role="status" className="mt-2 text-pretty">{linkSaid}</p>}
          <p className="mt-6 text-muted-foreground">{t("edit.or")}</p>
        </form>
      )}
      <form className="mt-3 border-t-2 border-foreground space-y-6 pt-5" onSubmit={(e) => { e.preventDefault(); if (recipe) void auto.flush(); else void save(); }}>
        <Label text={t("edit.name")}><input required maxLength={MAX_TITLE} value={title} onChange={(e) => rename(e.target.value)} className={cn(field, "font-display text-2xl")} /></Label>
        <div className="grid grid-cols-2 gap-6">
          <Label text={t("edit.minutes")}><input type="number" inputMode="numeric" min={1} max={6000} value={minutes} onChange={(e) => setMinutes(e.target.value)} className={field} /></Label>
          <Label text={t("edit.servings")}><input required type="number" inputMode="numeric" min={1} max={MAX_SERVINGS} value={servings} onChange={(e) => setServings(e.target.value)} className={field} /></Label>
        </div>
        <fieldset>
          <legend className="text-sm text-muted-foreground">{t("difficulty.title")}</legend>
          <div className={cn(tray, "mt-2")}>{DIFFICULTIES.map((d) => <button key={d} type="button" aria-pressed={difficulty === d} className={trayPiece(difficulty === d)} onClick={() => setDifficulty(difficulty === d ? null : d)}>{t(`difficulty.${d}`)}</button>)}</div>
        </fieldset>
        <fieldset>
          <legend className="text-sm text-muted-foreground">{t("edit.categories")}</legend>
          {choices(known)}
          <span className="flex items-end gap-3">
            <input value={newTag} onChange={(e) => setNewTag(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); if (newTag.trim()) addTag(); } }} aria-label={t("edit.newTag")} placeholder={t("edit.newTag")} autoCapitalize="none" className={field} />
            <button type="button" disabled={!newTag.trim()} onClick={addTag} className={textButton}>{t("common.add")}</button>
          </span>
          <p className="mt-2 text-sm text-muted-foreground">{t("edit.quick", { n: QUICK_MINUTES })}</p>
        </fieldset>
        <fieldset>
          <legend className="text-sm text-muted-foreground">{t("edit.tags")}</legend>
          {choices(STEERS)}
          <p className="mt-2 text-sm text-muted-foreground text-pretty">{t("edit.steers")}</p>
        </fieldset>
        <div>
          <Label text={t("edit.ingredients")}><textarea value={ingredients} onChange={(e) => setIngredients(e.target.value)} rows={5} placeholder={t("edit.ingredientsHint")} className={cn(field, "field-sizing-content min-h-36 resize-none font-display text-xl leading-relaxed")} /></Label>
          <p className="mt-2 text-sm text-muted-foreground text-pretty">{t("edit.orHint")}</p>
          {foreign && <button type="button" className={textButton} onClick={convert}>{t("edit.convert")}</button>}
        </div>
        <Label text={t("edit.steps")}><textarea value={steps} onChange={(e) => setSteps(e.target.value)} rows={5} className={cn(field, "field-sizing-content min-h-36 resize-none font-display text-xl leading-relaxed")} /></Label>
        <Label text={t("edit.source")}><input maxLength={200} value={source} onChange={(e) => setSource(e.target.value)} placeholder={t("edit.sourceHint")} className={field} /></Label>
        <div>
          <span className="text-sm text-muted-foreground">{t("edit.picture")}</span>
          {shown && <img src={shown} alt="" className="mt-2 aspect-[4/3] w-full bg-muted object-cover" />}
          <div className="flex flex-wrap gap-x-6">
            <label className={cn(textButton, "cursor-pointer focus-within:outline-2 focus-within:outline-ring")}>{shown ? t("edit.changePicture") : t("edit.addPicture")}<input type="file" accept="image/*" className="sr-only" onChange={(e) => { void choose(e.target.files?.[0]); e.target.value = ""; }} /></label>
            {shown && <button type="button" className={textButton} onClick={() => void putPicture("none")}>{t("edit.removePicture")}</button>}
          </div>
        </div>
        {!recipe && (
          <div className="sticky bottom-[var(--timers,0px)] -mx-6 bg-background px-6 pt-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))]">
            <ErrorText>{error}</ErrorText>
            <button type="submit" disabled={busy !== null} className={inkButton}>{busy === "save" ? <Spinner /> : t("common.save")}</button>
          </div>
        )}
        {recipe && canRemove(recipe, state.rights) && <button type="button" className={cn(textButton, "text-danger")} onClick={() => setAsking(true)}>{t("edit.remove")}</button>}
      </form>
      <Dialog open={asking} onClose={() => setAsking(false)} title={t("edit.remove")}>
        <p className="text-pretty">{t("edit.confirmRemove", { title: recipe?.title ?? "" })}{state.rights.admin && ` ${t("edit.confirmAdmin")}`}</p>
        <DialogActions><button type="button" disabled={busy !== null} className={inkButton} onClick={() => void remove()}>{t("common.remove")}</button></DialogActions>
      </Dialog>
    </Page>
  );
}
