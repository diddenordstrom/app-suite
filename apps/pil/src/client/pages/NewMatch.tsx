import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { BusyButton, Button, Card, ErrorText, IconButton, Input, SegmentedControl, Spinner } from "../ui";
import { ApiError, addPlayer, getGang, putMatch, type Gang as GangData } from "../api";
import { readSetup, saveActive, saveSetup, type StartMode } from "../activeMatch";
import { normalizeCode } from "../codes";
import { locale, t } from "../i18n";
import { orderPlayers, tapBull } from "@/shared/match";
import { ghostProfile } from "@/shared/stats";
import { useGangMatches } from "../useGangMatches";
import { formatDecimal } from "../match/format";
import type { Game, GhostSpec, MatchConfig, MatchPlayer, OutRule } from "@/shared/api";
import { ArrowDownIcon, ArrowUpIcon, BackIcon, CloseIcon, PlusIcon } from "../components/icons";

const MAX_PLAYERS = 8;

/** A player in the list: a gang member (by id) or a guest. `key` is unique within the list. */
type Entry = { key: string; id?: string; name: string; guest: boolean };

const memberEntry = (p: { id: string; name: string }): Entry => ({ key: `m:${p.id}`, id: p.id, name: p.name, guest: false });
const toMatchPlayer = (e: Entry): MatchPlayer => (e.guest ? { guest: e.name } : { playerId: e.id! });

/** A ghost's numbers for the game being set up; `shown` is the one the hint quotes (average or MPR). */
type GhostProfiles = { shown: number } & ({ game: "x01"; average: number; checkout: number } | { game: "cricket"; mpr: number });

const ghostSpec = (p: GhostProfiles, label: "form" | "best"): GhostSpec =>
  p.game === "cricket" ? { game: "cricket", mpr: p.mpr, label } : { game: "x01", average: p.average, checkout: p.checkout, label };

export function NewMatch() {
  const code = normalizeCode(useParams().code ?? "");
  const [gang, setGang] = useState<GangData | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let live = true;
    getGang(code).then((g) => { if (live) setGang(g); }, () => { if (live) setFailed(true); });
    return () => { live = false; };
  }, [code]);

  if (failed) return <Shell code={code}><p className="text-muted-foreground">{t("newMatch.loadError")}</p></Shell>;
  if (!gang) return <div className="grid min-h-dvh place-items-center text-muted-foreground"><Spinner className="size-6" /></div>;
  return <Setup code={code} gang={gang} onGang={setGang} />;
}

function Shell({ code, children }: { code: string; children: React.ReactNode }) {
  return (
    <main className="mx-auto flex max-w-md flex-col gap-4 px-4 pt-5 pb-8">
      <div className="flex flex-col gap-1">
        <Link to={`/g/${code}`} className="inline-flex min-h-8 items-center gap-1 self-start text-sm font-bold text-muted-foreground"><BackIcon />{t("back")}</Link>
        <h1 className="text-[26px] leading-8 font-black">{t("newMatch.title")}</h1>
      </div>
      {children}
    </main>
  );
}

const optionRow = "flex w-full";
const heading = "text-sm font-extrabold";
const hint = "text-xs text-muted-foreground";

