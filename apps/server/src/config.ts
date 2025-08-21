import path from 'node:path';
import dotenv from 'dotenv';
import { appBasePathFromUrl } from './lib/url';

dotenv.config({ path: process.env.ENV_FILE ?? path.resolve(process.cwd(), '.env') });

const toInt = (value: string | undefined, fallback: number): number => {
  const parsed = Number.parseInt(value ?? '', 10);
  return Number.isFinite(parsed) ? parsed : fallback;
};

const toList = (value: string | undefined, fallback: string[]): string[] => {
  const raw = (value ?? '').trim();
  if (!raw) return fallback;
  const items = raw
    .split(',')
    .map((part) => part.trim().toLowerCase())
    .filter(Boolean);
  return items.length > 0 ? items : fallback;
};

export const config = {
  port: toInt(process.env.PORT, 3000),
  dataDir: process.env.DATA_DIR ?? path.resolve(process.cwd(), 'data'),
  whisperModel: process.env.WHISPER_MODEL ?? 'base',
  whisperDefaultLanguage: process.env.WHISPER_LANGUAGE_DEFAULT ?? 'auto',
  workerPollMs: toInt(process.env.WORKER_POLL_MS, 2000),
  maxConcurrentJobs: toInt(process.env.MAX_CONCURRENT_JOBS, 1),
  ffmpegPath: process.env.FFMPEG_PATH ?? '/usr/bin/ffmpeg',
  whisperModelsDir: process.env.WHISPER_MODELS_DIR ?? '/models',
  appUrl: process.env.APP_URL ?? '',
  appBasePath: appBasePathFromUrl(process.env.APP_URL),
  uiLanguagePills: toList(process.env.UI_LANGUAGE_PILLS, ['de', 'en'])
};
