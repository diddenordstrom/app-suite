import type { EventName, SkyEvent } from "./events";
import { addDays, local } from "./night";
import { textOf } from "./texts";

type Lang = "sv" | "en";
/** A title, and what to do with it in a line or two. In one place, since the app and the calendar say the same. */
const WORDS: Record<Lang, Record<EventName, [title: string, text: string]>> = {
  sv: {
    quadrantids: ["Kvadrantiderna", "Många stjärnfall på några få timmar. Flest natten mot {next}, kring {at}."],
    perseids: ["Perseiderna", "Sommarens stora stjärnfall, och det är varmt nog att ligga ute. Flest natten mot {next}, kring {at}."],
    geminids: ["Geminiderna", "Årets rikaste stjärnfall. De syns redan på kvällen, flest natten mot {next}, kring {at}."],
    sun: ["Solförmörkelse", "{n} % av solen täcks. Börjar {from}, mest kl {at}, slut {to}. Titta aldrig utan riktiga glasögon."],
    moonTotal: ["Total månförmörkelse", "Månen blir röd. Från {from} till {to}, mest kl {at}."],
    moonPart: ["Delvis månförmörkelse", "En bit av månen blir mörk. Från {from} till {to}, mest kl {at}."],
    near: ["{name} som närmast", "{name} är som ljusast på hela året och uppe hela natten."],
    mercury: ["Merkurius syns på kvällen", "Den knepigaste planeten. Lågt i väster strax efter solnedgången, högst omkring {best}."],
    newMoon: ["Mörkast, utan måne", "Bästa veckan för Vintergatan och Andromedagalaxen. Nymåne {best}."],
    lastDark: ["Sista riktigt mörka natten", "Sedan dröjer det till {back} innan det blir helt mörkt igen."],
    firstDark: ["Mörkret är tillbaka", "Första natten sedan våren som blir helt mörk. Nu börjar säsongen igen!"],
    aurora: ["Bästa tiden för norrsken", "Kring dagjämningen är chansen som störst. Vilken natt det blir vet ingen så här långt i förväg, så den dagen kommer en notis i stället."],
  },
  en: {
    quadrantids: ["The Quadrantids", "Many shooting stars in a few hours. Most on the night towards {next}, around {at}."],
    perseids: ["The Perseids", "The great shooting stars of summer, and warm enough to lie outside. Most on the night towards {next}, around {at}."],
    geminids: ["The Geminids", "The richest of the year. They show in the evening already, most on the night towards {next}, around {at}."],
    sun: ["Eclipse of the sun", "{n} % of the sun is covered. Begins {from}, most at {at}, over {to}. Never look without proper glasses."],
    moonTotal: ["Total eclipse of the moon", "The moon turns red. From {from} to {to}, most at {at}."],
    moonPart: ["Partial eclipse of the moon", "A part of the moon goes dark. From {from} to {to}, most at {at}."],
    near: ["{name} at its nearest", "{name} is at its brightest of the year and up all night."],
    mercury: ["Mercury shows in the evening", "The trickiest planet. Low in the west just after sunset, highest around {best}."],
    newMoon: ["Darkest, no moon", "The best week for the Milky Way and Andromeda. New moon {best}."],
    lastDark: ["The last truly dark night", "After this it takes until {back} before it gets fully dark again."],
    firstDark: ["The dark is back", "The first night since spring that gets fully dark. The season starts again!"],
    aurora: ["Best time for northern lights", "The chance is greatest around the equinox. Nobody knows which night this far ahead, so that day a notification comes instead."],
  },
};
/** What the moon does to shooting stars: nothing, a little or a lot. */
const MOON: Record<Lang, [string, string, string]> = {
  sv: ["Månen stör inte.", "Månen lyser lite i vägen.", "Månen lyser starkt i år, så räkna med färre."],
  en: ["The moon is no bother.", "The moon is a little in the way.", "The moon is bright this year, so expect fewer."],
};
export function eventWords(e: SkyEvent, lang: Lang): { title: string; text: string } {
  const day = (d: string) => new Date(`${d}T00:00:00Z`).toLocaleDateString(lang === "sv" ? "sv-SE" : "en-GB", { day: "numeric", month: "long", timeZone: "UTC" }), clock = (ms?: number) => (ms ? local(ms).time : "");
  const o: Record<string, string> = { name: e.item ? textOf(e.item, lang).name : "", at: clock(e.peak), from: clock(e.from), to: clock(e.until), best: day(e.best), next: day(addDays(e.date, 1)), back: e.back ? day(e.back) : "", n: String(Math.round((e.part ?? 0) * 10) * 10) };
  const fill = (s: string) => s.replace(/\{(\w+)\}/g, (_, k: string) => o[k] ?? ""), [title, text] = WORDS[lang][e.name];
  return { title: fill(title), text: [fill(text), ...(e.moon === undefined ? [] : [MOON[lang][e.moon < 0.3 ? 0 : e.moon > 0.7 ? 2 : 1]])].join(" ") };
}
