import { describe, expect, it } from "vitest";
import { CODE, FILM_COST, GOAL, LIVES, MAX_PLAYERS, type Room } from "../shared/api";
import { createApp, CREATE_LIMIT, KEEP, sweep, UNKNOWN_LIMIT } from "./app";
import { createDb } from "./db";
import { rooms } from "./db/schema";
import { FILMS } from "./films";
import { fits, type Game } from "./game";

const film = (id: string) => FILMS.find((f) => f.id === id)!;

function setup() {
  let clock = 1_800_000_000_000;
  const db = createDb(":memory:"), app = createApp(db, { now: () => clock, heartbeatMs: 20 });
  const call = async (method: string, path: string, key: string | null, body?: unknown) => {
    const res = await app.request(`/api/rooms${path}`, { method, headers: { "content-type": "application/json", ...(key ? { "x-key": key } : {}) }, body: body === undefined ? undefined : JSON.stringify(body) });
    return { status: res.status, body: (await res.json()) as Room & { error?: string; key: string; code: string } };
  };
  const stored = (code: string) => db.select().from(rooms).all().find((r) => r.code === code)!.game;
  const change = (code: string, f: (g: Game) => void) => { const g = stored(code); f(g); db.update(rooms).set({ game: g }).run(); };
  /** A game with these players, and what each phone can do in it. */
  const game = async (names: string[], mode = "music") => {
    const { code, key: host } = (await call("POST", "", null, { mode })).body;
    const keys: string[] = [];
    for (const name of names) keys.push((await call("POST", `/${code}/players`, null, { name })).body.key);
    // Two films from the same year may lie either way, so there would be no wrong place to put the second: one of each year.
    change(code, (g) => {
      const years = new Set(g.players.flatMap((p) => p.timeline).map((id) => film(id).year));
      g.deck = g.deck.filter((id) => { const { year } = film(id), fresh = !years.has(year); years.add(year); return fresh; });
    });
    const act = (key: string | null, what: string, body: object = {}) => call("POST", `/${code}/${what}`, key, body);
    const see = async (key: string | null) => (await call("GET", `/${code}`, key)).body;
    /** A place that is right, or one that is wrong, for whoever has the key. */
    const slot = (key: string, right: boolean) => {
      const g = stored(code), p = g.players.find((q) => q.token === key)!;
      return Array.from({ length: p.timeline.length + 1 }, (_, i) => i).find((i) => fits(p.timeline, i, film(g.current!).year) === right)!;
    };
    const play = async (key: string, round: number, right: boolean, said: object = {}) => {
      await act(key, "place", { round, slot: slot(key, right) });
      return act(key, "answer", { round, film: "", director: "", music: "", ...said });
    };
    return { code, host, keys, act, see, slot, play };
  };
  return { db, app, call, game, stored, change, at: (ms: number) => { clock += ms; } };
}

