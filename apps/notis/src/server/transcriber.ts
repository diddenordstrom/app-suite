import type { Notes } from "./notes";

/** Longer than the service gives a memo. Node itself waits no longer than this for an answer. */
const TIMEOUT_MS = 5 * 60_000;
/** How often to look for recordings whose next try has come; a new one is taken at once. */
const POLL_MS = 15_000;

/**
 * Sends waiting recordings to the transcription service, one at a time. The queue is the database, so a restart
 * loses nothing. The service has its own container and memory limit (docs/decisions/notis.md).
 */
export function createTranscriber(notes: Notes, url: string, { fetch: send = fetch, now = Date.now }: { fetch?: typeof fetch; now?: () => number } = {}) {
  let running: Promise<void> | null = null;

  async function drain() {
    for (let job = notes.nextRecording(now()); job; job = notes.nextRecording(now())) {
      try {
        const res = await send(`${url}/transcribe`, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ audio: job.data.toString("base64"), names: job.names }),
          signal: AbortSignal.timeout(TIMEOUT_MS),
        });
        if (!res.ok) {
          console.error(`transcribe: the service answered ${res.status}`);
          notes.transcribeFailed(job.id, true, now());
          continue;
        }
        const { text } = (await res.json()) as { text: string };
        notes.transcribed(job.id, text.trim(), now());
      } catch (err) {
        console.error("transcribe: could not reach the service:", err instanceof Error ? err.message : err);
        notes.transcribeFailed(job.id, false, now());
        return;
      }
    }
  }

  /** Works through the queue; a call while it runs joins that run. */
  function kick(): Promise<void> {
    if (!url) return Promise.resolve();
    return (running ??= drain().finally(() => { running = null; }));
  }

  return { kick, start() { void kick(); setInterval(() => void kick(), POLL_MS).unref(); } };
}
export type Transcriber = ReturnType<typeof createTranscriber>;
