export type EntryStatus = 'uploaded' | 'queued' | 'running' | 'done' | 'failed';

export interface EntryRow {
  id: string;
  created_at: string;
  recorded_at: string;
  language: string;
  model: string;
  tags: string | null;
  status: EntryStatus;
  duration_ms: number | null;
  processing_ms: number | null;
  title: string | null;
  error: string | null;
  location: string | null;
}

export interface TranscriptRow {
  entry_id: string;
  text: string;
  segments_json: string;
  engine: string;
  model: string;
  created_at: string;
  manually_edited: number;
}

export interface JobRow {
  id: number;
  entry_id: string;
  kind: string;
  status: EntryStatus;
  attempts: number;
  last_error: string | null;
  created_at: string;
  updated_at: string;
}