describe("a game together", () => {
  it("is joined with a code, and runs from the main phone only", async () => {
    const { game } = setup(), g = await game(["Maja", "Elias"]), [maja] = g.keys;
    expect(g.code).toMatch(CODE);
    const lobby = await g.see(maja);
    expect(lobby.players.map((p) => [p.name, p.films, p.color])).toEqual([["Maja", 1, 0], ["Elias", 1, 1]]);
    expect(lobby.host).toBeNull();
    expect((await g.act(maja, "begin", { round: 0 })).status).toBe(403);
    expect((await g.act(null, "begin", { round: 0 })).status).toBe(403);
    expect((await g.act(g.host, "begin", { round: 0 })).body.phase).toBe("guess");
    // A second press on the same button starts nothing.
    expect((await g.act(g.host, "begin", { round: 0 })).body.error).toBe("late");
  });

  it("tells no player or TV what is played until the round is over", async () => {
    const { game, stored } = setup(), g = await game(["Maja", "Elias"]), [maja, elias] = g.keys;
    await g.act(g.host, "begin", { round: 0 });
    const f = film(stored(g.code).current!);
    for (const key of [maja, elias, null]) {
      const raw = JSON.stringify(await g.see(key));
      for (const secret of [f.track, f.en, f.directors[0], stored(g.code).deck[0]]) expect(raw).not.toContain(`"${secret}"`);
    }
    expect((await g.see(g.host)).host?.track).toBe(f.track);
    await g.play(maja, 1, true);
    expect((await g.see(maja)).answer).toBeNull();
    await g.play(elias, 1, false);
    const after = await g.see(maja);
    expect(after.phase).toBe("reveal");
    expect(after.answer?.year).toBe(f.year);
    expect(after.players.map((p) => [p.right, p.films])).toEqual([[true, 2], [false, 1]]);
    expect(after.me?.timeline.map((c) => c.year)).toEqual([...after.me!.timeline.map((c) => c.year)].sort());
  });

  it("gives a ticket for film and director, and one for the music", async () => {
    const { game, stored } = setup(), g = await game(["A", "B", "C", "D"]), [a, b, c, d] = g.keys;
    await g.act(g.host, "begin", { round: 0 });
    const f = film(stored(g.code).current!);
    await g.play(a, 1, true, { film: f.sv, director: f.directors[0], music: f.music[0] });
    await g.play(b, 1, false, { film: f.en, director: f.directors[0] });
    await g.play(c, 1, true, { director: f.directors[0] });
    await g.play(d, 1, true, { music: f.music[0] });
    expect((await g.see(null)).players.map((p) => p.tickets)).toEqual([2, 1, 0, 1]);
  });

  it("shows the film and asks only for the director in the easy mode", async () => {
    const { game, stored } = setup(), g = await game(["A"], "title");
    await g.act(g.host, "begin", { round: 0 });
    const f = film(stored(g.code).current!), seen = await g.see(g.keys[0]);
    expect(seen.title).toEqual({ sv: f.sv, en: f.en });
    expect(JSON.stringify(seen)).not.toContain(f.directors[0]);
    expect((await g.see(g.host)).host).toEqual({ track: null, next: null });
    await g.play(g.keys[0], 1, true, { director: f.directors[0] });
    expect((await g.see(null)).players[0].tickets).toBe(1);
  });

  it("sells the decade, and a film that was put in the wrong place", async () => {
    const { game, stored, change } = setup(), g = await game(["A", "B"]), [a, b] = g.keys;
    await g.act(g.host, "begin", { round: 0 });
    expect((await g.act(a, "hint", { round: 1 })).body.error).toBe("poor");
    change(g.code, (x) => { x.players[0].tickets = FILM_COST + 1; });
    const year = film(stored(g.code).current!).year;
    expect((await g.act(a, "hint", { round: 1 })).body.me?.decade).toBe(Math.floor(year / 10) * 10);
    expect((await g.act(a, "hint", { round: 1 })).body.error).toBe("late");
    await g.play(a, 1, false);
    await g.play(b, 1, false);
    const bought = (await g.act(a, "buy", { round: 1 })).body;
    expect([bought.players[0].films, bought.players[0].tickets, bought.players[0].right]).toEqual([2, 0, true]);
    const years = bought.me!.timeline.map((c) => c.year);
    expect(years).toEqual([...years].sort());
    expect((await g.act(a, "buy", { round: 1 })).body.error).toBe("late");
    expect((await g.act(b, "buy", { round: 1 })).body.error).toBe("poor");
  });

  it("can go on without one who has put the phone away, but only for one who has answered", async () => {
    const { game } = setup(), g = await game(["A", "B"]), [a, b] = g.keys;
    await g.act(g.host, "begin", { round: 0 });
    expect((await g.act(b, "hurry", { round: 1 })).body.error).toBe("late");
    await g.play(a, 1, true);
    const r = (await g.act(a, "hurry", { round: 1 })).body;
    expect([r.phase, r.players[1].right, r.players[1].films]).toEqual(["reveal", null, 1]);
    expect((await g.see(b)).me?.result).toBeNull();
    expect((await g.act(b, "place", { round: 1, slot: 0 })).body.error).toBe("late");
  });

  it("changes a film that can't be played, and gives the hint back", async () => {
    const { game, change, stored } = setup(), g = await game(["A"]), [a] = g.keys;
    await g.act(g.host, "begin", { round: 0 });
    change(g.code, (x) => { x.players[0].tickets = 1; });
    await g.act(a, "hint", { round: 1 });
    const before = stored(g.code).current;
    const r = (await g.act(g.host, "skip", { round: 1 })).body;
    expect([r.round, r.players[0].tickets]).toEqual([2, 1]);
    expect(stored(g.code).current).not.toBe(before);
    expect((await g.act(a, "place", { round: 1, slot: 0 })).body.error).toBe("late");
  });

  it("ends when someone has ten films, and starts over with the same people", async () => {
    const { game } = setup(), g = await game(["A", "B"]), [a, b] = g.keys;
    for (let round = 1; round < GOAL; round++) {
      expect((await g.act(g.host, "begin", { round: round - 1 })).status).toBe(200);
      await g.play(a, round, true);
      await g.play(b, round, false);
    }
    const end = await g.see(a);
    expect([end.phase, end.winners]).toEqual(["over", [end.me!.id]]);
    expect((await g.act(g.host, "begin", { round: GOAL - 1 })).body.error).toBe("late");
    const next = (await g.act(g.host, "again", { mode: "title" })).body;
    expect([next.phase, next.mode, next.players.map((p) => p.films)]).toEqual(["lobby", "title", [1, 1]]);
  });

  it("lets people in late and out early", async () => {
    const { game, call } = setup(), g = await game(["A", "B"]), [a, b] = g.keys;
    await g.act(g.host, "begin", { round: 0 });
    expect((await call("POST", `/${g.code}/players`, null, { name: " a " })).body.error).toBe("duplicate");
    const c = (await call("POST", `/${g.code}/players`, null, { name: "C" })).body.key;
    await g.play(a, 1, true);
    await g.play(c, 1, true);
    // The only one who was waited for leaves.
    expect((await g.act(b, "leave")).status).toBe(200);
    expect((await g.see(a)).phase).toBe("reveal");
    expect((await g.see(b)).me).toBeNull();
    for (let i = 2; i < MAX_PLAYERS; i++) expect((await call("POST", `/${g.code}/players`, null, { name: `N${i}` })).status).toBe(201);
    expect((await call("POST", `/${g.code}/players`, null, { name: "Z" })).body.error).toBe("full");
  });
});

