FROM colmap/colmap:latest

ENV DEBIAN_FRONTEND=noninteractive

RUN apt-get update && apt-get install -y --no-install-recommends \
    ffmpeg python3 python3-pip wget curl \
    && rm -rf /var/lib/apt/lists/*

RUN pip3 install --no-cache-dir --break-system-packages runpod requests

WORKDIR /app
COPY handler.py .

CMD ["python3", "-u", "handler.py"]
