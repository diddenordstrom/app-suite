const bare = (w: string) => w.toLocaleLowerCase("sv").replace(/[^\p{L}\p{N}]/gu, "");

/**
 * Words come again and again while someone speaks, each time heard with more around them. Those that were the same
 * twice are settled; the rest, and always the last one, may still change.
 */
export function settle(before: string, now: string): { sure: string; rest: string } {
  const [a, b] = [before, now].map((s) => s.split(/\s+/).filter(Boolean));
  let n = 0;
  while (n < b.length - 1 && n < a.length && bare(a[n]) === bare(b[n])) n++;
  return { sure: b.slice(0, n).join(" "), rest: b.slice(n).join(" ") };
}
