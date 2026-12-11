import { api } from "./http";
import type { BlockSuggestion, RaceChunk } from "@/shared/blockplan";
import { blockEnd } from "@/shared/blocks";
import type { Block, BlockKind, Workout } from "@/shared/types";
import type { ISODate } from "@/shared/dates";

type Sug =
  | { ok: false }
  | { ok: true; startWeek: ISODate; suggestion: BlockSuggestion; replaces: Workout[]; racePace: { question: unknown } | null;
    racePlan: { chunks: (RaceChunk & { blockKind?: BlockKind })[]; now: number } | null };

/**
 * The first block, made the way "Skapa block" would with every default taken (docs/decisions/fartlek-onboarding.md):
 * the engine's suggestion from the default start, counted back from an A race when there is one. Returns false, writing
 * nothing, when a block is already running or ahead (the wizard started again from Settings, or the demo), or when the
 * coach needs an answer first (the race paces to choose); the runner then makes the block in "Skapa block".
 */
export async function autoPlan(careful: boolean): Promise<boolean> {
  const { today, blocks: existing } = await api<{ today: ISODate; blocks: Block[] }>("/blocks");
  if (existing.some((b) => blockEnd(b) >= today)) return false;
  const rhythm = careful ? "2:1" : "3:1";
  const s = await api<Sug>(`/plan/block-suggest?weeks=${careful ? 3 : 4}&rhythm=${rhythm}`);
  if (!s.ok || s.racePace?.question) return false;
  const weeks = s.suggestion.weeks;
  if (!weeks.some((w) => w.items.length)) return false;
  const rp = s.racePlan;
  const parts = rp && rp.now > 0 ? rp.chunks.slice(0, rp.now) : [];
  // The block names the plan page gives a race plan's parts are its own; the server names an unnamed block by its kind.
  const blocks = parts.length && parts.reduce((a, c) => a + c.weeks, 0) === weeks.length
    ? parts.map((c) => ({ weeks: c.weeks, kind: c.blockKind ?? c.kind, name: "" }))
    : undefined;
  await api("/plan/block-suggest", {
    body: { startWeek: s.startWeek, weeks: weeks.map((w) => w.items), roles: weeks.map((w) => w.role), blocks, name: "", replace: s.replaces.map((w) => w.id) },
  });
  return true;
}
