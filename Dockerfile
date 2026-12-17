FROM colmap/colmap:latest

LABEL org.opencontainers.image.source=https://github.com/lucasbsommer/photogrammetry-endpoint

ENV DEBIAN_FRONTEND=noninteractive

RUN apt-get update && apt-get install -y --no-install-recommends \
    ffmpeg python3 python3-pip wget curl \
    && rm -rf /var/lib/apt/lists/*

RUN pip3 install --no-cache-dir --break-system-packages runpod requests numpy scipy Pillow trimesh

WORKDIR /app
COPY handler.py analyze.py ./

CMD ["python3", "-u", "handler.py"]