describe("a game alone", () => {
  it("starts at once, needs one key, and is over after three misses", async () => {
    const { call, stored } = setup();
    const { code, key } = (await call("POST", "", null, { mode: "title", solo: true })).body;
    const act = (what: string, body: object) => call("POST", `/${code}/${what}`, key, body);
    expect((await call("POST", `/${code}/players`, null, { name: "B" })).body.error).toBe("full");
    let r = (await call("GET", `/${code}`, key)).body;
    expect([r.phase, r.round, r.me?.lives]).toEqual(["guess", 1, LIVES]);
    const guess = async (right: boolean) => {
      const g = stored(code), line = g.players[0].timeline;
      const slot = Array.from({ length: line.length + 1 }, (_, i) => i).find((i) => fits(line, i, film(g.current!).year) === right)!;
      await act("place", { round: g.round, slot });
      return (await act("answer", { round: g.round, film: "", director: right ? film(g.current!).directors[0] : "", music: "" })).body;
    };
    // Past ten films: alone there is no goal.
    for (let i = 1; i <= GOAL + 1; i++) { r = await guess(true); expect(r.phase).toBe("reveal"); await act("begin", { round: r.round }); }
    for (let i = 1; i <= LIVES; i++) { r = await guess(false); if (i < LIVES) await act("begin", { round: r.round }); }
    expect([r.phase, r.me?.lives, r.players[0].films]).toEqual(["over", 0, GOAL + 2]);
    // Three tickets take the last miss back.
    r = (await act("buy", { round: r.round })).body;
    expect([r.phase, r.me?.lives, r.players[0].films]).toEqual(["reveal", 1, GOAL + 3]);
    expect((await act("begin", { round: r.round })).body.phase).toBe("guess");
  });
});

describe("the server", () => {
  it("turns down what it doesn't understand", async () => {
    const { call, game } = setup(), g = await game(["A"]), [a] = g.keys;
    expect((await call("POST", "", null, { mode: "x" })).body.error).toBe("invalid");
    expect((await call("POST", `/${g.code}/players`, null, { name: "x".repeat(19) })).body.error).toBe("invalid");
    await g.act(g.host, "begin", { round: 0 });
    for (const slot of [-1, 3, 0.5, "0", null]) expect((await g.act(a, "place", { round: 1, slot })).body.error).toBe("invalid");
    expect((await g.act(a, "answer", { round: 1, film: "", director: "", music: "" })).body.error).toBe("late");
  });
  it("forgets a game a day after the last press", async () => {
    const { db, game, call, at } = setup(), g = await game(["A"]);
    at(KEEP - 1);
    await g.act(g.host, "begin", { round: 0 });
    at(KEEP - 1);
    expect((await call("GET", `/${g.code}`, null)).status).toBe(200);
    at(1);
    expect((await call("GET", `/${g.code}`, null)).body.error).toBe("gone");
    sweep(db, 1_800_000_000_000 + 2 * KEEP);
    expect(db.select().from(rooms).all()).toHaveLength(0);
  });
  it("stops one who guesses codes, or makes a lot of games", async () => {
    const { call, game } = setup(), g = await game([]);
    for (let i = 1; i < CREATE_LIMIT.max; i++) expect((await call("POST", "", null, { mode: "music" })).status).toBe(201);
    expect((await call("POST", "", null, { mode: "music" })).status).toBe(429);
    for (let i = 0; i < UNKNOWN_LIMIT.max; i++) expect((await call("GET", "/nope", null)).status).toBe(404);
    expect((await call("GET", "/nope", null)).status).toBe(429);
    expect((await call("GET", `/${g.code}`, null)).status).toBe(200);
  });
  it("sends the game on the stream, and again when it changes", async () => {
    const { app, game } = setup(), g = await game(["A"]);
    const res = await app.request(`/api/rooms/${g.code}/live?key=${g.keys[0]}`), reader = res.body!.getReader(), text = new TextDecoder();
    let got = "";
    const until = async (s: string) => { while (!got.includes(s)) { const { value, done } = await reader.read(); if (done) throw new Error("ended"); got += text.decode(value); } };
    await until('"phase":"lobby"');
    await until(": ping");
    await g.act(g.host, "begin", { round: 0 });
    await until('"phase":"guess"');
    expect(got).toContain('"me":{');
    await reader.cancel();
  });
});
