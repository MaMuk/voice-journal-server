FROM node:20-bookworm-slim

ENV DEBIAN_FRONTEND=noninteractive

RUN apt-get update && apt-get install -y --no-install-recommends \
    python3 \
    python3-pip \
    python3-venv \
    pipx \
    ffmpeg \
    ca-certificates \
  && rm -rf /var/lib/apt/lists/*

ENV PIPX_HOME=/opt/pipx
ENV PIPX_BIN_DIR=/usr/local/bin
ENV VENV_PATH=/opt/venv
RUN python3 -m venv ${VENV_PATH} \
  && ${VENV_PATH}/bin/pip install --no-cache-dir --upgrade pip \
  && ${VENV_PATH}/bin/pip install --no-cache-dir faster-whisper
ENV PATH="${VENV_PATH}/bin:${PATH}"

WORKDIR /app

COPY package.json ./
COPY apps/server/package.json apps/server/package.json
RUN npm install

COPY . .
RUN npm run -w apps/server build

ENV NODE_ENV=production
EXPOSE 3000

USER node
CMD ["node", "apps/server/dist/index.js"]