function Setup({ code, gang, onGang }: { code: string; gang: GangData; onGang: (g: GangData) => void }) {
  const navigate = useNavigate();
  const saved = useMemo(() => readSetup(code), [code]);
  const members = gang.players.filter((p) => !p.archived);

  const [entries, setEntries] = useState<Entry[]>(() =>
    saved.playerIds.flatMap((id) => { const p = members.find((m) => m.id === id); return p ? [memberEntry(p)] : []; }));
  const [game, setGame] = useState<Game>(saved.game);
  const [out, setOut] = useState<OutRule>(saved.out);
  const [legs, setLegs] = useState<1 | 2 | 3 | 5>(saved.legs);
  const [start, setStart] = useState<StartMode>(saved.start);
  const [name, setName] = useState("");
  const [solo, setSolo] = useState<"alone" | "form" | "best">("alone");
  const [bull, setBull] = useState<Entry[] | null>(null); // tapped so far; null = not on the bull screen
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const inList = new Set(entries.map((e) => e.key));
  const bench = members.filter((p) => !inList.has(`m:${p.id}`));
  const full = entries.length >= MAX_PLAYERS;
  const multi = entries.length > 1;

  // Solo choices: one saved player. The ghost's profile (for the game picked) comes from the gang's matches.
  const { matches } = useGangMatches(code);
  const only = entries.length === 1 ? entries[0] : null;
  const soloOn = !!only;
  const profiles = useMemo((): Record<"form" | "best", GhostProfiles | null> => {
    if (!only?.id) return { form: null, best: null };
    const now = Date.now();
    if (game === "cricket") {
      const cricket = (kind: "form" | "best") => { const p = ghostProfile(matches, only.id!, now, kind, "cricket"); return p && { game: "cricket" as const, ...p, shown: p.mpr }; };
      return { form: cricket("form"), best: cricket("best") };
    }
    const x01 = (kind: "form" | "best") => { const p = ghostProfile(matches, only.id!, now, kind); return p && { game: "x01" as const, ...p, shown: p.average }; };
    return { form: x01("form"), best: x01("best") };
  }, [matches, only?.id, game]);
  const soloPick = soloOn && only?.id && solo !== "alone" && profiles[solo] ? solo : "alone";

  const add = (e: Entry) => { setError(""); setEntries((cur) => (cur.length >= MAX_PLAYERS ? cur : [...cur, e])); };
  const remove = (key: string) => setEntries((cur) => cur.filter((e) => e.key !== key));
  const move = (i: number, d: -1 | 1) => setEntries((cur) => {
    const next = [...cur];
    [next[i], next[i + d]] = [next[i + d], next[i]];
    return next;
  });

  function addGuest() {
    const n = name.trim();
    if (!n || full) return;
    add({ key: `g:${crypto.randomUUID()}`, name: n, guest: true });
    setName("");
  }

  async function addMember() {
    const n = name.trim();
    if (!n || full) return;
    setBusy(true);
    setError("");
    try {
      const p = await addPlayer(code, n);
      onGang({ ...gang, players: [...gang.players, p] });
      add(memberEntry(p));
      setName("");
    } catch (e) {
      setError(e instanceof ApiError ? e.message : t("error.generic"));
    } finally {
      setBusy(false);
    }
  }

  const beginning = useRef(false);
  async function begin(order: Entry[]) {
    if (beginning.current) return; // the auto start and the Start button must not both fire
    beginning.current = true;
    saveSetup(code, { playerIds: entries.flatMap((e) => (e.id ? [e.id] : [])), game, out, legs, start });
    const match: MatchConfig = {
      id: crypto.randomUUID(),
      game,
      out: game === "cricket" ? null : out,
      legsToWin: legs,
      players: [...order.map(toMatchPlayer), ...(soloPick !== "alone" ? [{ ghost: ghostSpec(profiles[soloPick]!, soloPick) }] : [])],
      events: [],
      startedAt: Date.now(),
    };
    saveActive(code, match);
    // Saving on the server is a best effort here; the match is already safe on this device.
    let unsynced: string | undefined;
    setBusy(true);
    try { await putMatch(code, match); } catch (e) { unsynced = e instanceof ApiError ? e.message : t("error.generic"); }
    navigate(`/g/${code}/match/${match.id}`, { state: { unsynced } });
  }

  function startClicked() {
    if (!entries.length) { setError(t("newMatch.needPlayer")); return; }
    if (multi && start === "bull") { setBull([]); return; }
    void begin(multi && start === "random" ? orderPlayers(entries, "random", Math.random) : entries);
  }

  // Once everyone is ranked, start the match after a moment to glance at the order. Back and Start over cancel it.
  const bullDone = !!bull && bull.length === entries.length;
  useEffect(() => {
    if (!bull || !bullDone) return;
    const id = setTimeout(() => void begin(bull), 350);
    return () => clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bull, bullDone]);

  if (bull) {
    const tap = (e: Entry) => setBull(tapBull(entries, bull, e));
    return (
      <main className="mx-auto flex min-h-dvh max-w-md flex-col gap-4 px-4 pt-5 pb-6">
        <Button variant="ghost" onClick={() => setBull(null)} className="h-9 self-start px-0 font-bold text-muted-foreground hover:bg-transparent"><BackIcon />{t("back")}</Button>
        <div>
          <h1 className="text-2xl font-black">{t("bull.title")}</h1>
          <p className="mt-1 text-[15px] text-muted-foreground">{t("bull.text")}</p>
        </div>
        <div className="flex flex-col gap-2">
          {entries.map((e) => {
            const r = bull.indexOf(e);
            return (
              <button key={e.key} type="button" onClick={() => tap(e)} aria-pressed={r >= 0}
                className={`flex h-14 items-center justify-between rounded-[14px] border px-4 text-[17px] font-bold transition focus-visible:outline-2 focus-visible:outline-ring ${r >= 0 ? "border-signature bg-signature-soft text-signature-foreground" : "border-card-edge bg-card shadow-control"}`}>
                <span className="truncate">{e.name}</span>
                <span className="text-sm font-extrabold">{r < 0 ? "" : r === 0 ? t("bull.first") : t("bull.place", { n: r + 1 })}</span>
              </button>
            );
          })}
        </div>
        <div className="mt-auto flex gap-2">
          <Button variant="outline" onClick={() => setBull([])} className="h-11 flex-1 rounded-[14px] font-bold">{t("bull.reset")}</Button>
          <BusyButton busy={busy} disabled={bull.length < entries.length} onClick={() => void begin(bull)} className="h-11 flex-[2] rounded-[14px] font-bold">{t("bull.go")}</BusyButton>
        </div>
      </main>
    );
  }

  const gameHint = game === "cricket" ? t("newMatch.hint.cricket") : t("newMatch.hint.x01", { start: game });
  const outHint = t(`newMatch.out.${out}.hint`);
  const startHint = t(`newMatch.start.${start}.hint`);

  return (
    <Shell code={code}>
      <Card className="flex flex-col gap-2.5 rounded-2xl">
        <h2 className={heading}>{t("newMatch.players")} <span className="font-semibold text-muted-foreground">{t("newMatch.inOrder")}</span></h2>
        {entries.map((e, i) => (
          <div key={e.key} className="flex items-center gap-1.5">
            <span className="grid size-[26px] shrink-0 place-items-center rounded-full bg-muted text-[13px] font-extrabold text-muted-foreground">{i + 1}</span>
            <span className="min-w-0 flex-1 truncate pl-1 text-base font-extrabold">{e.name}</span>
            {e.guest && <span className="rounded-full bg-muted px-2 py-0.5 text-[11px] font-extrabold text-muted-foreground">{t("newMatch.guest")}</span>}
            <IconButton label={t("newMatch.moveUp", { name: e.name })} disabled={i === 0} onClick={() => move(i, -1)} className="size-10 rounded-[12px]"><ArrowUpIcon /></IconButton>
            <IconButton label={t("newMatch.moveDown", { name: e.name })} disabled={i === entries.length - 1} onClick={() => move(i, 1)} className="size-10 rounded-[12px]"><ArrowDownIcon /></IconButton>
            <IconButton label={t("newMatch.removePlayer", { name: e.name })} onClick={() => remove(e.key)} className="size-10 rounded-[12px]"><CloseIcon /></IconButton>
          </div>
        ))}

        <div className="flex flex-wrap gap-1.5 border-t border-border pt-2">
          <span className="w-full pt-1 text-xs text-muted-foreground">{t("newMatch.addFromGang")}</span>
          {bench.map((p) => (
            <Button key={p.id} variant="outline" disabled={full} onClick={() => add(memberEntry(p))} className="h-10 rounded-full px-3.5 text-sm font-bold"><PlusIcon />{p.name}</Button>
          ))}
          {!bench.length && <span className="text-sm text-muted-foreground">{t("newMatch.noneLeft")}</span>}
        </div>

        <form className="flex flex-col gap-2" onSubmit={(e) => { e.preventDefault(); addGuest(); }}>
          <Input value={name} maxLength={30} aria-label={t("newMatch.nameField")} placeholder={t("newMatch.nameField")} onChange={(e) => setName(e.target.value)} className="h-11 rounded-[14px] font-bold" />
          <div className="flex gap-2">
            <Button type="submit" variant="outline" disabled={!name.trim() || full} className="h-10 flex-1 rounded-full px-3 text-sm font-bold">{t("newMatch.addGuest")}</Button>
            <BusyButton type="button" variant="outline" busy={busy} disabled={!name.trim() || full} onClick={() => void addMember()} className="h-10 flex-1 rounded-full px-3 text-sm font-bold">{t("newMatch.addMember")}</BusyButton>
          </div>
        </form>
        <p className={hint}>{full ? t("newMatch.maxPlayers") : t("newMatch.guestHint")}</p>
      </Card>

      <Card className="flex flex-col gap-3.5 rounded-2xl">
        <div className="flex flex-col gap-1.5">
          <h2 className={heading}>{t("newMatch.game")}</h2>
          <SegmentedControl id="game" aria-label={t("newMatch.game")} className={optionRow} value={game} onChange={setGame}
            options={[{ value: "501", label: "501" }, { value: "301", label: "301" }, { value: "cricket", label: t("newMatch.cricket") }]} />
          <p className={hint}>{gameHint}</p>
        </div>
        {game !== "cricket" && (
          <div className="flex flex-col gap-1.5">
            <h2 className={heading}>{t("newMatch.out")}</h2>
            <SegmentedControl id="out" aria-label={t("newMatch.out")} className={optionRow} value={out} onChange={setOut}
              options={(["single", "double", "master"] as const).map((v) => ({ value: v, label: t(`newMatch.out.${v}`) }))} />
            <p className={hint}>{outHint}</p>
          </div>
        )}
        {soloOn && (
          <div className="flex flex-col gap-1.5">
            <h2 className={heading}>{t("newMatch.solo")}</h2>
            {only.id ? (
              <>
                <SegmentedControl id="solo" aria-label={t("newMatch.solo")} className={optionRow} value={soloPick} onChange={setSolo}
                  options={[
                    { value: "alone", label: t("newMatch.solo.alone") },
                    { value: "form", label: t("newMatch.solo.form"), disabled: !profiles.form },
                    { value: "best", label: t("newMatch.solo.best"), disabled: !profiles.best },
                  ]} />
                <p className={hint}>
                  {soloPick === "alone" ? t("newMatch.solo.alone.hint")
                    : t(`newMatch.solo.${soloPick}.hint${game === "cricket" ? "Cricket" : ""}`, { value: formatDecimal(profiles[soloPick]!.shown, true, locale) })}
                  {(!profiles.form || !profiles.best) && ` ${t("newMatch.solo.noData")}`}
                </p>
              </>
            ) : <p className={hint}>{t("newMatch.solo.guest")}</p>}
          </div>
        )}
        <div className="flex flex-col gap-1.5">
          <h2 className={heading}>{t("newMatch.legs")}</h2>
          <SegmentedControl id="legs" aria-label={t("newMatch.legs")} className={optionRow} value={String(legs)} onChange={(v) => setLegs(Number(v) as 1 | 2 | 3 | 5)}
            options={[1, 2, 3, 5].map((n) => ({ value: String(n), label: n === 1 ? t("newMatch.legsOne", { count: n }) : t("newMatch.legsMany", { count: n }) }))} />
        </div>
        {multi && (
          <div className="flex flex-col gap-1.5">
            <h2 className={heading}>{t("newMatch.whoStarts")}</h2>
            <SegmentedControl id="start" aria-label={t("newMatch.whoStarts")} className={optionRow} value={start} onChange={setStart}
              options={(["list", "random", "bull"] as const).map((v) => ({ value: v, label: t(`newMatch.start.${v}`) }))} />
            <p className={hint}>{startHint}</p>
          </div>
        )}
      </Card>

      <ErrorText>{error}</ErrorText>
      <BusyButton busy={busy} onClick={startClicked} className="h-[52px] rounded-[14px] text-[17px] font-bold">{t("newMatch.startMatch")}</BusyButton>
    </Shell>
  );
}

