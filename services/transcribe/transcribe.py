"""Turns {"audio": base64, "names": [...]} into {"text": ...}.

`transcribe.py`: one memo on stdin. Its own process, so all the memory the model needs is given back when it is done.
`transcribe.py live`: one job per line, answered with one line, with the smaller model kept loaded in between. For the
words shown while someone is still speaking; the memo is written down properly afterwards.
Exit code 3, or {"error": "unreadable"} when live: the sound could not be read.
"""

import base64
import io
import json
import os
import sys

from faster_whisper import WhisperModel, decode_audio

UNREADABLE = 3
MAX_SECONDS = 90
RATE = 16_000


def load(folder: str) -> WhisperModel:
    return WhisperModel(folder, device="cpu", compute_type="int8", cpu_threads=int(os.environ.get("WHISPER_THREADS", "2")))


def sound_of(job: dict):
    """The sound as samples, or None when it can't be read."""
    try:
        return decode_audio(io.BytesIO(base64.b64decode(job["audio"])), sampling_rate=RATE)[: MAX_SECONDS * RATE]
    except Exception as err:  # PyAV has many error types; all of them mean the same here
        print(f"unreadable sound: {type(err).__name__}", file=sys.stderr, flush=True)
        return None


def write_down(model: WhisperModel, sound, names: list[str], beam_size: int) -> str:
    segments, _ = model.transcribe(
        sound,
        language="sv",
        beam_size=beam_size,
        # Skips silence, where the model otherwise makes up words.
        vad_filter=True,
        condition_on_previous_text=False,
        # Names the user has tags for, so they are spelled the user's way.
        hotwords=", ".join(names) or None,
    )
    return " ".join(s.text.strip() for s in segments).strip()


def memo() -> int:
    job = json.load(sys.stdin)
    sound = sound_of(job)
    if sound is None:
        return UNREADABLE
    json.dump({"text": write_down(load(os.environ.get("MODEL_DIR", "/model")), sound, job.get("names", []), 5)}, sys.stdout)
    return 0


def live() -> int:
    model = load(os.environ.get("LIVE_MODEL_DIR", "/model-live"))
    for line in sys.stdin:
        job = json.loads(line)
        sound = sound_of(job)
        print(json.dumps({"error": "unreadable"} if sound is None else {"text": write_down(model, sound, job.get("names", []), 1)}), flush=True)
    return 0


if __name__ == "__main__":
    sys.exit(live() if sys.argv[1:] == ["live"] else memo())
