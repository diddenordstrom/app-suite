import { readFileSync } from "node:fs";
import path from "node:path";
import { gunzipSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import { edgeAt, edgeOf } from "./edge";
import { readGrid } from "./heights";
import { nameMarks } from "./names";
import { paint, piecesShape, shapeOf } from "./paint";
import { PALETTES } from "./palettes";
import { BOARD_LYING, BOARD_STANDING, BOARD_VIEW, boardDates, boardMarks, boardNames, coast, countryMarks, dealt, MAP_LYING, MAP_STANDING, PARKS_STANDARD, piecesOf, pinned, readAlone, unpainted, type Alone, type Country } from "./parks";
import { onPage } from "./scene";
import { textWidth, type Glyphs } from "./text";

const dir = path.resolve(import.meta.dirname, "../../public"), read = (f: string) => readFileSync(path.join(dir, f));
const { grid: info, outline, parks } = JSON.parse(read("places/nationalparker.json").toString()) as Country, glyphs = JSON.parse(read("glyphs.json").toString()) as Glyphs;
const unzip = (f: string) => new Uint8Array(gunzipSync(read(f))).buffer, grid = { ...readGrid(info, unzip("places/nationalparker.bin.gz")), outline };
const alone = JSON.parse(read("places/nationalparker-alla.json").toString()) as Alone[], grids = readAlone(alone, unzip("places/nationalparker-alla.bin.gz"));
const ways = [["standing", MAP_STANDING, 1], ["lying", MAP_LYING, 0.93]] as const;

it("has all 31 parks, in the country or just off its coast", () => {
  const { frame, view } = MAP_STANDING, edge = edgeOf(outline.map((r) => onPage(view, r)), frame);
  expect(new Set(parks.map((p) => p.name)).size).toBe(31);
  for (const p of pinned(parks, MAP_STANDING)) expect(edgeAt(edge, frame, ...p.at), p.name).toBeGreaterThan(["Gotska Sandön", "Haparanda skärgård", "Kosterhavet", "Nämdöskärgården", "Blå Jungfrun", "Djurö"].includes(p.name) ? -0.61 : -0.15);
});

it.each(ways)("names every park on the map (%s)", (_, layout, big) => {
  const shape = shapeOf(layout.view, grid, layout.frame), painting = paint({ view: layout.view, motif: "splatter", palette: PALETTES[0], seed: PARKS_STANDARD, free: false }, shape, 6);
  // A glow and its letters for each, and the names stand where they stand whatever is painted.
  const of = (p: typeof painting | null) => nameMarks(glyphs, pinned(parks, layout), p, PALETTES[0], coast(outline, layout), parks.length, big, layout.frame);
  expect(of(null)).toHaveLength(31 * 2);
  expect(of(painting).map((m) => m.path)).toEqual(of(null).map((m) => m.path));
});

it.each(ways)("paints the country and nothing outside it (%s)", (_, { view, frame }) => {
  const { data, width } = paint({ view, motif: "height", palette: PALETTES[0], seed: 1, free: false }, shapeOf(view, grid, frame), 4);
  // In kilometres from the middle: Norway, the Baltic and Vänern; then Småland and Lappland.
  const white = (x: number, y: number) => { const [[a, b]] = onPage(view, [[x * 1000, y * 1000]], frame.mid), i = (Math.floor(b * 4) * width + Math.floor(a * 4)) * 4; return data[i] + data[i + 1] + data[i + 2] === 765; };
  for (const [x, y] of [[-315, 252], [252, 63], [-183, -346]]) expect(white(x, y), `${x} ${y}`).toBe(true);
  for (const [x, y] of [[-126, -583], [63, 504]]) expect(white(x, y), `${x} ${y}`).toBe(false);
  expect(countryMarks(grid, { view, frame, rows: MAP_STANDING.rows }, PALETTES[0], null).length).toBeGreaterThan(2);
});

it.each([["standing", BOARD_STANDING], ["lying", BOARD_LYING]] as const)("shows every park by itself, inside its square and clear of the title (%s)", (_, board) => {
  expect(alone.map((p) => p.name).sort()).toEqual(parks.map((p) => p.name).sort());
  const sheet = piecesOf(alone, grids, board), shape = piecesShape(sheet), { data, width } = paint({ view: BOARD_VIEW, motif: "splatter", palette: PALETTES[3], seed: 5, free: true }, shape, 4);
  expect(new Set(sheet.pieces.map((p) => p.at.join())).size).toBe(31);
  sheet.pieces.forEach(({ at, scale, grid: { outline: rings } }, i) => {
    const points = rings!.flat(), name = alone[i].name;
    expect(Math.max(...points.map(([x]) => Math.abs(x))) / scale, name).toBeLessThan(board.wide / 2 - 0.4);
    expect(Math.max(...points.map(([, y]) => Math.abs(y))) / scale, name).toBeLessThan(board.high / 2 - 1);
    if (at[1] > board.rows.title - 9) expect(at[0] - board.wide / 2, name).toBeGreaterThan(board.rows.right - 1);
    // Something is painted there.
    let ink = 0;
    for (let y = -2; y <= 2; y += 0.25) for (let x = -2; x <= 2; x += 0.25) if (data[(Math.floor((at[1] + y) * 4) * width + Math.floor((at[0] + x) * 4)) * 4 + 2] < 250) ink++;
    expect(ink, name).toBeGreaterThan(20);
  });
  expect(boardMarks(sheet, alone, alone.map(() => PALETTES[0]), null).length).toBeGreaterThan(62);
  expect(boardNames(glyphs, alone, sheet, board, PALETTES[0], () => "1909")).toHaveLength(62);
});

describe.each([["standing", BOARD_STANDING], ["lying", BOARD_LYING]] as const)("parks in several palettes (%s)", (_, board) => {
  const sheet = piecesOf(alone, grids, board), colours = PALETTES.filter((p) => !p.bare);
  it("deals them evenly, and none beside or above its like", () => {
    for (let seed = 1; seed <= 40; seed++) {
      const out = dealt(sheet, colours, seed), counts = colours.map((p) => out.filter((o) => o === p).length);
      expect(Math.max(...counts) - Math.min(...counts), `${seed}`).toBeLessThan(5);
      sheet.pieces.forEach((a, i) => sheet.pieces.slice(0, i).forEach((b, j) => {
        const dx = Math.abs(a.at[0] - b.at[0]), dy = Math.abs(a.at[1] - b.at[1]);
        if ((dx < 1 && dy < 9.5) || (dy < 1 && dx < 9.5)) expect(out[i], `${seed}: ${alone[i].name} and ${alone[j].name}`).not.toBe(out[j]);
      }));
    }
    expect(dealt(sheet, colours, 7)).toEqual(dealt(sheet, colours, 7));
    expect(dealt(sheet, [PALETTES[0]], 1)).toHaveLength(31);
  });
  it("paints each in its own, as it would alone, and leaves those that aren't painted as paper", () => {
    const shape = piecesShape(sheet), order = { view: BOARD_VIEW, palette: PALETTES[0], seed: 5, free: true };
    for (const motif of ["height", "splatter"] as const) {
      const same = paint({ ...order, motif }, shape, 4);
      // A park with a neighbour's paint on it, or cut off at the end of its square, would differ.
      expect(paint({ ...order, motif, each: alone.map(() => PALETTES[0]) }, shape, 4).data).toEqual(same.data);
      const bare = paint({ ...order, motif, each: alone.map((p, i) => (i % 2 ? PALETTES[0] : unpainted(PALETTES[0]))) }, shape, 4);
      const inked = (i: number) => { const [x, y] = sheet.pieces[i].at; let n = 0; for (let b = -3; b <= 3; b += 0.25) for (let a = -3; a <= 3; a += 0.25) if (bare.data[(Math.floor((y + b) * 4) * bare.width + Math.floor((x + a) * 4)) * 4 + 2] < 250) n++; return n; };
      alone.forEach((p, i) => (i % 2 ? expect(inked(i), p.name).toBeGreaterThan(20) : expect(inked(i), p.name).toBe(0)));
    }
  });
  it("has a date or a line to write on under every name", () => {
    const marks = boardDates(glyphs, sheet, board, PALETTES[0], ["juli 2023"]);
    expect(marks).toHaveLength(31);
    expect(marks.filter((m) => m.letters)).toHaveLength(1);
  });
  it("keeps the year and size where nothing else is written, and a long text inside its square", () => {
    const text = "W".repeat(36), marks = boardDates(glyphs, sheet, board, PALETTES[0], [text], false), names = (own: boolean) => boardNames(glyphs, alone, sheet, board, PALETTES[0], (p, i) => (own && !i ? null : String(p.year)));
    expect(marks).toHaveLength(1);
    expect(names(false).length - names(true).length).toBe(1);
    expect(textWidth(glyphs, text, { size: marks[0].letters!, face: "italic" })).toBeLessThan(board.wide);
  });
});
