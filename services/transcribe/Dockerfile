# Swedish speech to text for Notis: docker build -t transcribe services/transcribe
# The models (National Library of Sweden, Apache 2.0) are part of the image, so it runs without internet.
FROM python:3.13-slim
WORKDIR /app
COPY requirements.txt ./
RUN pip install --no-cache-dir -r requirements.txt
ARG MODEL=KBLab/kb-whisper-small
ARG REVISION=3564d61a42fc210ceaa55a22a96dd64478959c78
RUN python -c "from faster_whisper import download_model; download_model('$MODEL', output_dir='/model', revision='$REVISION')"
# The words shown while someone is still speaking: rougher, but two to three times as fast.
ARG LIVE_MODEL=KBLab/kb-whisper-base
ARG LIVE_REVISION=1499d2d2f0c7ed545bd6f2eec85287cf8d8c8b38
RUN python -c "from faster_whisper import download_model; download_model('$LIVE_MODEL', output_dir='/model-live', revision='$LIVE_REVISION')"
COPY server.py transcribe.py ./
USER nobody
ENV HOME=/tmp PORT=9000
EXPOSE 9000
CMD ["python", "server.py"]
