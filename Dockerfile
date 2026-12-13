FROM nvidia/cuda:12.2.0-devel-ubuntu22.04 AS builder

ENV DEBIAN_FRONTEND=noninteractive
ENV COLMAP_VERSION=3.9.1
ENV OPENMVS_VERSION=v2.3.0

RUN apt-get update && apt-get install -y --no-install-recommends \
    build-essential cmake git wget \
    libboost-all-dev libeigen3-dev libflann-dev libfreeimage-dev \
    libgoogle-glog-dev libgflags-dev libsqlite3-dev \
    libglew-dev qtbase5-dev libqt5opengl5-dev libcgal-dev \
    libceres-dev libmetis-dev \
    libopencv-dev libcgal-qt5-dev \
    libpng-dev libjpeg-dev libtiff-dev \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /build

RUN git clone --branch ${COLMAP_VERSION} --depth 1 https://github.com/colmap/colmap.git && \
    cd colmap && mkdir build && cd build && \
    cmake .. -DCMAKE_BUILD_TYPE=Release \
             -DCMAKE_CUDA_ARCHITECTURES="70;75;80;86;89;90" \
             -DCMAKE_INSTALL_PREFIX=/usr/local && \
    make -j$(nproc) && make install

RUN apt-get update && apt-get install -y --no-install-recommends \
    libvcg-dev libcgal-dev \
    && rm -rf /var/lib/apt/lists/*

RUN git clone --branch ${OPENMVS_VERSION} --depth 1 https://github.com/cdcseacave/openMVS.git && \
    cd openMVS && mkdir build && cd build && \
    cmake .. -DCMAKE_BUILD_TYPE=Release \
             -DCMAKE_INSTALL_PREFIX=/usr/local \
             -DOpenMVS_USE_CUDA=ON \
             -DCMAKE_CUDA_ARCHITECTURES="70;75;80;86;89;90" && \
    make -j$(nproc) && make install

# --- Runtime stage ---
FROM nvidia/cuda:12.2.0-runtime-ubuntu22.04

ENV DEBIAN_FRONTEND=noninteractive

RUN apt-get update && apt-get install -y --no-install-recommends \
    ffmpeg python3 python3-pip \
    libboost-filesystem1.74.0 libboost-program-options1.74.0 \
    libboost-system1.74.0 libboost-graph1.74.0 \
    libceres2 libflann1.9 libfreeimage3 libglew2.2 \
    libgoogle-glog0v5 libsqlite3-0 libmetis5 \
    libopencv-core4.5d libopencv-imgcodecs4.5d libopencv-imgproc4.5d \
    libqt5core5a libqt5opengl5 libcgal-dev \
    wget curl \
    && rm -rf /var/lib/apt/lists/*

COPY --from=builder /usr/local/bin/colmap /usr/local/bin/colmap
COPY --from=builder /usr/local/lib/colmap/ /usr/local/lib/colmap/
COPY --from=builder /usr/local/bin/DensifyPointCloud /usr/local/bin/
COPY --from=builder /usr/local/bin/ReconstructMesh /usr/local/bin/
COPY --from=builder /usr/local/bin/RefineMesh /usr/local/bin/
COPY --from=builder /usr/local/bin/TextureMesh /usr/local/bin/
COPY --from=builder /usr/local/lib/libMVS* /usr/local/lib/
COPY --from=builder /usr/local/lib/libCommon* /usr/local/lib/
COPY --from=builder /usr/local/lib/libIO* /usr/local/lib/
COPY --from=builder /usr/local/lib/libMath* /usr/local/lib/

RUN ldconfig

RUN pip3 install --no-cache-dir runpod requests boto3

WORKDIR /app
COPY handler.py .

CMD ["python3", "-u", "handler.py"]
