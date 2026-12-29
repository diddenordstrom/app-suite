/** Covers and spines drawn from a title: always the same for the same book. */

export function hash(s: string): number {
  let h = 2166136261;
  for (const c of s.toLowerCase()) h = Math.imul(h ^ c.codePointAt(0)!, 16777619);
  return h >>> 0;
}

const DARK = "#0c231b", WHITE = "#ffffff", GREEN = "#0b5a43", ORANGE = "#ff6a2b", PINK = "#ffb5d0", MINT = "#8fd0b4", APRICOT = "#ffd9a0", PALE = "#e9f3ee", LAVENDER = "#d9c8ff";
interface Colors { paper: string; ink: string; a: string; b: string; c: string }
const COLORS: Colors[] = [
  { paper: PINK, ink: DARK, a: ORANGE, b: WHITE, c: DARK },
  { paper: GREEN, ink: WHITE, a: PINK, b: ORANGE, c: MINT },
  { paper: ORANGE, ink: DARK, a: DARK, b: PINK, c: APRICOT },
  { paper: DARK, ink: WHITE, a: PINK, b: GREEN, c: ORANGE },
  { paper: PALE, ink: DARK, a: GREEN, b: ORANGE, c: DARK },
  { paper: APRICOT, ink: DARK, a: GREEN, b: ORANGE, c: DARK },
  { paper: LAVENDER, ink: DARK, a: DARK, b: ORANGE, c: PINK },
  { paper: MINT, ink: DARK, a: WHITE, b: GREEN, c: ORANGE },
];
interface Shape { d: string; fill: string }
const circle = (x: number, y: number, r: number) => `M${x - r} ${y}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0z`;
const MOTIFS: ((c: Colors) => Shape[])[] = [
  // Dunes under a sun
  (c) => [{ d: circle(68, 80, 15), fill: c.a }, { d: "M0 112C28 86 52 98 100 118v32H0z", fill: c.b }, { d: "M0 132c36-20 62-6 100-18v36H0z", fill: c.c }],
  // Doors within doors
  (c) => [{ d: "M14 74h72v76H14z", fill: c.a }, { d: "M25 86h50v64H25z", fill: c.b }, { d: "M36 98h28v52H36z", fill: c.c }],
  // A planet
  (c) => [{ d: circle(50, 106, 30), fill: c.a }, { d: circle(50, 106, 13), fill: c.b }, { d: "M8 128c34-4 62-20 82-50l4 3c-20 31-50 49-85 53z", fill: c.c }],
  // Mountains and water
  (c) => [{ d: "M0 122 28 78l18 24 16-18 38 38z", fill: c.a }, { d: "M0 122h100v28H0z", fill: c.b }, { d: "M0 130h100v3H0zM0 139h100v3H0z", fill: c.c }],
  // Rain of bookmarks
  (c) => [{ d: "M12 74h14v52l-7-7-7 7z", fill: c.a }, { d: "M43 74h14v66l-7-7-7 7z", fill: c.b }, { d: "M74 74h14v40l-7-7-7 7z", fill: c.c }],
  // Half circles
  (c) => [{ d: "M10 112a40 40 0 0 1 80 0z", fill: c.a }, { d: "M10 116a40 34 0 0 0 80 0z", fill: c.b }, { d: circle(50, 112, 9), fill: c.c }],
];

/** `onGreen`: it lies on a green ground, where a green cover would have no edge. */
export function drawing(title: string, onGreen = false) {
  const h = hash(title);
  const i = (h >>> 4) % COLORS.length;
  const c = onGreen && COLORS[i].paper === GREEN ? COLORS[i + 1] : COLORS[i];
  return { paper: c.paper, ink: c.ink, motif: MOTIFS[(h >>> 8) % MOTIFS.length](c) };
}

/** The title in capitals over at most four lines, as big as the longest word allows. */
export function wrapTitle(title: string): { lines: string[]; size: number } {
  const words = title.toUpperCase().split(/\s+/).flatMap((w) => (w.length > 12 ? w.match(/.{1,11}(?:-|$)|.{1,10}/g)!.map((p, i, all) => (i < all.length - 1 && !p.endsWith("-") ? `${p}-` : p)) : [w]));
  const longest = Math.max(...words.map((w) => w.length));
  // About 0.66 of the size is the width of a capital.
  let size = Math.min(23, 86 / (longest * 0.66));
  for (;;) {
    const fit = Math.floor(86 / (size * 0.66));
    const lines: string[] = [];
    for (const w of words) {
      const last = lines.at(-1);
      if (last !== undefined && last.length + 1 + w.length <= fit) lines[lines.length - 1] = `${last} ${w}`;
      else lines.push(w);
    }
    if (lines.length * size <= 66 || size < 7) return { lines: lines.slice(0, 9), size };
    size *= 0.92;
  }
}

/** For books without a title on them, on any ground. */
export const HUES = ["orange", "pink", "mint", "apricot", "lavender", "sky", "sun"].map((c) => `var(--${c})`);
const SPINES = [["var(--orange)", DARK], ["var(--pink)", DARK], ["var(--green)", WHITE], ["var(--spine-dark)", WHITE], ["var(--mint)", DARK], ["var(--apricot)", DARK], ["var(--lavender)", DARK]] as const;
/** Colour and size of a spine, for the shelf and the night table. */
export function spine(title: string) {
  const h = hash(title);
  const [ground, ink]: readonly [string, string] = SPINES[h % SPINES.length];
  return { ground, ink, width: 34 + ((h >>> 5) % 5) * 5, height: Math.min(200, Math.max(142 + ((h >>> 9) % 6) * 7, 40 + title.length * 8.2)) };
}

/** Spines side by side: a book that would have its neighbour's colour takes the next one. */
export function spines(titles: string[]) {
  let last = "";
  return titles.map((title) => {
    const s = spine(title);
    let { ground, ink } = s;
    if (ground === last) [ground, ink] = SPINES[(SPINES.findIndex(([g]) => g === ground) + 1 + (hash(title) % 3)) % SPINES.length];
    last = ground;
    return { title, ...s, ground, ink };
  });
}

/** A size for a big heading that keeps a long title on a phone: from the length and the longest word. */
export function titleSize(title: string, max: number): string {
  const longest = Math.max(...title.split(/[\s-]+/).map((w) => w.length));
  const px = Math.max(26, Math.min(max, max * (10 / Math.max(10, longest)), title.length > 24 ? max * Math.sqrt(24 / title.length) : max));
  return `${(px / 16).toFixed(3)}rem`;
}
