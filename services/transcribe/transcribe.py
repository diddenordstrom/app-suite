"""One memo: {"audio": base64, "names": [...]} on stdin, {"text": ...} on stdout.

Runs as its own process per memo, so all the memory the model needs is given back when it is done.
Exit code 3: the sound could not be read.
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


def main() -> int:
    job = json.load(sys.stdin)
    try:
        sound = decode_audio(io.BytesIO(base64.b64decode(job["audio"])), sampling_rate=RATE)
    except Exception as err:  # PyAV has many error types; all of them mean the same here
        print(f"unreadable sound: {type(err).__name__}", file=sys.stderr)
        return UNREADABLE
    model = WhisperModel(
        os.environ.get("MODEL_DIR", "/model"),
        device="cpu",
        compute_type="int8",
        cpu_threads=int(os.environ.get("WHISPER_THREADS", "2")),
    )
    segments, _ = model.transcribe(
        sound[: MAX_SECONDS * RATE],
        language="sv",
        beam_size=5,
        # Skips silence, where the model otherwise makes up words.
        vad_filter=True,
        condition_on_previous_text=False,
        # Names the user has tags for, so they are spelled the user's way.
        hotwords=", ".join(job.get("names", [])) or None,
    )
    json.dump({"text": " ".join(s.text.strip() for s in segments).strip()}, sys.stdout)
    return 0


if __name__ == "__main__":
    sys.exit(main())
