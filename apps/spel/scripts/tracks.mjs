/* global URL, fetch, console, process */
// Looks up every Spotify track in films.ts: npm run tracks -w apps/spel. Not part of `check`, since it needs the internet.
// What can be played differs between countries, so run it from the country where the game is played.
import fs from "node:fs";

const src = fs.readFileSync(new URL("../src/server/films.ts", import.meta.url), "utf8");
const films = [...src.matchAll(/id: "([^"]+)".*?track: "([^"]+)"/g)].map(([, id, track]) => ({ id, track }));
let bad = 0;
const look = async ({ id, track }) => {
  const html = await (await fetch(`https://open.spotify.com/embed/track/${track}`, { headers: { "user-agent": "Mozilla/5.0" } })).text();
  const data = /__NEXT_DATA__" type="application\/json">(.*?)<\/script>/.exec(html);
  const e = data && JSON.parse(data[1]).props?.pageProps?.state?.data?.entity;
  if (!e?.isPlayable) { bad++; console.log(`${id}: ${e ? "can't be played here" : "not found"} (${track})`); }
};
for (let i = 0; i < films.length; i += 6) await Promise.all(films.slice(i, i + 6).map(look));
console.log(`${films.length - bad} of ${films.length} can be played`);
process.exitCode = bad ? 1 : 0;
