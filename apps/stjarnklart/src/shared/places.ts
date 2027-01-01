/** Where one stands: a town from the list, or the phone's own position to about a kilometre, which is as fine as the clouds are known. `east`: how far east of true north a compass points there, in degrees (2027, rounded). */
export interface Place { id: string; name: string; lat: number; lon: number; east: number }
export const PLACES: Place[] = [
  { id: "boras", name: "Borås", lat: 57.72, lon: 12.94, east: 5 },
  { id: "falun", name: "Falun", lat: 60.61, lon: 15.63, east: 6.5 },
  { id: "gavle", name: "Gävle", lat: 60.67, lon: 17.14, east: 7 },
  { id: "goteborg", name: "Göteborg", lat: 57.71, lon: 11.97, east: 4.5 },
  { id: "halmstad", name: "Halmstad", lat: 56.67, lon: 12.86, east: 5 },
  { id: "jonkoping", name: "Jönköping", lat: 57.78, lon: 14.16, east: 5.5 },
  { id: "kalmar", name: "Kalmar", lat: 56.66, lon: 16.36, east: 6.5 },
  { id: "karlstad", name: "Karlstad", lat: 59.38, lon: 13.5, east: 5.5 },
  { id: "kiruna", name: "Kiruna", lat: 67.86, lon: 20.23, east: 11 },
  { id: "linkoping", name: "Linköping", lat: 58.41, lon: 15.62, east: 6.5 },
  { id: "lulea", name: "Luleå", lat: 65.58, lon: 22.15, east: 11 },
  { id: "malmo", name: "Malmö", lat: 55.6, lon: 13, east: 5 },
  { id: "norrkoping", name: "Norrköping", lat: 58.59, lon: 16.19, east: 6.5 },
  { id: "stockholm", name: "Stockholm", lat: 59.33, lon: 18.07, east: 7.5 },
  { id: "sundsvall", name: "Sundsvall", lat: 62.39, lon: 17.31, east: 7.5 },
  { id: "umea", name: "Umeå", lat: 63.83, lon: 20.26, east: 9.5 },
  { id: "uppsala", name: "Uppsala", lat: 59.86, lon: 17.64, east: 7.5 },
  { id: "visby", name: "Visby", lat: 57.64, lon: 18.29, east: 7.5 },
  { id: "vasteras", name: "Västerås", lat: 59.61, lon: 16.55, east: 7 },
  { id: "vaxjo", name: "Växjö", lat: 56.88, lon: 14.81, east: 5.5 },
  { id: "orebro", name: "Örebro", lat: 59.27, lon: 15.21, east: 6.5 },
  { id: "ostersund", name: "Östersund", lat: 63.18, lon: 14.64, east: 6.5 },
];
const BY = new Map(PLACES.map((p) => [p.id, p]));
export const DEFAULT_PLACE = "stockholm";
/** Times and towns here are Swedish, so a position of one's own has to be in the neighbourhood. */
const NEAR = { lat: [54, 72], lon: [4, 32] } as const;
/** A position as it is kept: "57.70,11.97". Null when it is too far away. */
export function hereId(lat: number, lon: number): string | null {
  if (!(lat >= NEAR.lat[0] && lat <= NEAR.lat[1] && lon >= NEAR.lon[0] && lon <= NEAR.lon[1])) return null;
  return `${lat.toFixed(2)},${lon.toFixed(2)}`;
}
export const isHere = (id: string) => id.includes(",");
/** The list's compass values drawn out to the places between; within a degree of them, and the compass is set against the sky anyway. */
const eastAt = (lat: number, lon: number) => Math.round((-12.4 + 0.194 * lat + 0.473 * lon) * 2) / 2;
export function placeOf(id: unknown): Place | undefined {
  if (typeof id !== "string") return undefined;
  const m = /^(\d{2}\.\d{2}),(\d{1,2}\.\d{2})$/.exec(id);
  if (!m) return BY.get(id);
  const lat = Number(m[1]), lon = Number(m[2]);
  return hereId(lat, lon) === id ? { id, name: id.replace(",", ", "), lat, lon, east: eastAt(lat, lon) } : undefined;
}
