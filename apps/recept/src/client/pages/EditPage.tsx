import { useMemo, useRef, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { ingredientLine, parseIngredient } from "@/shared/amounts";
import { type Draft, type Ingredient, MAX_SERVINGS, MAX_TAGS, MAX_TITLE, type Recipe, type RecipeInput, type State } from "@/shared/api";
import { countTags } from "@/shared/recipes";
import { oddUnits, usualUnits } from "@/shared/shopping";
import { FIRST_TAGS, parseTag, QUICK, QUICK_MINUTES } from "@/shared/tags";
import { addRecipe, ApiError, pictureUrl, readLink, removePicture, removeRecipe, savePicture, saveRecipe } from "../api";
import { Back, field, inkButton, Page, textButton, Title } from "../components/Page";
import { inOrder, TagButton } from "../components/Tags";
import { upper } from "../format";
import { t } from "../i18n";
import { shrink } from "../picture";
import { act, problem } from "../store";
import { cn, Dialog, DialogActions, ErrorText, Spinner } from "../ui";

export function EditPage({ state }: { state: State }) {
  const { id } = useParams();
  const recipe = state.recipes.find((r) => r.id === Number(id));
  if (id && !recipe) return <Page className="gap-4"><div><Back to="/" /></div><p className="mt-8 font-display text-xl">{t("recipe.missing")}</p></Page>;
  return <Editor key={id ?? "ny"} recipe={recipe} state={state} />;
}

const Label = ({ text, children, className }: { text: string; children: React.ReactNode; className?: string }) => <label className={cn("block", className)}><span className="text-sm text-muted-foreground">{text}</span>{children}</label>;
const lines = (s: string) => s.split("\n").map((l) => l.trim()).filter(Boolean);

function Editor({ recipe, state }: { recipe?: Recipe; state: State }) {
  const navigate = useNavigate();
  const [from, setFrom] = useState<RecipeInput | undefined>(recipe);
  const [title, setTitle] = useState(recipe?.title ?? "");
  const [minutes, setMinutes] = useState(recipe?.minutes ? String(recipe.minutes) : "");
  const [servings, setServings] = useState(String(recipe?.servings ?? 4));
  const [tags, setTags] = useState(recipe?.tags ?? []);
  const [ingredients, setIngredients] = useState(recipe?.ingredients.map(ingredientLine).join("\n") ?? "");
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
  /** The recipe is saved but its picture is not: the next try must not save it a second time. */
  const saved = useRef(recipe?.id ?? null);

  const others = useMemo(() => state.recipes.filter((r) => r.id !== recipe?.id), [state.recipes, recipe?.id]);
  const usual = useMemo(() => usualUnits(others), [others]);
  const known = [...new Set([...FIRST_TAGS, ...countTags(state.recipes).map((x) => x.tag), ...tags])].filter((x) => x !== QUICK || !minutes).sort(inOrder);

  /** A line that was not touched is the same ingredient as before, with the step it belongs to. */
  function read(): Ingredient[] {
    const before = new Map(from?.ingredients.map((i) => [ingredientLine(i), i]));
    const byName = new Map(from?.ingredients.map((i) => [i.name, i.step]));
    return lines(ingredients).flatMap((l) => { const i = before.get(l) ?? parseIngredient(l); return i ? [{ ...i, step: i.step ?? byName.get(i.name) ?? null }] : []; });
  }
  const odd = oddUnits(read(), usual);

  function fill(d: Draft) {
    setFrom(d); setTitle(d.title); setMinutes(d.minutes ? String(d.minutes) : ""); setServings(String(d.servings)); setTags(d.tags);
    setIngredients(d.ingredients.map(ingredientLine).join("\n")); setSteps(d.steps.join("\n")); setSource(d.source); setImageUrl(d.imageUrl);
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
  const addTag = () => {
    const tag = parseTag(newTag);
    if (!tag) return setError(t("edit.badTag"));
    setError(null); setNewTag("");
    if (!tags.includes(tag)) setTags([...tags, tag].slice(0, MAX_TAGS));
  };
  const choose = async (file: File | undefined) => {
    if (!file) return;
    setError(null);
    try { const data = await shrink(file); setPicture({ data, url: URL.createObjectURL(data) }); } catch { setError(t("edit.badPicture")); }
  };

  const save = async () => {
    setBusy("save"); setError(null);
    const nextSteps = lines(steps);
    // The steps an ingredient points at may have moved or gone.
    const place = (i: Ingredient): Ingredient => {
      if (i.step === null) return i;
      const same = nextSteps.indexOf(from?.steps[i.step] ?? "");
      return { ...i, step: same >= 0 ? same : nextSteps.length === from?.steps.length ? i.step : null };
    };
    const input: RecipeInput = {
      title: title.trim(), minutes: Number(minutes) || null, servings: Number(servings) || 4, tags, ingredients: read().map(place), steps: nextSteps, source: source.trim(),
      sourceUrl: source.trim() ? from?.sourceUrl ?? null : null,
    };
    try {
      await act((async () => {
        if (saved.current) await saveRecipe(saved.current, input);
        else saved.current = await addRecipe({ ...input, imageUrl: picture ? null : imageUrl });
        if (picture === "none") { if (recipe?.picture) await removePicture(saved.current); } else if (picture) await savePicture(saved.current, picture.data);
      })());
      // Editing goes back to the recipe; a new one takes this page's place.
      if (recipe) navigate(-1); else navigate(`/recept/${saved.current}`, { replace: true });
    } catch (e) { setError(e instanceof ApiError && e.status === 400 ? e.message : problem(e)); setBusy(null); }
  };
  const remove = async () => {
    setBusy("save");
    try { await act(removeRecipe(recipe!.id)); navigate("/", { replace: true }); } catch (e) { setError(problem(e)); setBusy(null); setAsking(false); }
  };

  const shown = picture === "none" ? null : picture?.url ?? (recipe?.picture ? pictureUrl(recipe.id, recipe.picture) : null);
  return (
    <Page>
      <div><Back to={recipe ? `/recept/${recipe.id}` : "/"} /></div>
      <Title className="mt-2">{recipe ? t("edit.title") : t("edit.new")}</Title>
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
      <form className="rule-double mt-3 space-y-6 pt-5" onSubmit={(e) => { e.preventDefault(); void save(); }}>
        <Label text={t("edit.name")}><input required maxLength={MAX_TITLE} value={title} onChange={(e) => setTitle(e.target.value)} className={cn(field, "font-display text-2xl")} /></Label>
        <div className="grid grid-cols-2 gap-6">
          <Label text={t("edit.minutes")}><input type="number" inputMode="numeric" min={1} max={6000} value={minutes} onChange={(e) => setMinutes(e.target.value)} className={field} /></Label>
          <Label text={t("edit.servings")}><input required type="number" inputMode="numeric" min={1} max={MAX_SERVINGS} value={servings} onChange={(e) => setServings(e.target.value)} className={field} /></Label>
        </div>
        <fieldset>
          <legend className="text-sm text-muted-foreground">{t("edit.tags")}</legend>
          <div className="-mx-2.5 flex flex-wrap gap-x-1">{known.map((tag) => <TagButton key={tag} tag={tag} on={tags.includes(tag)} onClick={() => setTags(tags.includes(tag) ? tags.filter((x) => x !== tag) : [...tags, tag].slice(0, MAX_TAGS))} />)}</div>
          <span className="flex items-end gap-3">
            <input value={newTag} onChange={(e) => setNewTag(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); if (newTag.trim()) addTag(); } }} aria-label={t("edit.newTag")} placeholder={t("edit.newTag")} autoCapitalize="none" className={field} />
            <button type="button" disabled={!newTag.trim()} onClick={addTag} className={textButton}>{t("common.add")}</button>
          </span>
          <p className="mt-2 text-sm text-muted-foreground">{t("edit.quick", { n: QUICK_MINUTES })}</p>
        </fieldset>
        <div>
          <Label text={t("edit.ingredients")}><textarea value={ingredients} onChange={(e) => setIngredients(e.target.value)} rows={5} placeholder={t("edit.ingredientsHint")} className={cn(field, "field-sizing-content min-h-36 resize-none font-display text-xl leading-relaxed")} /></Label>
          {odd.map((o, n) => <p key={n} className="mt-2 text-sm text-pretty">{t("edit.oddUnit", { name: upper(o.name), usual: o.usual || t("edit.counted") })}</p>)}
        </div>
        <Label text={t("edit.steps")}><textarea value={steps} onChange={(e) => setSteps(e.target.value)} rows={5} className={cn(field, "field-sizing-content min-h-36 resize-none font-display text-xl leading-relaxed")} /></Label>
        <Label text={t("edit.source")}><input maxLength={200} value={source} onChange={(e) => setSource(e.target.value)} placeholder={t("edit.sourceHint")} className={field} /></Label>
        <div>
          <span className="text-sm text-muted-foreground">{t("edit.picture")}</span>
          {shown && <img src={shown} alt="" className="mt-2 aspect-[4/3] w-full bg-muted object-cover" />}
          <div className="flex flex-wrap gap-x-6">
            <label className={cn(textButton, "cursor-pointer focus-within:outline-2 focus-within:outline-ring")}>{shown ? t("edit.changePicture") : t("edit.addPicture")}<input type="file" accept="image/*" className="sr-only" onChange={(e) => { void choose(e.target.files?.[0]); e.target.value = ""; }} /></label>
            {shown && <button type="button" className={textButton} onClick={() => setPicture("none")}>{t("edit.removePicture")}</button>}
          </div>
        </div>
        <ErrorText>{error}</ErrorText>
        <button type="submit" disabled={busy !== null} className={inkButton}>{busy === "save" ? <Spinner /> : t("common.save")}</button>
        {recipe && <button type="button" className={cn(textButton, "text-danger")} onClick={() => setAsking(true)}>{t("edit.remove")}</button>}
      </form>
      <Dialog open={asking} onClose={() => setAsking(false)} title={t("edit.remove")}>
        <p className="text-pretty">{t("edit.confirmRemove", { title: recipe?.title ?? "" })}</p>
        <DialogActions><button type="button" disabled={busy !== null} className={inkButton} onClick={() => void remove()}>{t("common.remove")}</button></DialogActions>
      </Dialog>
    </Page>
  );
}
