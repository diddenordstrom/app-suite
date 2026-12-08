import type { DemoInstance } from "@homelab/server-kit";
import type { GhostSpec, MatchConfig, MatchPlayer } from "../shared/api";
import { cricketConfigOf, cricketGhostTurn, expandCricketGhost, expandGhost, ghostTurn, hashString, mulberry32, x01ConfigOf } from "../shared/ghost";
import { playCricket } from "../shared/cricket";
import type { Dart } from "../shared/dart";
import { MISS } from "../shared/dart";
import type { MatchEvent } from "../shared/match";
import { type CheckoutOptions, type ClockRing, playTraining, type TrainingMode, type TrainingOptions, trainingConfig } from "../shared/training";
import { playX01 } from "../shared/x01";
import { createApp } from "./app";
import { type Config, loadConfig } from "./config";
import { createDb, type Db } from "./db";
import { gangs, players } from "./db/schema";

/** The demo gang's code, fixed so every visitor lands on /g/DARTS (server-kit's `landing`). */
export const DEMO_CODE = "DARTS";
const DAY = 86_400_000;
const HOUR = 3_600_000;
const SEED = "pil-demo";

type Rng = () => number;

/** What each demo player is like with the darts. `pull` sends some of their 20s to the 1 (the tip "Bli bättre" shows). */
interface Skill { average: number; checkout: number; mpr: number; pull?: boolean }
const ROSTER: [string, Skill][] = [
  ["Alex", { average: 50, checkout: 0.28, mpr: 1.9 }],
  ["Sam", { average: 43, checkout: 0.2, mpr: 1.5 }],
  ["Kim", { average: 47, checkout: 0.16, mpr: 1.3, pull: true }],
  ["Robin", { average: 57, checkout: 0.34, mpr: 2.1 }],
];
const GUESTS: [string, Skill][] = [["Mia", { average: 34, checkout: 0.1, mpr: 1.1 }], ["Joel", { average: 38, checkout: 0.12, mpr: 1.2 }]];

const pick = <T>(rng: Rng, list: readonly T[]): T => list[Math.floor(rng() * list.length)];

