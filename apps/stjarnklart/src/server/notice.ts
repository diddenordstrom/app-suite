import type { Push, PushLang, PushMessage } from "@homelab/server-kit";
import { cloudMap } from "../shared/api";
import { at, createNight, local, type Night, nightOf, SPELL_MS, type Spell, suggest, type Suggestion } from "../shared/night";
import { placeOf } from "../shared/places";
import { textOf } from "../shared/texts";
import type { GetClouds } from "./clouds";
import type { Store } from "./store";

/** Told this long before it clears up, so there is time to dress, and the forecast is as fresh as it gets. */
const AHEAD_MS = 45 * 60_000;

const TEXT = {
  sv: { all: "Stjärnklart i kväll", gap: "Nu spricker molnen upp", span: "Klart från {from} till {to}.", best: "{name} är bäst kl {at} och inte tänd än." },
  en: { all: "Clear skies tonight", gap: "The clouds are about to part", span: "Clear from {from} to {to}.", best: "{name} is best at {at} and not lit yet." },
} as const;
const clock = (ms: number) => local(ms).time;

export function noticeText(night: Night, spell: Spell, s: Suggestion, lang: PushLang): PushMessage {
  const t = TEXT[lang], whole = night.dark && spell.from <= night.dark.from && spell.to >= night.dark.to;
  const body = `${t.span.replace("{from}", clock(spell.from)).replace("{to}", clock(spell.to))} ${t.best.replace("{name}", () => textOf(s.item.id, lang).name).replace("{at}", clock(night.steps[s.best.step]!.t))}`;
  return { title: whole ? t.all : t.gap, body, url: `/?sak=${s.item.id}`, tag: "stjarnklart" };
}

/**
 * Worth going out for, right now or within the hour? It must stay clear and dark for an hour, and something not found
 * yet must be at its best before the hour the person wants to be in by.
 */
export function worthIt(night: Night, found: ReadonlySet<string>, now: number, latest: string): { spell: Spell; suggestion: Suggestion } | null {
  const end = at(night.date, latest);
  if (!night.known || now > end) return null;
  for (const s of night.spells) {
    const from = Math.max(s.from, now), to = Math.min(s.to, end);
    if (s.from - now > AHEAD_MS || to - from < SPELL_MS) continue;
    const suggestion = suggest(night, found, { n: 1, within: { from, to } })[0];
    if (suggestion) return { spell: s, suggestion };
  }
  return null;
}

/** To everyone who has turned notifications on. At most once a night, and never when it is cloudy, when the clouds are unknown or when there is nothing left to find. */
export function createNotice(store: Store, clouds: GetClouds, push: Pick<Push, "subscribedUsers" | "sendTo">, now = Date.now) {
  async function tick() {
    const t = now(), time = local(t).time;
    if (time < "15:00" && time >= "08:00") return;
    for (const userId of push.subscribedUsers()) {
      const p = store.prefs(userId), place = placeOf(p.place), date = nightOf(t);
      if (!place || store.toldOn(userId) === date) continue;
      const night = createNight(date, place, cloudMap(await clouds(place)));
      const go = worthIt(night, new Set(store.finds(userId).map((f) => f.id)), t, p.latest);
      if (!go) continue;
      // Marked first: better one missed than the same one again and again.
      store.setTold(userId, date);
      await push.sendTo(userId, (lang) => noticeText(night, go.spell, go.suggestion, lang));
    }
  }
  return { tick };
}
