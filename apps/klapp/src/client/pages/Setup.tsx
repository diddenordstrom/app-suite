import { useRef, useState, type FormEvent } from "react";
import { Navigate, useNavigate } from "react-router-dom";
import { MAX_NAME, MAX_PRICE } from "@/shared/api";
import { MAX_PEOPLE, MIN_PEOPLE, problem } from "@/shared/draw";
import { ApiError, createDraw } from "../api";
import { add, dropDraft, remove, taken, tidy, toNewDraw, useDraft, type Draft } from "../draft";
import { t } from "../i18n";
import { remember } from "../phone";
import { names, priceText } from "../text";
import { Button, Chips, Field, Heading, LinkButton, Page, Row, SmallButton, Wrong } from "../ui/kit";

export function Names() {
  const [d, save] = useDraft();
  const [name, setName] = useState("");
  const [wrong, setWrong] = useState("");
  const field = useRef<HTMLDivElement>(null);
  const go = useNavigate();

  /** The draft with what stands in the field, or null when it can't be added. */
  function added(): Draft | null {
    if (!tidy(name)) return d;
    const there = taken(d, name);
    if (there) { setWrong(t("names.duplicate", { name: there })); return null; }
    if (d.names.length >= MAX_PEOPLE) { setWrong(t("names.many", { max: MAX_PEOPLE })); return null; }
    const next = add(d, name);
    save(next); setName(""); setWrong("");
    return next;
  }
  function submit(e: FormEvent) { e.preventDefault(); added(); field.current?.querySelector("input")?.focus(); }
  // A name that was written but not added counts too.
  function next() {
    const n = added();
    if (!n) return;
    if (n.names.length < MIN_PEOPLE) setWrong(t("names.few")); else go("/ny/regler");
  }

  return (
    <Page title={t("names.title")} foot={<Button onClick={next}>{t("next")}</Button>}>
      {d.names.length > 0 && (
        <ul>
          {d.names.map((n) => (
            <Row key={n} name={n === d.me ? t("names.you", { name: n }) : n}>
              <SmallButton aria-label={t("names.removeLabel", { name: n })} onClick={() => { save(remove(d, n)); setWrong(""); }}>{t("names.remove")}</SmallButton>
            </Row>
          ))}
        </ul>
      )}
      <form onSubmit={submit} className="flex flex-col gap-4">
        <div ref={field}><Field id="name" label={t(d.asked ? "names.name" : "names.own")} value={name} maxLength={MAX_NAME} autoCapitalize="words" enterKeyHint="done" onChange={(e) => { setName(e.target.value); setWrong(""); }} /></div>
        {wrong && <Wrong>{wrong}</Wrong>}
        <Button other type="submit">{t("names.add")}</Button>
      </form>
    </Page>
  );
}

export function RulesStep() {
  const [d, save] = useDraft();
  const [picked, setPicked] = useState<string[]>([]);
  if (d.names.length < MIN_PEOPLE) return <Navigate to="/ny" replace />;
  const bad = problem(d.names, d.rules);
  const ready = picked.length > 1;
  return (
    <Page title={t("rules.title")} foot={<>
      {bad && <Wrong>{bad.stuck ? t("rules.stuck", { name: bad.stuck }) : t("rules.impossible")}</Wrong>}
      {bad ? <Button disabled>{t("next")}</Button> : <LinkButton to="/ny/datum">{t("next")}</LinkButton>}
      <LinkButton to="/ny" other>{t("back")}</LinkButton>
    </>}>
      <p>{t("rules.text")}</p>
      <Chips label={t("rules.title")} options={d.names.map((n) => ({ id: n, name: n }))} picked={picked} toggle={(n) => setPicked(picked.includes(n) ? picked.filter((x) => x !== n) : [...picked, n])} />
      {picked.length > 0 && <Button other disabled={!ready} onClick={() => { save({ ...d, rules: [...d.rules, picked] }); setPicked([]); }}>{ready ? t("rules.add", { names: names(picked) }) : t("rules.pick")}</Button>}
      {d.rules.length > 0 && (
        <section className="flex flex-col gap-1">
          <Heading>{t("rules.list")}</Heading>
          <ul>
            {d.rules.map((r, i) => (
              <Row key={r.join("|") + i} name={names(r)}>
                <SmallButton aria-label={t("names.removeLabel", { name: names(r) })} onClick={() => save({ ...d, rules: d.rules.filter((_, j) => j !== i) })}>{t("names.remove")}</SmallButton>
              </Row>
            ))}
          </ul>
        </section>
      )}
    </Page>
  );
}

const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

export function When() {
  const [d, save] = useDraft();
  const [busy, setBusy] = useState(false);
  const [wrong, setWrong] = useState("");
  const go = useNavigate();
  if (!busy && d.names.length < MIN_PEOPLE) return <Navigate to="/ny" replace />;
  const today = new Date(), last = new Date(today.getFullYear() + 1, today.getMonth(), today.getDate() - 1);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true); setWrong("");
    try {
      const { token } = await createDraw(toNewDraw(d, priceText(d.price)));
      remember(token);
      go(`/t/${token}`, { replace: true });
      dropDraft();
    } catch (err) {
      setBusy(false);
      const code = err instanceof ApiError ? err.code : "server";
      setWrong(t(code === "limited" ? "error.limited" : code === "impossible" ? "rules.impossible" : "error.failed"));
    }
  }
  return (
    <Page title={t("when.title")}>
      <form onSubmit={submit} className="flex grow flex-col gap-6">
        <p>{t("when.text")}</p>
        <Field id="date" type="date" label={t("when.date")} value={d.date} min={iso(today)} max={iso(last)} onChange={(e) => save({ ...d, date: e.target.value })} />
        <Field id="price" label={t("when.price")} value={d.price} maxLength={MAX_PRICE - 3} placeholder="300 kr" onChange={(e) => save({ ...d, price: e.target.value })} />
        <div className="mt-auto flex flex-col gap-4 pt-4">
          {wrong && <Wrong>{wrong}</Wrong>}
          <Button type="submit" disabled={busy}>{t(busy ? "when.drawing" : "when.draw")}</Button>
          <LinkButton to="/ny/regler" other>{t("back")}</LinkButton>
        </div>
      </form>
    </Page>
  );
}
