import { useEffect, useState } from "react";
import { readGrid, type Grid, type GridInfo } from "@/shared/heights";
import { readAlone, type Alone, type Country } from "@/shared/parks";
import { grids, type PlaceId } from "@/shared/places";
import type { Star } from "@/shared/sky";
import type { Glyphs } from "@/shared/text";

/** Fetched once and kept; one that failed is fetched again the next time. */
const kept = new Map<string, Promise<unknown>>();
function once<T>(key: string, make: () => Promise<T>): Promise<T> {
  const had = kept.get(key) as Promise<T> | undefined;
  if (had) return had;
  const made = make();
  kept.set(key, made);
  made.catch(() => kept.delete(key));
  return made;
}
async function get(url: string): Promise<Response> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${url}: ${res.status}`);
  return res;
}

export const loadGlyphs = () => once("glyphs", async () => (await get("/glyphs.json")).json() as Promise<Glyphs>);
export const loadGrid = (id: PlaceId, part: "near" | "far") => once(`${id}-${part}`, () => unpacked(`${id}-${part}`, grids(id)[part]));
/** Sweden and its national parks. */
export const loadCountry = () => once("country", async () => {
  const country = (await (await get("/places/nationalparker.json")).json()) as Country;
  return { ...country, heights: { ...(await unpacked("nationalparker", country.grid)), outline: country.outline } };
});
/** The stars that can be seen without a telescope, the brightest first. */
export const loadStars = () => once("stars", async () => (await (await get("/places/stars.json")).json()) as Star[]);
/** Those around a sign: a small one has fainter ones too, or its sky would be empty. */
export const loadAround = () => once("stars-near", async () => {
  const [all, near] = await Promise.all([loadStars(), get("/places/stars-near.json").then((r) => r.json() as Promise<Record<string, Star[]>>)]);
  return (id: string): readonly Star[] => (near[id] ? [...all, ...near[id]] : all);
});
/** The same parks one by one. */
export const loadAlone = () => once("alone", async () => {
  const parks = (await (await get("/places/nationalparker-alla.json")).json()) as Alone[];
  return { parks, grids: readAlone(parks, await bytes("nationalparker-alla")) };
});
const unpacked = async (file: string, info: GridInfo): Promise<Grid> => readGrid(info, await bytes(file));
async function bytes(file: string): Promise<ArrayBuffer> {
  const packed = await (await get(`/places/${file}.bin.gz`)).arrayBuffer();
  // Some servers say what .gz is, and then the browser has unpacked it already.
  const head = new Uint8Array(packed, 0, 2), zipped = head[0] === 0x1f && head[1] === 0x8b;
  return zipped ? new Response(new Blob([packed]).stream().pipeThrough(new DecompressionStream("gzip"))).arrayBuffer() : packed;
}
export const loadCoffee = () => once("config", async () => ((await (await get("/api/config")).json()) as { coffeeUrl: string | null }).coffeeUrl);

export type Loaded<T> = { state: "loading" } | { state: "failed" } | { state: "ready"; value: T };
/** `key` says what is loaded; a new one starts over. */
export function useLoaded<T>(key: string, load: () => Promise<T>): Loaded<T> & { again: () => void } {
  const [got, setGot] = useState<{ key: string; now: Loaded<T> }>({ key, now: { state: "loading" } });
  const [round, setRound] = useState(0);
  useEffect(() => {
    let here = true;
    load().then((value) => here && setGot({ key, now: { state: "ready", value } }), () => here && setGot({ key, now: { state: "failed" } }));
    return () => { here = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `load` is a new function each time; `key` is what counts
  }, [key, round]);
  return { ...(got.key === key ? got.now : { state: "loading" as const }), again: () => { setGot({ key, now: { state: "loading" } }); setRound((n) => n + 1); } };
}
