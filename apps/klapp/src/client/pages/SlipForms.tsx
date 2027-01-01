import { useCallback, useEffect, useState, type FormEvent, type ReactNode } from "react";
import { Navigate, useNavigate, useParams } from "react-router-dom";
import { MAX_NAME, MAX_OWES, MAX_WISH, MAX_WISHES, type Slip } from "@/shared/api";
import { ApiError, getSlip, saveWishes, setHelper } from "../api";
import { tidy } from "../draft";
import { t } from "../i18n";
import { manifestFor } from "../phone";
import { sum } from "../text";
import { Button, Chips, Failed, Field, LinkButton, Loading, Page, Wrong } from "../ui/kit";
import { useLoad } from "../useLoad";

/** Fetches the slip that a form is about. */
function WithSlip({ children }: { children: (token: string, slip: Slip) => ReactNode }) {
  const { token = "" } = useParams();
  const { data, error, load } = useLoad(useCallback(() => getSlip(token), [token]));
  if (error) return <Failed gone={error === "gone"} retry={load} />;
  return data ? children(token, data) : <Loading />;
}

export const Wishes = () => <WithSlip>{(token, slip) => <WishForm token={token} start={slip.wishes} />}</WithSlip>;

function WishForm({ token, start }: { token: string; start: string[] }) {
  const [w, setW] = useState(() => [...start, ...Array<string>(Math.max(1, 3 - start.length)).fill("")].slice(0, MAX_WISHES));
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const go = useNavigate();
  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true); setFailed(false);
    try { await saveWishes(token, w); go(`/l/${token}`, { replace: true }); } catch { setFailed(true); setBusy(false); }
  }
  return (
    <Page title={t("wishes.title")}>
      <form onSubmit={submit} className="flex grow flex-col gap-6">
        <p>{t("wishes.text")}</p>
        {w.map((v, i) => <Field key={i} id={`wish${i}`} label={t("wishes.nth", { n: i + 1 })} value={v} maxLength={MAX_WISH} onChange={(e) => setW(w.map((x, j) => (j === i ? e.target.value : x)))} />)}
        {w.length < MAX_WISHES && <Button other onClick={() => setW([...w, ""])}>{t("wishes.more")}</Button>}
        <div className="mt-auto flex flex-col gap-4 pt-4">
          {failed && <Wrong>{t("error.failed")}</Wrong>}
          <Button type="submit" disabled={busy}>{t("wishes.save")}</Button>
          <LinkButton to={`/l/${token}`} other>{t("cancel")}</LinkButton>
        </div>
      </form>
    </Page>
  );
}

export const Helper = () => <WithSlip>{(token, slip) => (slip.sealed ? <Navigate to={`/l/${token}`} replace /> : <HelperForm token={token} helpers={slip.helpers} />)}</WithSlip>;

const OTHER = "other";
/** Who bought the gift, for the one who couldn't get to a shop, and what it cost. */
function HelperForm({ token, helpers }: { token: string; helpers: { id: string; name: string }[] }) {
  const [who, setWho] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [cost, setCost] = useState("");
  const [wrong, setWrong] = useState("");
  const [busy, setBusy] = useState(false);
  const go = useNavigate();
  const ready = who !== null && (who !== OTHER || tidy(name) !== "");
  async function submit(e: FormEvent) {
    e.preventDefault();
    const owes = sum(cost, MAX_OWES);
    if (owes === undefined) { setWrong(t("helper.badSum")); return; }
    setBusy(true); setWrong("");
    try { await setHelper(token, who === OTHER ? { name: tidy(name), owes } : { id: who!, owes }); }
    catch (err) { if (!(err instanceof ApiError && err.code === "changed")) { setWrong(t("error.failed")); setBusy(false); return; } }
    go(`/l/${token}`, { replace: true });
  }
  return (
    <Page title={t("helper.title")}>
      <form onSubmit={submit} className="flex grow flex-col gap-6">
        <Chips label={t("helper.title")} options={[...helpers, { id: OTHER, name: t("helper.other") }]} picked={who ? [who] : []} toggle={(id) => setWho(id === who ? null : id)} />
        {who === OTHER && <Field id="who" label={t("helper.name")} value={name} maxLength={MAX_NAME} autoCapitalize="words" onChange={(e) => setName(e.target.value)} />}
        <Field id="sum" label={t("helper.sum")} hint={t("helper.sumText")} value={cost} inputMode="numeric" maxLength={12} onChange={(e) => { setCost(e.target.value); setWrong(""); }} />
        <div className="mt-auto flex flex-col gap-4 pt-4">
          {wrong && <Wrong>{wrong}</Wrong>}
          <Button type="submit" disabled={!ready || busy}>{t("helper.save")}</Button>
          <LinkButton to={`/l/${token}`} other>{t("cancel")}</LinkButton>
        </div>
      </form>
    </Page>
  );
}

const icon = { viewBox: "0 0 32 32", width: "2.25rem", height: "2.25rem", className: "shrink-0", fill: "none", stroke: "currentColor", strokeWidth: 2.4, strokeLinecap: "round", strokeLinejoin: "round" } as const;

/** An iPhone can't be asked to make a shortcut, so this shows how. */
export function HomeScreen() {
  const { token = "" } = useParams();
  useEffect(() => manifestFor(`/l/${token}`), [token]);
  const steps: [string, ReactNode][] = [
    [t("home.1"), <svg key="1" {...icon} role="img" aria-label={t("home.shareAlt")}><path d="M11 12 H7 V28 H25 V12 H21 M16 20 V3 M11 8 L16 3 L21 8" /></svg>],
    [t("home.2"), <svg key="2" {...icon} aria-hidden="true"><rect x="5" y="5" width="22" height="22" rx="5" /><path d="M16 11 V21 M11 16 H21" /></svg>],
    [t("home.3"), null],
  ];
  return (
    <Page title={t("home.title")} foot={<LinkButton to={`/l/${token}`}>{t("home.back")}</LinkButton>}>
      <p>{t("home.text")}</p>
      <ol>
        {steps.map(([text, picture], i) => (
          <li key={i} className="flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-border py-5">
            <span aria-hidden="true" className="font-display text-4xl text-signature">{i + 1}</span>
            <span className="min-w-0 flex-[1_1_8rem]">{text}</span>
            {picture}
          </li>
        ))}
      </ol>
    </Page>
  );
}
