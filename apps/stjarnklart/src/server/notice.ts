import type { Push, PushLang, PushMessage } from "@homelab/server-kit";
import { cloudMap } from "../shared/api";
import { addDays, at, createNight, local, type Night, nightOf, SPELL_MS, type Spell, suggest, type Suggestion } from "../shared/night";
import { hereId, placeOf } from "../shared/places";
import { darkest, type SpotNight, trip } from "../shared/spots";
import { textOf } from "../shared/texts";
import type { GetClouds } from "./clouds";
import { passes, within, type Pass } from "../shared/station";
import type { GetStation } from "./station";
import { type Rare, rareTonight, seenThrough, sunEclipse, wantsDark } from "../shared/rare";
import type { GetAurora } from "./aurora";
import { faintest, lightIndex } from "../shared/light";
import type { GetLight } from "./light";
import type { Store } from "./store";

/** Told this long before it clears up, so there is time to dress, and the forecast is as fresh as it gets. */
const AHEAD_MS = 45 * 60_000;

const TEXT = {
  sv: { all: "Stjärnklart i kväll", gap: "Nu spricker molnen upp", span: "Klart från {from} till {to}.", best: "{name} är bäst kl {at} och inte tänd än.", station: "Rymdstationen glider förbi kl {at}.",
    sol: "Solförmörkelse i morgon", solBody: "Från {from} till {to}, mest kring {at}. Leta fram riktiga solglasögon för förmörkelser redan i kväll.",
    aur: "Norrsken i natt?", ecl: "Månen blir röd i natt", bite: "Månförmörkelse i natt", met: "{shower} i natt", quadrantids: "Kvadrantiderna", perseids: "Perseiderna", geminids: "Geminiderna",
    rare: "Sällsynt, och klart från {from} till {to}. Bäst kring {at}.", darker: "Åk gärna till en mörkare plats.", darkerTo: "Åk gärna till {spot}.", trip: "Åk till {spot} för {names}.", and: " och " },
  en: { all: "Clear skies tonight", gap: "The clouds are about to part", span: "Clear from {from} to {to}.", best: "{name} is best at {at} and not lit yet.", station: "The space station glides past at {at}.",
    sol: "Solar eclipse tomorrow", solBody: "From {from} to {to}, most of it around {at}. Find your eclipse glasses tonight.",
    aur: "Northern lights tonight?", ecl: "The moon turns red tonight", bite: "Lunar eclipse tonight", met: "The {shower} tonight", quadrantids: "Quadrantids", perseids: "Perseids", geminids: "Geminids",
    rare: "Rare, and clear from {from} to {to}. Best around {at}.", darker: "Go somewhere darker if you can.", darkerTo: "Go to {spot} if you can.", trip: "Go to {spot} for {names}.", and: " and " },
} as const;
const clock = (ms: number) => local(ms).time;

export function noticeText(night: Night, spell: Spell, s: Suggestion, lang: PushLang, pass?: Pass, go?: ReturnType<typeof trip>): PushMessage {
  const t = TEXT[lang], whole = night.dark && spell.from <= night.dark.from && spell.to >= night.dark.to;
  const body = `${t.span.replace("{from}", clock(spell.from)).replace("{to}", clock(spell.to))} ${t.best.replace("{name}", () => textOf(s.item.id, lang).name).replace("{at}", clock(night.steps[s.best.step]!.t))}`;
  const station = pass ? ` ${t.station.replace("{at}", clock(pass.from.t))}` : "";
  const names = go?.items.slice(0, 2).map((x) => textOf(x.id, lang).name).join(t.and);
  const away = go ? ` ${t.trip.replace("{spot}", () => go.spot.name).replace("{names}", () => names!)}` : "";
  return { title: whole ? t.all : t.gap, body: body + away + station, url: `/?sak=${s.item.id}`, tag: "stjarnklart" };
}