function shuffle<T>(rng: Rng, list: readonly T[]): T[] {
  const out = [...list];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

/** A uuid from the seeded generator, so ids (and the checkout targets seeded by a training's id) are the same every time. */
function uuid(rng: Rng): string {
  const hex = Array.from({ length: 32 }, () => Math.floor(rng() * 16).toString(16));
  hex[12] = "4";
  hex[16] = "89ab"[Math.floor(rng() * 4)];
  const s = hex.join("");
  return `${s.slice(0, 8)}-${s.slice(8, 12)}-${s.slice(12, 16)}-${s.slice(16, 20)}-${s.slice(20)}`;
}

/** A seated player in a match being simulated: the stored seat and how they throw (null for the ghost). */
interface Seat { player: MatchPlayer; skill: Skill | null }

const pushDarts = (events: MatchEvent[], darts: Dart[]) => { for (const dart of darts) events.push({ type: "dart", dart }); };

/**
 * Plays a match to the end and returns the stored events: the humans' darts, from the same dart generator the ghost
 * throws with (shared/ghost.ts). The ghost's own turns are never stored, they are expanded on every replay.
 */
function simulateMatch(m: Pick<MatchConfig, "id" | "game" | "out" | "legsToWin">, seats: Seat[], matchSkill: (s: Skill, seat: number) => Skill, rng: Rng): MatchEvent[] {
  const players = seats.map((s) => s.player);
  const events: MatchEvent[] = [];
  const cricket = m.game === "cricket";
  const x01 = cricket ? null : x01ConfigOf({ ...m, players });
  const cr = cricket ? cricketConfigOf({ legsToWin: m.legsToWin, players }) : null;
  const replay = () => (x01 ? playX01(x01, expandGhost(x01, events, m.id)) : playCricket(cr!, expandCricketGhost(cr!, events, m.id)));
  const skills = seats.map((s, i) => s.skill && matchSkill(s.skill, i));
  const blank = () => Object.fromEntries([20, 19, 18, 17, 16, 15, 25].map((t) => [t, 0])) as Record<number, number>;

  for (let guard = 0; guard < 4000; guard++) {
    const state = replay();
    if (state.finished) return events;
    // After a won leg, the "next leg" tap: it is also what lets a ghost start the next leg.
    const fresh = state.legs[state.legIndex].winner !== undefined;
    if (fresh && events.at(-1)?.type !== "endTurn") { events.push({ type: "endTurn" }); continue; }
    const p = state.current.player;
    const skill = skills[p]!;
    let darts: Dart[];
    if (x01) {
      const left = fresh ? x01.start : (state as ReturnType<typeof playX01>).remaining[p];
      darts = ghostTurn(left, x01.out, skill, rng);
      // A pull to the 1: some of the darts meant for the 20 land there. Only ever lowers the score, so it never busts.
      if (skill.pull) darts = darts.map((d) => (d.segment === 20 && rng() < 0.5 ? { segment: 1, multiplier: 1 } : d));
    } else {
      const s = state as ReturnType<typeof playCricket>;
      const view = fresh ? { marks: players.map(blank), points: players.map(() => 0) } : s;
      darts = cricketGhostTurn(view, p, skill, rng);
    }
    pushDarts(events, darts);
    const after = replay();
    if (!after.finished && after.current.player === p && after.current.dartsThrown > 0) events.push({ type: "endTurn" });
  }
  throw new Error("demo match did not finish");
}

/** Darts for one training session, thrown by a player who hits their aim with chance `p`. */
function simulateTraining(id: string, mode: TrainingMode, options: TrainingOptions, p: number, skill: Skill, rng: Rng): MatchEvent[] {
  const config = trainingConfig(mode, options, id);
  const events: MatchEvent[] = [];
  const miss = (aim: number): Dart => (rng() < 0.5 ? { ...MISS } : { segment: aim === 25 ? 1 + Math.floor(rng() * 20) : aim === 20 ? 1 : aim + 1, multiplier: 1 });
  for (let guard = 0; guard < 600; guard++) {
    const state = playTraining(config, events);
    if (state.finished) return events;
    if (state.mode === "checkout") {
      const cur = state.current!;
      const darts = ghostTurn(cur.remaining, "double", skill, rng).slice(0, cur.dartsLeftInRound);
      pushDarts(events, darts);
    } else {
      const aim = state.mode === "clock" ? (state.target === 20 ? 25 : state.target + 1) : state.round === 21 ? 25 : state.round;
      const ring = state.mode === "clock" ? (options as { ring: ClockRing }).ring : "double";
      const hit = rng() < p;
      const multiplier = ring === "single" ? 1 : ring === "double" ? 2 : 3;
      events.push({ type: "dart", dart: hit ? { segment: aim, multiplier: aim === 25 ? (ring === "single" ? 1 : 2) : multiplier } : miss(aim) });
    }
  }
  throw new Error("demo training did not finish");
}

/** The evenings the gang played in the last 60 days: every Thursday, and a few Sundays. */
function nights(now: number): number[] {
  const out: number[] = [];
  const midnight = Math.floor(now / DAY) * DAY;
  for (let ago = 60; ago >= 1; ago--) {
    const day = midnight - ago * DAY;
    const weekday = new Date(day).getUTCDay();
    if (weekday === 4 || (weekday === 0 && [11, 29, 43].includes(ago))) out.push(day + 18 * HOUR + 30 * 60_000);
  }
  // Never later than a few hours ago, so every match is over.
  return out.filter((t) => t < now - 4 * HOUR);
}

/**
 * Torsdagsgänget: four players, ~25 finished matches over the last 60 days (mostly 501 double out, some 301, six
 * Cricket, two against the ghost) and eight training sessions. The events come from a seeded simulation, so the demo
 * is the same every time (with `now` fixed), and everything goes in through the API's own handlers, which replay the
 * events: nothing is stored that the app would refuse.
 */
export async function seedPilDemo(db: Db, now = Date.now()): Promise<void> {
  const rng = mulberry32(hashString(SEED));
  let clock = now;
  const api = createApp(db, { ...loadConfig({}), authMode: "demo" }, { now: () => clock });
  const put = async (path: string, body: unknown) => {
    const res = await api.request(`/api/gangs/${DEMO_CODE}${path}`, { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
    if (!res.ok) throw new Error(`demo seed: PUT ${path} gave ${res.status} ${await res.text()}`);
  };

  const gangId = uuid(rng);
  db.insert(gangs).values({ id: gangId, code: DEMO_CODE, name: "Torsdagsgänget", createdAt: now - 70 * DAY }).run();
  const people = ROSTER.map(([name, skill], i) => ({ id: uuid(rng), name, skill, createdAt: now - 70 * DAY + i * 60_000 }));
  db.insert(players).values(people.map((p) => ({ id: p.id, gangId, name: p.name, createdAt: p.createdAt, archived: false }))).run();
  const [alex, sam, kim, robin] = people;

  // --- matches ---------------------------------------------------------------------------------
  const kinds = shuffle(rng, [...Array<string>(14).fill("501"), ...Array<string>(3).fill("301"), ...Array<string>(6).fill("cricket"), "ghost501", "ghostCricket"]);
  const evenings = nights(now);
  const matchesPerEvening = evenings.map((_, i) => Math.floor(kinds.length / evenings.length) + (i < kinds.length % evenings.length ? 1 : 0));
  let k = 0;
  for (const [e, evening] of evenings.entries()) {
    let startedAt = evening + Math.floor(rng() * 20) * 60_000;
    for (let n = 0; n < matchesPerEvening[e]; n++, k++) {
      const kind = kinds[k];
      const progress = k / kinds.length;
      // How a player does varies from night to night; Sam slowly gets better over the two months.
      const form = (s: Skill, who?: string): Skill => {
        const f = 0.88 + rng() * 0.24 + (who === "Sam" ? progress * 0.18 : 0);
        return { ...s, average: Math.round(s.average * f), checkout: Math.min(0.6, s.checkout * (0.8 + rng() * 0.4)), mpr: Math.round(s.mpr * f * 10) / 10 };
      };
      const id = uuid(rng);
      let seats: Seat[];
      let game: MatchConfig["game"];
      let out: MatchConfig["out"];
      let legsToWin: MatchConfig["legsToWin"] = 2;
      if (kind === "ghost501" || kind === "ghostCricket") {
        const cricket = kind === "ghostCricket";
        const who = cricket ? sam : kim;
        const ghost: GhostSpec = cricket ? { game: "cricket", mpr: 1.8, label: "best" } : { average: 46, checkout: 0.2, label: "form" };
        seats = [{ player: { playerId: who.id }, skill: who.skill }, { player: { ghost }, skill: null }];
        game = cricket ? "cricket" : "501";
        out = cricket ? null : "double";
      } else {
        game = kind === "cricket" ? "cricket" : (kind as "501" | "301");
        out = game === "cricket" ? null : game === "301" && rng() < 0.4 ? "single" : "double";
        const count = rng() < 0.7 ? 2 : rng() < 0.6 ? 3 : 4;
        const guest = rng() < 0.2 ? pick(rng, GUESTS) : null;
        const chosen = shuffle(rng, people).slice(0, guest ? Math.max(1, count - 1) : count);
        seats = chosen.map((p) => ({ player: { playerId: p.id }, skill: p.skill }));
        if (guest) seats.splice(Math.floor(rng() * (seats.length + 1)), 0, { player: { guest: guest[0] }, skill: guest[1] });
        legsToWin = seats.length > 2 ? (rng() < 0.5 ? 1 : 2) : rng() < 0.25 ? 3 : 2;
      }
      const names = seats.map((s) => ("playerId" in s.player ? people.find((p) => p.id === (s.player as { playerId: string }).playerId)!.name : undefined));
      const events = simulateMatch({ id, game, out, legsToWin }, seats, (s, seat) => form(s, names[seat]), rng);
      const darts = events.filter((ev) => ev.type === "dart").length;
      clock = startedAt + Math.min(darts, 900) * 9_000 * (seats.length > 2 ? 1 : 1.3);
      await put(`/matches/${id}`, { game, out, legsToWin, players: seats.map((s) => s.player), events, startedAt });
      startedAt = clock + (3 + Math.floor(rng() * 6)) * 60_000;
    }
  }

  // --- training --------------------------------------------------------------------------------
  const sessions: { who: typeof alex; ago: number; mode: TrainingMode; options: TrainingOptions; p: number }[] = [
    { who: kim, ago: 24, mode: "clock", options: { ring: "single" }, p: 0.38 },
    { who: sam, ago: 21, mode: "bobs27", options: {}, p: 0.2 },
    { who: robin, ago: 17, mode: "clock", options: { ring: "double" }, p: 0.28 },
    { who: alex, ago: 14, mode: "checkout", options: { range: "41-100", dartsPerAttempt: 3 } satisfies CheckoutOptions, p: 0 },
    { who: kim, ago: 10, mode: "clock", options: { ring: "single" }, p: 0.46 },
    { who: robin, ago: 7, mode: "bobs27", options: {}, p: 0.3 },
    { who: sam, ago: 4, mode: "bobs27", options: {}, p: 0.26 },
    { who: alex, ago: 2, mode: "checkout", options: { range: "61-121", dartsPerAttempt: 9 } satisfies CheckoutOptions, p: 0 },
  ];
  const midnight = Math.floor(now / DAY) * DAY;
  for (const s of sessions) {
    const id = uuid(rng);
    const startedAt = midnight - s.ago * DAY + (17 + Math.floor(rng() * 4)) * HOUR + Math.floor(rng() * 50) * 60_000;
    const events = simulateTraining(id, s.mode, s.options, s.p, s.who.skill, rng);
    clock = startedAt + events.length * 8_000;
    await put(`/trainings/${id}`, { playerId: s.who.id, mode: s.mode, options: s.options, events, startedAt });
  }
}

/** Pil on one demo visitor's own database file (server-kit `createDemo` decides which). The demo user counts as admin here (app.ts), so visitors can try creating, renaming and deleting groups. */
export async function openDemo(file: string, fresh: boolean, config: Config): Promise<DemoInstance> {
  const db = createDb(file);
  if (fresh) {
    await seedPilDemo(db);
    // Seeding writes a few MB of WAL; fold it into the file so an open demo stays small on disk.
    db.$client.pragma("wal_checkpoint(TRUNCATE)");
  }
  // Nothing in Pil leaves the database file (no uploads, outside APIs or keys), so there is nothing else to turn off.
  const app = createApp(db, { ...config, authMode: "demo" }, { demo: true });
  return { fetch: app.fetch, close: () => db.$client.close() };
}
