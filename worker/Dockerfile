# HORRIFY AI — media worker (FFmpeg + Python)
FROM python:3.12-slim
WORKDIR /app
RUN apt-get update \
 && apt-get install -y --no-install-recommends ffmpeg fonts-dejavu-core \
 && rm -rf /var/lib/apt/lists/*
COPY worker/requirements.txt ./worker/requirements.txt
RUN pip install --no-cache-dir -r worker/requirements.txt
COPY worker ./worker
ENV FFMPEG_BIN=/usr/bin/ffmpeg \
    WORKER_TEMP_DIR=/tmp/horrify-work \
    PYTHONUNBUFFERED=1
RUN useradd --system --uid 1001 worker && mkdir -p /tmp/horrify-work && chown -R worker /tmp/horrify-work
USER worker
CMD ["python", "worker/main.py"]
