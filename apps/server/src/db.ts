import path from 'node:path';
import Database from 'better-sqlite3';
import { ensureDir } from './lib/fs';
import type { EntryRow, EntryStatus, TranscriptRow } from './types';

export interface EntryListFilters {
  q?: string;
  status?: string;
  from?: string;
  to?: string;
  limit: number;
  offset: number;
}

const hasColumn = (db: Database.Database, table: string, column: string): boolean => {
  const columns = db.prepare(`PRAGMA table_info(${table})`).all() as Array<{ name: string }>;
  return columns.some((c) => c.name === column);
};

export class AppDb {
  private db: Database.Database;

  constructor(dbPath: string) {
    ensureDir(path.dirname(dbPath));
    this.db = new Database(dbPath);
    this.db.pragma('journal_mode = WAL');
    this.migrate();
  }

  private migrate(): void {
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS entries (
        id TEXT PRIMARY KEY,
        created_at TEXT NOT NULL,
        recorded_at TEXT,
        language TEXT NOT NULL,
        tags TEXT,
        status TEXT NOT NULL,
        duration_ms INTEGER,
        processing_ms INTEGER,
        title TEXT,
        error TEXT,
        location TEXT,
        model TEXT NOT NULL DEFAULT 'base'
      );

      CREATE TABLE IF NOT EXISTS transcripts (
        entry_id TEXT PRIMARY KEY,
        text TEXT NOT NULL,
        segments_json TEXT NOT NULL,
        engine TEXT NOT NULL,
        model TEXT NOT NULL,
        created_at TEXT NOT NULL,
        manually_edited INTEGER NOT NULL DEFAULT 0,
        FOREIGN KEY(entry_id) REFERENCES entries(id)
      );

      CREATE TABLE IF NOT EXISTS jobs (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        entry_id TEXT NOT NULL,
        kind TEXT NOT NULL,
        status TEXT NOT NULL,
        attempts INTEGER NOT NULL DEFAULT 0,
        last_error TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        FOREIGN KEY(entry_id) REFERENCES entries(id)
      );

      CREATE VIRTUAL TABLE IF NOT EXISTS transcript_fts USING fts5(entry_id UNINDEXED, text);

      CREATE INDEX IF NOT EXISTS idx_entries_created_at ON entries(created_at);
      CREATE INDEX IF NOT EXISTS idx_entries_status ON entries(status);
      CREATE INDEX IF NOT EXISTS idx_jobs_status_created ON jobs(status, created_at);
    `);

    if (!hasColumn(this.db, 'entries', 'model')) {
      this.db.exec(`ALTER TABLE entries ADD COLUMN model TEXT NOT NULL DEFAULT 'base'`);
    }
    if (!hasColumn(this.db, 'entries', 'processing_ms')) {
      this.db.exec(`ALTER TABLE entries ADD COLUMN processing_ms INTEGER`);
    }
    if (!hasColumn(this.db, 'transcripts', 'manually_edited')) {
      this.db.exec(`ALTER TABLE transcripts ADD COLUMN manually_edited INTEGER NOT NULL DEFAULT 0`);
    }
    this.db.exec(`UPDATE entries SET recorded_at = created_at WHERE recorded_at IS NULL OR recorded_at = ''`);
  }

  createEntry(input: {
    id: string;
    language: string;
    model: string;
    recordedAt: string | null;
    tags: string | null;
    location: string | null;
    title: string | null;
  }): EntryRow {
    const now = new Date().toISOString();
    const recordedAt = input.recordedAt ?? now;

    this.db
      .prepare(
        `INSERT INTO entries (id, created_at, recorded_at, language, model, tags, status, duration_ms, processing_ms, title, error, location)
         VALUES (?, ?, ?, ?, ?, ?, 'uploaded', NULL, NULL, ?, NULL, ?)`
      )
      .run(input.id, now, recordedAt, input.language, input.model, input.tags, input.title, input.location);

    return this.getEntry(input.id)!;
  }

  updateEntry(entryId: string, input: {
    recordedAt?: string | null;
    language?: string | null;
    model?: string | null;
    tags?: string | null;
    title?: string | null;
    location?: string | null;
  }): EntryRow | undefined {
    const existing = this.getEntry(entryId);
    if (!existing) return undefined;

    this.db
      .prepare(
        `UPDATE entries
         SET recorded_at=?, language=?, model=?, tags=?, title=?, location=?
         WHERE id=?`
      )
      .run(
        input.recordedAt !== undefined ? (input.recordedAt ?? existing.created_at) : existing.recorded_at,
        input.language !== undefined ? (input.language ?? existing.language) : existing.language,
        input.model !== undefined ? (input.model ?? existing.model) : existing.model,
        input.tags !== undefined ? input.tags : existing.tags,
        input.title !== undefined ? input.title : existing.title,
        input.location !== undefined ? input.location : existing.location,
        entryId
      );

    return this.getEntry(entryId);
  }

  setEntryQueued(entryId: string): void {
    this.db.prepare(`UPDATE entries SET status='queued', error=NULL WHERE id=?`).run(entryId);
  }

  setEntryStatus(entryId: string, status: EntryStatus, error: string | null = null): void {
    this.db.prepare(`UPDATE entries SET status=?, error=? WHERE id=?`).run(status, error, entryId);
  }

  setEntryDuration(entryId: string, durationMs: number | null): void {
    this.db.prepare(`UPDATE entries SET duration_ms=? WHERE id=?`).run(durationMs, entryId);
  }

  setEntryProcessingTime(entryId: string, processingMs: number | null): void {
    this.db.prepare(`UPDATE entries SET processing_ms=? WHERE id=?`).run(processingMs, entryId);
  }

  enqueueTranscribe(entryId: string): number {
    const now = new Date().toISOString();
    const result = this.db
      .prepare(
        `INSERT INTO jobs (entry_id, kind, status, attempts, last_error, created_at, updated_at)
         VALUES (?, 'transcribe', 'queued', 0, NULL, ?, ?)`
      )
      .run(entryId, now, now);
    return Number(result.lastInsertRowid);
  }

  listEntries(filters: EntryListFilters): Array<EntryRow & { transcript_preview: string | null }> {
    const where: string[] = [];
    const params: unknown[] = [];

    if (filters.status) {
      where.push('e.status = ?');
      params.push(filters.status);
    }
    if (filters.from) {
      where.push('e.created_at >= ?');
      params.push(filters.from);
    }
    if (filters.to) {
      where.push('e.created_at <= ?');
      params.push(filters.to);
    }
    if (filters.q) {
      where.push('e.id IN (SELECT entry_id FROM transcript_fts WHERE transcript_fts MATCH ?)');
      params.push(filters.q);
    }

    const whereSql = where.length > 0 ? `WHERE ${where.join(' AND ')}` : '';
    params.push(filters.limit, filters.offset);

    return this.db
      .prepare(
        `
        SELECT e.*, substr(t.text, 1, 120) AS transcript_preview
        FROM entries e
        LEFT JOIN transcripts t ON t.entry_id = e.id
        ${whereSql}
        ORDER BY e.created_at DESC
        LIMIT ? OFFSET ?
      `
      )
      .all(...params) as Array<EntryRow & { transcript_preview: string | null }>;
  }

  getEntry(entryId: string): EntryRow | undefined {
    return this.db.prepare(`SELECT * FROM entries WHERE id=?`).get(entryId) as EntryRow | undefined;
  }

  getTranscript(entryId: string): TranscriptRow | undefined {
    return this.db.prepare(`SELECT * FROM transcripts WHERE entry_id=?`).get(entryId) as TranscriptRow | undefined;
  }

  upsertTranscript(input: {
    entryId: string;
    text: string;
    segmentsJson: string;
    engine: string;
    model: string;
  }): void {
    const now = new Date().toISOString();
    this.db
      .prepare(
        `INSERT INTO transcripts (entry_id, text, segments_json, engine, model, created_at, manually_edited)
         VALUES (?, ?, ?, ?, ?, ?, 0)
         ON CONFLICT(entry_id) DO UPDATE SET
           text=excluded.text,
           segments_json=excluded.segments_json,
           engine=excluded.engine,
           model=excluded.model,
           created_at=excluded.created_at,
           manually_edited=0`
      )
      .run(input.entryId, input.text, input.segmentsJson, input.engine, input.model, now);

    this.db.prepare(`DELETE FROM transcript_fts WHERE entry_id=?`).run(input.entryId);
    this.db.prepare(`INSERT INTO transcript_fts (entry_id, text) VALUES (?, ?)`).run(input.entryId, input.text);
  }

  setTranscriptManualText(entryId: string, text: string, model: string): void {
    const now = new Date().toISOString();
    const existing = this.getTranscript(entryId);
    const segments = existing?.segments_json ?? '[]';
    const engine = existing?.engine ?? 'manual';

    this.db
      .prepare(
        `INSERT INTO transcripts (entry_id, text, segments_json, engine, model, created_at, manually_edited)
         VALUES (?, ?, ?, ?, ?, ?, 1)
         ON CONFLICT(entry_id) DO UPDATE SET
           text=excluded.text,
           segments_json=excluded.segments_json,
           engine=excluded.engine,
           model=excluded.model,
           created_at=excluded.created_at,
           manually_edited=1`
      )
      .run(entryId, text, segments, engine, model, now);

    this.db.prepare(`DELETE FROM transcript_fts WHERE entry_id=?`).run(entryId);
    this.db.prepare(`INSERT INTO transcript_fts (entry_id, text) VALUES (?, ?)`).run(entryId, text);
  }

  isTranscriptManuallyEdited(entryId: string): boolean {
    const row = this.db
      .prepare(`SELECT manually_edited FROM transcripts WHERE entry_id=?`)
      .get(entryId) as { manually_edited: number } | undefined;
    return !!row && row.manually_edited === 1;
  }

  deleteEntry(entryId: string): void {
    const tx = this.db.transaction(() => {
      this.db.prepare(`DELETE FROM jobs WHERE entry_id=?`).run(entryId);
      this.db.prepare(`DELETE FROM transcript_fts WHERE entry_id=?`).run(entryId);
      this.db.prepare(`DELETE FROM transcripts WHERE entry_id=?`).run(entryId);
      this.db.prepare(`DELETE FROM entries WHERE id=?`).run(entryId);
    });
    tx();
  }

  claimQueuedJob(): { id: number; entry_id: string; kind: string; attempts: number } | null {
    const pick = this.db.prepare(`SELECT id, entry_id, kind, attempts FROM jobs WHERE status='queued' ORDER BY created_at LIMIT 1`);
    const update = this.db.prepare(`UPDATE jobs SET status='running', attempts=attempts+1, updated_at=? WHERE id=? AND status='queued'`);
    const now = new Date().toISOString();

    const tx = this.db.transaction(() => {
      const candidate = pick.get() as { id: number; entry_id: string; kind: string; attempts: number } | undefined;
      if (!candidate) return null;
      const result = update.run(now, candidate.id);
      if (result.changes === 0) return null;
      return candidate;
    });

    return tx();
  }

  finishJob(jobId: number): void {
    const now = new Date().toISOString();
    this.db.prepare(`UPDATE jobs SET status='done', updated_at=? WHERE id=?`).run(now, jobId);
  }

  failJob(jobId: number, error: string): void {
    const now = new Date().toISOString();
    this.db.prepare(`UPDATE jobs SET status='failed', last_error=?, updated_at=? WHERE id=?`).run(error, now, jobId);
  }
}