export function rareText(r: Rare, clear: Spell, index: number | null, lang: PushLang, to: string | null = null): PushMessage {
  const t = TEXT[lang], title = r.item === "ecl" ? (r.total ? t.ecl : t.bite) : r.item === "met" ? t.met.replace("{shower}", t[r.shower!]) : t.aur;
  const best = Math.min(clear.to, Math.max(clear.from, r.best));
  return { title, body: `${t.rare.replace("{from}", clock(clear.from)).replace("{to}", clock(clear.to)).replace("{at}", clock(best))}${wantsDark(r, index) ? ` ${to ? t.darkerTo.replace("{spot}", () => to) : t.darker}` : ""}`, url: `/?sak=${r.item}`, tag: "stjarnklart-rare" };
}
/** An eclipse is short; the others need time for the eyes and for luck. */
const ENOUGH_MS = { ecl: 20 * 60_000, aur: SPELL_MS, met: SPELL_MS, sol: 0 };
/** The evening before, whatever the clouds look like: the glasses take time to find, and clouds can have holes by day. */
const EVE = "18:00";
export function sunText(r: Rare, lang: PushLang): PushMessage {
  const t = TEXT[lang];
  return { title: t.sol, body: t.solBody.replace("{from}", clock(r.from)).replace("{to}", clock(r.to)).replace("{at}", clock(r.best)), url: "/?sak=sol", tag: "stjarnklart-rare" };
}
/**
 * Something that is only tonight, told a while before it can be seen, or at the latest hour the person wants to be told
 * if it comes after that: whether to stay up for it is for them to say. It counts although it has been found before.
 */
export function rareNow(all: Rare[], night: Night, now: number, latest: string): { rare: Rare; clear: Spell } | null {
  const end = at(night.date, latest);
  if (!night.known || now > end) return null;
  for (const rare of all) {
    const clear = seenThrough(rare, night);
    if (!clear || clear.to - Math.max(clear.from, now) < ENOUGH_MS[rare.item]) continue;
    if (now >= Math.min(clear.from - AHEAD_MS, end - AHEAD_MS)) return { rare, clear };
  }
  return null;
}

/**
 * Worth going out for, right now or within the hour? It must stay clear and dark for an hour, and something not found
 * yet must be at its best before the hour the person wants to be in by.
 */
export function worthIt(night: Night, found: ReadonlySet<string>, now: number, latest: string, limit: number | null = null): { spell: Spell; suggestion: Suggestion } | null {
  const end = at(night.date, latest);
  if (!night.known || now > end) return null;
  for (const s of night.spells) {
    const from = Math.max(s.from, now), to = Math.min(s.to, end);
    if (s.from - now > AHEAD_MS || to - from < SPELL_MS) continue;
    const suggestion = suggest(night, found, { n: 1, limit, within: { from, to } })[0];
    if (suggestion) return { spell: s, suggestion };
  }
  return null;
}

/** To everyone who has turned notifications on. At most once a night, and once more for something rare; never when it is cloudy, when the clouds are unknown or when there is nothing left to find. */
export function createNotice(store: Store, clouds: GetClouds, station: GetStation, light: GetLight, aurora: GetAurora, push: Pick<Push, "subscribedUsers" | "sendTo">, now = Date.now) {
  async function tick() {
    const t = now(), time = local(t).time;
    if (time < "15:00" && time >= "08:00") return;
    for (const userId of push.subscribedUsers()) {
      const p = store.prefs(userId), place = placeOf(p.place), date = nightOf(t), told = store.toldOn(userId);
      if (!place || told === `${date}!`) continue;
      if (time >= EVE) {
        const sun = sunEclipse(at(addDays(date, 1), "00:00"), 1, place);
        if (sun) { store.setTold(userId, `${date}!`); await push.sendTo(userId, (lang) => sunText(sun, lang)); continue; }
      }
      const night = createNight(date, place, cloudMap(await clouds(place)));
      const spots = async (): Promise<SpotNight[]> => Promise.all(store.spots(userId).map(async (spot) => { const p = placeOf(hereId(spot.lat, spot.lon))!; return { spot, ratio: await light(p), night: createNight(date, p, cloudMap(await clouds(p))) }; }));
      const ratio = await light(place), rare = rareNow(rareTonight(night, place, await aurora()), night, t, p.latest);
      if (rare) {
        const to = darkest(await spots(), ratio);
        store.setTold(userId, `${date}!`);
        await push.sendTo(userId, (lang) => rareText(rare.rare, rare.clear, ratio === null ? null : lightIndex(ratio), lang, to?.name));
        continue;
      }
      if (told === date) continue;
      const go = worthIt(night, new Set(store.finds(userId).map((f) => f.id)), t, p.latest, ratio === null ? null : faintest(ratio));
      if (!go) continue;
      const tle = await station(), spell = { from: Math.max(t, go.spell.from), to: Math.min(go.spell.to, at(date, p.latest)) };
      const pass = tle ? within(passes(tle, place, spell.from, spell.to + 10 * 60_000), spell)[0] : undefined;
      const away = ratio === null ? null : trip(await spots(), faintest(ratio), new Set(store.finds(userId).map((f) => f.id)), spell);
      // Marked first: better one missed than the same one again and again.
      store.setTold(userId, date);
      await push.sendTo(userId, (lang) => noticeText(night, go.spell, go.suggestion, lang, pass, away));
    }
  }
  return { tick };
}
