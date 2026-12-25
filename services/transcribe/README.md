# transcribe

Turns a Swedish voice memo into text, for [Notis](../../apps/notis). It runs [KB-Whisper](https://huggingface.co/KBLab/kb-whisper-small) (small, int8) with [faster-whisper](https://github.com/SYSTRAN/faster-whisper) on the CPU.

- One memo at a time, each in its own process: about 0.8 GB while it works, next to nothing in between.
- `POST /live` takes a memo that is still being recorded and answers with a rougher text from the base model, which stays loaded (about 0.4 GB) until nobody has asked for 20 seconds. It answers 503 instead of waiting when something else is being written down, and is stopped when a memo comes.
- No sign-in, so it must only be reachable on a private Docker network. Nothing said is logged or saved.
- `WHISPER_THREADS` (default 2) sets how many CPU threads it uses.

```bash
docker build -t transcribe services/transcribe
docker run --rm -p 127.0.0.1:9000:9000 --memory 1200m transcribe
```

Then set `TRANSCRIBE_URL=http://localhost:9000` in `apps/notis/.env`. Without Docker: `pip install -r requirements.txt`, download the models as the Dockerfile does and run `MODEL_DIR=<folder> LIVE_MODEL_DIR=<folder> python server.py`.
