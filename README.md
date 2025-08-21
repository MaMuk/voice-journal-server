# Voice Journal (Arch + Rootless Podman)

Self-hosted offline journaling and dictation transcription app.

## What this includes

- Single Node.js + TypeScript service (Fastify) for UI + API + background worker loop.
- SQLite state at `data/db.sqlite`.
- Audio/artifacts under `data/entries/<entry_id>/`.
- `faster-whisper` transcription via Python helper script.
- Rootless Podman runtime.

## Repository layout

- `apps/server`: backend service and worker
- `web`: browser UI assets
- `data`: SQLite and audio artifacts (volume mount)
- `models`: whisper models (volume mount)

## Arch Linux prerequisites

Install packages:

```bash
sudo pacman -Syu --needed podman podman-compose nodejs npm ffmpeg python python-pipx
```

One-time rootless Podman setup:

```bash
systemctl --user enable --now podman.socket
loginctl enable-linger "$USER"
```

## Configure

```bash
cp .env.example .env
```

Default `.env` values:

```env
PORT=3000
DATA_DIR=/data
WHISPER_MODEL=base
WHISPER_LANGUAGE_DEFAULT=auto
APP_URL=http://localhost:3010
UI_LANGUAGE_PILLS=de,en
WORKER_POLL_MS=2000
MAX_CONCURRENT_JOBS=1
FFMPEG_PATH=/usr/bin/ffmpeg
WHISPER_MODELS_DIR=/models
```

## Run (single command)

```bash
./run.sh
```

Open: the URL configured in `APP_URL` (or `http://localhost:<PORT>` when not proxied)

If you are behind a reverse proxy subpath (example `/journal`), set:

```env
APP_URL=https://your-domain.example/journal
```

`APP_URL` controls generated links, asset paths, API paths, and redirects.
`UI_LANGUAGE_PILLS` controls which quick language pills are shown in forms (comma-separated language codes, e.g. `de,en`).

Available transcription models in UI/API config:

- `base` (fastest, lowest accuracy)
- `small` (lightweight)
- `medium` (balanced)
- `large-v3` (high accuracy)
- `primeline/whisper-large-v3-turbo-german` (recommended for German)

## Alternative with podman-compose

```bash
podman-compose up --build -d
```

## Update

```bash
git pull
./run.sh
```

## Download faster-whisper model(s)

Model files are downloaded by `faster-whisper` on first transcription into `/models` (host `./models`).

To pre-warm manually:

1. Start the app with `./run.sh`.
2. Upload a short audio clip once.
3. Wait for completion; model cache remains in `./models`.

## Data locations

- DB: `./data/db.sqlite`
- Entry files:
  - `./data/entries/<entry_id>/raw.*`
  - `./data/entries/<entry_id>/norm.wav`
  - `./data/entries/<entry_id>/transcript.txt`
  - `./data/entries/<entry_id>/segments.json`

## Troubleshooting

- `permission denied` on mounted volumes:
  - ensure rootless podman is active (`systemctl --user status podman.socket`)
  - keep `:Z` on volume mounts for SELinux-enabled systems
- container not starting:
  - inspect logs: `podman logs voice-journal`
- transcription fails:
  - verify ffmpeg path in `.env` (`/usr/bin/ffmpeg` inside container)
  - verify network on first model download
  - verify model volume exists (`./models`)
- stale container:
  - rerun `./run.sh` (it removes old `voice-journal` container first)
