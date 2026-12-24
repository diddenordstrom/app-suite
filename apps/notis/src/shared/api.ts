/** What the server and the client say to each other. */

/** "waiting": the sound is saved, the text is not written yet. "failed": transcription gave up; the sound is still there. */
export type NoteStatus = "ready" | "waiting" | "failed";

export interface Note {
  /** Made by the client, so a note saved offline can be sent twice without becoming two. */
  id: string;
  text: string;
  /** Labels as shown, with their sign: "@Karin", "#bilen". */
  tags: string[];
  voice: boolean;
  status: NoteStatus;
  /** Whether the recording can still be played (kept for a while after the text is written). */
  hasAudio: boolean;
  createdAt: number;
  updatedAt: number;
}

export interface NotesResponse { notes: Note[] }

/** A memo is at most a minute. */
export const MAX_SECONDS = 60;
export const MAX_AUDIO_BYTES = 6 * 1024 * 1024;
export const MAX_TEXT = 20_000;
export const MAX_TAG = 40;
export const MAX_TAGS = 30;
