import fs from 'node:fs';
import path from 'node:path';
import { pipeline } from 'node:stream/promises';
import { nanoid } from 'nanoid';
import type { FastifyInstance } from 'fastify';
import type { MultipartFile } from '@fastify/multipart';
import { config } from '../config';
import { AppDb } from '../db';
import { ensureDir, entryDir, extensionFromFilename, findRawFile } from '../lib/fs';
import { defaultModelId, normalizeModel, supportedModels } from '../lib/models';
import { withBasePath } from '../lib/url';

const safeText = (value: unknown): string | null => {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
};

export const registerApiRoutes = (app: FastifyInstance, db: AppDb): void => {
  app.get('/api/config/models', (_, reply) => {
    reply.send({
      defaultModelId,
      items: supportedModels
    });
  });

  app.post('/api/entries', async (request, reply) => {
    const body = (request.body ?? {}) as {
      recordedAt?: string;
      language?: string;
      model?: string;
      title?: string;
      tags?: string;
      location?: string;
    };

    const id = nanoid(12);
    const language = safeText(body.language) ?? 'auto';
    const model = normalizeModel(safeText(body.model), defaultModelId);

    db.createEntry({
      id,
      language,
      model,
      recordedAt: safeText(body.recordedAt),
      title: safeText(body.title),
      tags: safeText(body.tags),
      location: safeText(body.location)
    });

    reply.send({ id, uploadUrl: withBasePath(config.appBasePath, `/api/entries/${id}/audio`) });
  });

  app.put('/api/entries/:id/audio', async (request, reply) => {
    const params = request.params as { id: string };
    const entry = db.getEntry(params.id);
    if (!entry) {
      reply.code(404).send({ error: 'entry not found' });
      return;
    }

    const part = (await request.file()) as MultipartFile | undefined;
    if (!part || part.fieldname !== 'audio') {
      reply.code(400).send({ error: 'missing audio file field' });
      return;
    }

    const dir = entryDir(config.dataDir, params.id);
    ensureDir(dir);

    const ext = extensionFromFilename(part.filename ?? 'raw.bin');
    const rawPath = path.join(dir, `raw.${ext}`);
    await pipeline(part.file, fs.createWriteStream(rawPath));

    db.setEntryQueued(params.id);
    const jobId = db.enqueueTranscribe(params.id);

    reply.send({ ok: true, jobId, status: 'queued' });
  });

  app.put('/api/entries/:id', (request, reply) => {
    const { id } = request.params as { id: string };
    const body = (request.body ?? {}) as {
      recordedAt?: string;
      language?: string;
      model?: string;
      tags?: string;
      title?: string;
      location?: string;
      transcript?: string;
    };

    const existing = db.getEntry(id);
    if (!existing) {
      reply.code(404).send({ error: 'entry not found' });
      return;
    }

    const updated = db.updateEntry(id, {
      recordedAt: Object.prototype.hasOwnProperty.call(body, 'recordedAt') ? safeText(body.recordedAt) : undefined,
      language: Object.prototype.hasOwnProperty.call(body, 'language') ? (safeText(body.language) ?? 'auto') : undefined,
      model: Object.prototype.hasOwnProperty.call(body, 'model')
        ? normalizeModel(safeText(body.model), existing.model || defaultModelId)
        : undefined,
      tags: Object.prototype.hasOwnProperty.call(body, 'tags') ? safeText(body.tags) : undefined,
      title: Object.prototype.hasOwnProperty.call(body, 'title') ? safeText(body.title) : undefined,
      location: Object.prototype.hasOwnProperty.call(body, 'location') ? safeText(body.location) : undefined
    });

    const transcriptText = body.transcript;
    if (typeof transcriptText === 'string') {
      db.setTranscriptManualText(id, transcriptText, updated?.model ?? existing.model);
    }

    reply.send({ entry: db.getEntry(id), transcript: db.getTranscript(id) });
  });

  app.post('/api/entries/:id/rerun', (request, reply) => {
    const { id } = request.params as { id: string };
    const body = (request.body ?? {}) as { confirmManualEdit?: boolean; model?: string };

    const existing = db.getEntry(id);
    if (!existing) {
      reply.code(404).send({ error: 'entry not found' });
      return;
    }

    if (db.isTranscriptManuallyEdited(id) && body.confirmManualEdit !== true) {
      reply.code(409).send({
        error: 'transcript_was_manually_edited',
        requiresConfirmation: true
      });
      return;
    }

    const model = Object.prototype.hasOwnProperty.call(body, 'model')
      ? normalizeModel(safeText(body.model), existing.model || defaultModelId)
      : null;
    if (model) {
      db.updateEntry(id, { model });
    }

    db.setEntryQueued(id);
    const jobId = db.enqueueTranscribe(id);

    reply.send({ ok: true, jobId, status: 'queued' });
  });

  app.delete('/api/entries/:id', (request, reply) => {
    const { id } = request.params as { id: string };
    const entry = db.getEntry(id);
    if (!entry) {
      reply.code(404).send({ error: 'entry not found' });
      return;
    }

    db.deleteEntry(id);
    const dir = entryDir(config.dataDir, id);
    if (fs.existsSync(dir)) {
      fs.rmSync(dir, { recursive: true, force: true });
    }

    reply.send({ ok: true });
  });

  app.get('/api/entries', (request, reply) => {
    const query = request.query as {
      q?: string;
      status?: string;
      from?: string;
      to?: string;
      limit?: string;
      offset?: string;
    };

    const limit = Math.min(Math.max(Number.parseInt(query.limit ?? '50', 10) || 50, 1), 200);
    const offset = Math.max(Number.parseInt(query.offset ?? '0', 10) || 0, 0);

    const entries = db.listEntries({
      q: safeText(query.q) ?? undefined,
      status: safeText(query.status) ?? undefined,
      from: safeText(query.from) ?? undefined,
      to: safeText(query.to) ?? undefined,
      limit,
      offset
    });

    reply.send({ items: entries, limit, offset });
  });

  app.get('/api/entries/:id', (request, reply) => {
    const { id } = request.params as { id: string };
    const entry = db.getEntry(id);
    if (!entry) {
      reply.code(404).send({ error: 'entry not found' });
      return;
    }

    const transcript = db.getTranscript(id);
    reply.send({ entry, transcript });
  });

  app.get('/api/entries/:id/transcript', (request, reply) => {
    const { id } = request.params as { id: string };
    const transcript = db.getTranscript(id);
    if (!transcript) {
      reply.code(404).send({ error: 'transcript not found' });
      return;
    }

    reply.type('text/plain').send(transcript.text);
  });

  app.get('/api/entries/:id/file/:kind', (request, reply) => {
    const { id, kind } = request.params as { id: string; kind: string };
    const dir = entryDir(config.dataDir, id);

    let filePath: string | null = null;
    let contentType = 'application/octet-stream';
    if (kind === 'raw') {
      filePath = findRawFile(dir);
      contentType = 'audio/webm';
    } else if (kind === 'norm') {
      filePath = path.join(dir, 'norm.wav');
      contentType = 'audio/wav';
    } else if (kind === 'transcript') {
      filePath = path.join(dir, 'transcript.txt');
      contentType = 'text/plain; charset=utf-8';
    } else if (kind === 'segments') {
      filePath = path.join(dir, 'segments.json');
      contentType = 'application/json';
    }

    if (!filePath || !fs.existsSync(filePath)) {
      reply.code(404).send({ error: 'artifact not found' });
      return;
    }

    reply.type(contentType).send(fs.createReadStream(filePath));
  });
};
