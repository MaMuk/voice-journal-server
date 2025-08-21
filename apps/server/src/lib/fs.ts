import fs from 'node:fs';
import path from 'node:path';

export const ensureDir = (target: string): void => {
  fs.mkdirSync(target, { recursive: true });
};

export const entryDir = (dataDir: string, entryId: string): string => {
  return path.join(dataDir, 'entries', entryId);
};

export const findRawFile = (entryDirectory: string): string | null => {
  if (!fs.existsSync(entryDirectory)) {
    return null;
  }
  const files = fs.readdirSync(entryDirectory);
  const raw = files.find((file) => file.startsWith('raw.'));
  return raw ? path.join(entryDirectory, raw) : null;
};

export const extensionFromFilename = (filename: string): string => {
  const dot = filename.lastIndexOf('.');
  if (dot < 0 || dot === filename.length - 1) {
    return 'bin';
  }
  return filename.slice(dot + 1).toLowerCase();
};
