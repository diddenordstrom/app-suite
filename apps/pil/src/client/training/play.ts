import { playTraining, trainingConfig, type TrainingState } from "@/shared/training";
import type { TrainingConfig } from "../api";

/** Replays a stored session; the event list is the only truth. */
export const playSession = (s: Pick<TrainingConfig, "mode" | "options" | "events" | "id">): TrainingState =>
  playTraining(trainingConfig(s.mode, s.options, s.id), s.events);

/** A session that was started and not finished or abandoned: it is on the server and offered on Hem. */
export function isUnfinished(s: TrainingConfig): boolean {
  try { return !playSession(s).finished; } catch { return false; }
}
