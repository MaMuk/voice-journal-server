import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { config } from '../config';
import { AppDb } from '../db';
import { ensureDir, entryDir, findRawFile } from '../lib/fs';
import { defaultModelId, normalizeModel } from '../lib/models';

const runProcess = (command: string, args: string[]): Promise<{ stdout: string; stderr: string }> => {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { stdio: ['ignore', 'pipe', 'pipe'] });
    let stdout = '';
    let stderr = '';

    child.stdout.on('data', (chunk) => {
      stdout += chunk.toString();
    });
    child.stderr.on('data', (chunk) => {
      stderr += chunk.toString();
    });

    child.on('close', (code) => {
      if (code === 0) {
        resolve({ stdout, stderr });
        return;
      }
      reject(new Error(`Command failed (${code}): ${command} ${args.join(' ')}\n${stderr}`));
    });

    child.on('error', (error) => reject(error));
  });
};

const clampError = (error: unknown): string => {
  const text = error instanceof Error ? error.message : String(error);
  return text.length > 4000 ? `${text.slice(0, 4000)}...` : text;
};

const durationFromSegments = (segments: Array<{ end?: number }>): number | null => {
  if (!segments.length) return null;
  const maxEnd = segments.reduce((max, current) => {
    return typeof current.end === 'number' && current.end > max ? current.end : max;
  }, 0);
  return maxEnd > 0 ? Math.round(maxEnd * 1000) : null;
};

const normalizeWhisperLanguage = (language: string | undefined): string => {
  const trimmed = (language ?? '').trim().toLowerCase();
  return trimmed.length === 0 ? 'auto' : trimmed;
};

export class Worker {
  private running = false;
  private active = 0;

  constructor(private db: AppDb) {}

  start(): void {
    setInterval(() => {
      void this.tick();
    }, config.workerPollMs);
  }

  private async tick(): Promise<void> {
    if (this.running) return;
    if (this.active >= config.maxConcurrentJobs) return;

    this.running = true;
    try {
      const job = this.db.claimQueuedJob();
      if (!job) return;

      this.active += 1;
      try {
        await this.runTranscribeJob(job.id, job.entry_id);
        this.db.finishJob(job.id);
      } catch (error) {
        const message = clampError(error);
        this.db.failJob(job.id, message);
        this.db.setEntryStatus(job.entry_id, 'failed', message);
        console.error(`[worker] job ${job.id} failed`, message);
      } finally {
        this.active -= 1;
      }
    } finally {
      this.running = false;
    }
  }

  private async runTranscribeJob(jobId: number, entryId: string): Promise<void> {
    const startedAtMs = Date.now();
    try {
      this.db.setEntryStatus(entryId, 'running');

      const dir = entryDir(config.dataDir, entryId);
      ensureDir(dir);
      const rawPath = findRawFile(dir);
      if (!rawPath) {
        throw new Error(`raw audio file missing for entry ${entryId}`);
      }

      const normPath = path.join(dir, 'norm.wav');
      const transcriptPath = path.join(dir, 'transcript.txt');
      const segmentsPath = path.join(dir, 'segments.json');

      await runProcess(config.ffmpegPath, [
        '-y',
        '-i',
        rawPath,
        '-ac',
        '1',
        '-ar',
        '16000',
        '-vn',
        normPath
      ]);

      const helperPath = path.resolve(__dirname, '..', 'scripts', 'transcribe.py');
      const entry = this.db.getEntry(entryId);
      const entryLanguage = normalizeWhisperLanguage(entry?.language);
      const entryModel = normalizeModel(entry?.model, defaultModelId);
      const transcribeResult = await runProcess('python3', [
        helperPath,
        '--input',
        normPath,
        '--output-transcript',
        transcriptPath,
        '--output-segments',
        segmentsPath,
        '--model',
        entryModel,
        '--language',
        entryLanguage || config.whisperDefaultLanguage,
        '--models-dir',
        config.whisperModelsDir
      ]);
      let effectiveModel = entryModel;
      const stdoutLines = transcribeResult.stdout
        .split('\n')
        .map((line) => line.trim())
        .filter(Boolean);
      const lastLine = stdoutLines.at(-1);
      if (lastLine) {
        try {
          const metadata = JSON.parse(lastLine) as {
            effective_model?: string;
            warning?: string | null;
          };
          if (metadata.effective_model && metadata.effective_model.trim()) {
            effectiveModel = metadata.effective_model.trim();
          }
          if (metadata.warning) {
            console.warn(`[worker] ${metadata.warning}`);
          }
        } catch {
          // Ignore metadata parsing errors and keep selected model.
        }
      }

      const transcriptText = fs.readFileSync(transcriptPath, 'utf8');
      const segmentsRaw = fs.readFileSync(segmentsPath, 'utf8');
      const segments = JSON.parse(segmentsRaw) as Array<{ end?: number }>;

      this.db.upsertTranscript({
        entryId,
        text: transcriptText,
        segmentsJson: segmentsRaw,
        engine: 'faster-whisper',
        model: effectiveModel
      });
      this.db.setEntryDuration(entryId, durationFromSegments(segments));
      this.db.setEntryStatus(entryId, 'done');

      console.log(`[worker] job ${jobId} done for entry ${entryId}`);
    } finally {
      this.db.setEntryProcessingTime(entryId, Date.now() - startedAtMs);
    }
  }
}
