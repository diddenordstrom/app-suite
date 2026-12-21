import type { ISODate } from "./dates";
import { HALF_KM, MARATHON_KM } from "./distances";

/*
 * Classic races to pick from instead of typing them (docs/decisions/fartlek-race-catalog.md). Written by hand and
 * shipped with the app: no open race calendar API exists (RaceID and Svensk Friidrott have none), and scraping one
 * would break with its site. Each date was read from the organiser or a listing confirmed by them; a race whose next
 * date isn't out yet has none, and the runner fills it in. Add the coming year's dates once a year.
 */

export interface CatalogRace {
  id: string;
  name: string;
  city: string;
  /** The city centre, two decimals (about 1 km): all that is ever sent to the weather service for a race. */
  lat: number;
  lon: number;
  distanceKm: number;
  /** The organiser's site, where the runner checks the date and signs up. */
  url?: string;
  /** Race days, oldest first. Only dates the organiser has published. */
  dates: ISODate[];
  /** The month it is usually run (1–12), shown while the next date isn't out. */
  month: number;
}

export const RACE_CATALOG: CatalogRace[] = [
  { id: "goteborgsvarvet", name: "Göteborgsvarvet", city: "Göteborg", lat: 57.71, lon: 11.97, distanceKm: HALF_KM, url: "https://www.goteborgsvarvet.se", dates: ["2027-05-22"], month: 5 },
  { id: "varvetmilen-goteborg", name: "Varvetmilen Göteborg", city: "Göteborg", lat: 57.71, lon: 11.97, distanceKm: 10, url: "https://www.goteborgsvarvet.se", dates: ["2027-04-10"], month: 4 },
  { id: "varvetmilen-malmo", name: "Varvetmilen Malmö", city: "Malmö", lat: 55.60, lon: 13.00, distanceKm: 10, url: "https://www.goteborgsvarvet.se", dates: ["2027-04-17"], month: 4 },
  { id: "varvetmilen-jonkoping", name: "Varvetmilen Jönköping", city: "Jönköping", lat: 57.78, lon: 14.16, distanceKm: 10, url: "https://www.goteborgsvarvet.se", dates: ["2027-04-04"], month: 4 },
  { id: "jonkoping-marathon", name: "Jönköping Marathon", city: "Jönköping", lat: 57.78, lon: 14.16, distanceKm: MARATHON_KM, dates: ["2027-08-28"], month: 8 },
  { id: "jonkoping-halvmarathon", name: "Jönköping Halvmarathon", city: "Jönköping", lat: 57.78, lon: 14.16, distanceKm: HALF_KM, dates: ["2027-08-28"], month: 8 },
  { id: "goteborg-marathon", name: "Göteborg Marathon", city: "Göteborg", lat: 57.71, lon: 11.97, distanceKm: MARATHON_KM, dates: [], month: 10 },
  { id: "varruset-goteborg", name: "Vårruset Göteborg", city: "Göteborg", lat: 57.71, lon: 11.97, distanceKm: 5, url: "https://www.varruset.se", dates: [], month: 5 },
  { id: "stockholm-marathon", name: "Stockholm Marathon", city: "Stockholm", lat: 59.33, lon: 18.07, distanceKm: MARATHON_KM, url: "https://www.stockholmmarathon.se", dates: ["2027-05-29"], month: 5 },
  { id: "stockholm-halvmarathon", name: "Stockholm Halvmarathon", city: "Stockholm", lat: 59.33, lon: 18.07, distanceKm: HALF_KM, url: "https://www.stockholmhalvmarathon.se", dates: ["2027-08-21"], month: 8 },
  { id: "midnattsloppet-stockholm", name: "Midnattsloppet Stockholm", city: "Stockholm", lat: 59.33, lon: 18.07, distanceKm: 10, url: "https://midnattsloppet.com", dates: ["2027-08-14"], month: 8 },
  { id: "tjejmilen", name: "Tjejmilen", city: "Stockholm", lat: 59.33, lon: 18.07, distanceKm: 10, url: "https://www.tjejmilen.se", dates: [], month: 9 },
  { id: "lidingoloppet-varmilen", name: "Lidingöloppet Vårmilen", city: "Lidingö", lat: 59.37, lon: 18.14, distanceKm: 10, url: "https://lidingoloppet.se", dates: ["2027-04-24"], month: 4 },
  { id: "lidingoloppet", name: "Lidingöloppet", city: "Lidingö", lat: 59.37, lon: 18.14, distanceKm: 30, url: "https://lidingoloppet.se", dates: [], month: 9 },
  { id: "copenhagen-marathon", name: "Copenhagen Marathon", city: "København", lat: 55.68, lon: 12.57, distanceKm: MARATHON_KM, url: "https://www.copenhagenmarathon.dk", dates: ["2027-05-09"], month: 5 },
  { id: "helsinki-city-marathon", name: "Helsinki City Marathon", city: "Helsingfors", lat: 60.17, lon: 24.94, distanceKm: MARATHON_KM, url: "https://helsinkicityrun.fi", dates: ["2027-05-08"], month: 5 },
  { id: "oslo-maraton", name: "Oslo Maraton", city: "Oslo", lat: 59.91, lon: 10.75, distanceKm: MARATHON_KM, url: "https://www.oslomaraton.no", dates: [], month: 9 },
];

export interface CatalogHit { race: CatalogRace; /** The next race day after today, or null while it isn't out. */ date: ISODate | null }

/** The next race day after `today`, or null when none is published. */
export const nextDate = (r: CatalogRace, today: ISODate): ISODate | null => r.dates.find((d) => d > today) ?? null;

/** Lower case without accents, so "goteborg" finds "Göteborg". */
const fold = (s: string) => s.toLocaleLowerCase("sv").normalize("NFD").replace(/\p{M}/gu, "");

/**
 * Races whose name or city holds every word of `query`, races with a date first (soonest first), then those still
 * without one. An empty query lists the soonest.
 */
export function findRaces(query: string, today: ISODate, limit = 6, catalog = RACE_CATALOG): CatalogHit[] {
  const words = fold(query).split(/\s+/).filter(Boolean);
  return catalog
    .filter((r) => words.every((w) => fold(`${r.name} ${r.city}`).includes(w)))
    .map((race) => ({ race, date: nextDate(race, today) }))
    .filter((h) => h.date || words.length > 0)
    .sort((a, b) => (a.date && b.date ? a.date.localeCompare(b.date) : a.date ? -1 : b.date ? 1 : a.race.name.localeCompare(b.race.name, "sv")))
    .slice(0, limit);
}

/**
 * The catalogue race a runner's own race is: the same distance (within 300 m) and a name that holds, or is held by,
 * the catalogue name ("Stockholm Marathon 2027" is "Stockholm Marathon"). Null for a race not in the catalogue.
 */
export function matchCatalog(name: string, distanceKm: number, catalog = RACE_CATALOG): CatalogRace | null {
  const n = fold(name).trim();
  if (!n) return null;
  return catalog.find((r) => Math.abs(r.distanceKm - distanceKm) <= 0.3 && (n.includes(fold(r.name)) || fold(r.name).includes(n))) ?? null;
}
