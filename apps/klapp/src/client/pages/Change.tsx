import { useCallback, useEffect, useState, type FormEvent } from "react";
import { Navigate, useLocation, useNavigate, useParams } from "react-router-dom";
import { MAX_NAME, type TomteView } from "@/shared/api";
import { MAX_PEOPLE, MIN_PEOPLE } from "@/shared/draw";
import { addPerson, ApiError, getDraw, removePerson } from "../api";
import { tidy } from "../draft";
import { t, tn } from "../i18n";
import { copy } from "../phone";
import { useSend } from "../send";
import { Button, Chips, Failed, Field, LinkButton, Loading, Notice, Page, Row, SmallLink, Wrong } from "../ui/kit";
import { useLoad } from "../useLoad";

function useDraw() {
  const { token = "" } = useParams();
  return { token, ...useLoad(useCallback(() => getDraw(token), [token])) };
}

function why(err: unknown, name: string): string {
  const code = err instanceof ApiError ? err.code : "server";
  if (code === "duplicate") return t("names.duplicate", { name });
  if (code === "impossible") return t("rules.impossible");
  if (code === "few") return t("leave.few");
  if (code === "many") return t("names.many", { max: MAX_PEOPLE });
  return t("error.failed");
}

/** How many slips a change would touch, asked anew when `ask` changes. */
function useChanges(ask: () => Promise<{ changes: number }>) {
  const [answer, setAnswer] = useState<{ changes: number } | { wrong: string } | null>(null);
  useEffect(() => {
    let current = true;
    ask().then((r) => { if (current) setAnswer({ changes: r.changes }); }, (err: unknown) => { if (current) setAnswer({ wrong: why(err, "") }); });
    return () => { current = false; };
  }, [ask]);
  return { changes: answer && "changes" in answer ? answer.changes : null, wrong: answer && "wrong" in answer ? answer.wrong : null };
}

export function Join() {
  const { token, data, error, load } = useDraw();
  if (error) return <Failed gone={error === "gone"} retry={load} />;
  return data ? <JoinForm token={token} people={data.people} /> : <Loading />;
}

function JoinForm({ token, people }: { token: string; people: TomteView["people"] }) {
  const [name, setName] = useState("");
  const [apart, setApart] = useState<string[]>([]);
  const [failed, setFailed] = useState("");
  const [busy, setBusy] = useState(false);
  const go = useNavigate();
  const { changes, wrong } = useChanges(useCallback(() => addPerson(token, { apart, dry: true }), [token, apart]));
  const n = tidy(name);
  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    try { const { id } = await addPerson(token, { name: n, apart }); go(`/t/${token}/klart`, { replace: true, state: { joined: id } }); }
    catch (err) { setFailed(why(err, n)); setBusy(false); }
  }
  const stop = failed || wrong;
  return (
    <Page title={t("join.title")}>
      <form onSubmit={submit} className="flex grow flex-col gap-6">
        <Field id="name" label={t("names.name")} value={name} maxLength={MAX_NAME} autoCapitalize="words" onChange={(e) => { setName(e.target.value); setFailed(""); }} />
        <div className="flex flex-col gap-3">
          <p className="font-semibold">{t("join.apart")}</p>
          <Chips label={t("join.apart")} options={people} picked={apart} toggle={(id) => { setFailed(""); setApart(apart.includes(id) ? apart.filter((x) => x !== id) : [...apart, id]); }} />
        </div>
        {stop ? <Wrong>{stop}</Wrong> : changes !== null && <p>{tn("join.changes", changes)}</p>}
        <div className="mt-auto flex flex-col gap-4 pt-4">
          <Button type="submit" disabled={!n || busy || changes === null}>{n ? t("join.button", { name: n }) : t("join.buttonEmpty")}</Button>
          <LinkButton to={`/t/${token}`} other>{t("cancel")}</LinkButton>
        </div>
      </form>
    </Page>
  );
}

export function LeavePick() {
  const { token, data, error, load } = useDraw();
  if (error) return <Failed gone={error === "gone"} retry={load} />;
  if (!data) return <Loading />;
  const few = data.people.length <= MIN_PEOPLE;
  return (
    <Page title={t("leave.pick")} foot={<LinkButton to={`/t/${token}`} other>{t("cancel")}</LinkButton>}>
      {few ? <p>{t("leave.few")}</p> : <ul>{data.people.map((p) => <Row key={p.id} name={p.name}><SmallLink to={p.id} label={t("names.removeLabel", { name: p.name })}>{t("names.remove")}</SmallLink></Row>)}</ul>}
    </Page>
  );
}

export function Leave() {
  const { id = "" } = useParams();
  const { token, data, error, load } = useDraw();
  if (error) return <Failed gone={error === "gone"} retry={load} />;
  if (!data) return <Loading />;
  const p = data.people.find((x) => x.id === id);
  return p ? <LeaveAsk token={token} id={id} name={p.name} /> : <Navigate to={`/t/${token}`} replace />;
}

function LeaveAsk({ token, id, name }: { token: string; id: string; name: string }) {
  const [failed, setFailed] = useState("");
  const [busy, setBusy] = useState(false);
  const go = useNavigate();
  const { changes, wrong } = useChanges(useCallback(() => removePerson(token, id, true), [token, id]));
  async function leave() {
    setBusy(true);
    try { await removePerson(token, id); go(`/t/${token}/klart`, { replace: true }); } catch (err) { setFailed(why(err, name)); setBusy(false); }
  }
  const stop = failed || wrong;
  return (
    <Page title={t("leave.title", { name })} foot={<>
      <Button disabled={busy || changes === null} onClick={() => void leave()}>{t("leave.button", { name })}</Button>
      <LinkButton to={`/t/${token}`} other>{t("leave.keep", { name })}</LinkButton>
    </>}>
      {stop ? <Wrong>{stop}</Wrong> : changes !== null && <><p>{tn("leave.changes", changes, { name })}</p>{changes === 1 && <p>{t("leave.secret")}</p>}</>}
    </Page>
  );
}

/** After a change: the text for everyone, and the link of the one who joined. */
export function Tell() {
  const { token, data } = useDraw();
  const joined = (useLocation().state as { joined?: string } | null)?.joined;
  const person = data?.people.find((p) => p.id === joined);
  const { sent, send } = useSend();
  const [copied, setCopied] = useState(false);
  async function tell() { if (await copy(t("tell.message"))) { setCopied(true); setTimeout(() => setCopied(false), 2500); } }
  return (
    <Page title={t("tell.title")} foot={<LinkButton to={`/t/${token}`} other>{t("tell.back")}</LinkButton>}>
      <p>{t("tell.text")}</p>
      <Notice>{t("tell.message")}</Notice>
      <Button onClick={() => void tell()}><span aria-live="polite">{t(copied ? "tell.copied" : "tell.copy")}</span></Button>
      {person && (
        <div className="flex flex-col gap-3 pt-4">
          <p>{t("tell.new", { name: person.name })}</p>
          <Button other onClick={() => void send(person)}>{sent === person.id ? t("list.copied") : t("tell.sendNew", { name: person.name })}</Button>
        </div>
      )}
    </Page>
  );
}
