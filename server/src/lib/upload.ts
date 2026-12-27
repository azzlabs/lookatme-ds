import { randomUUID } from 'node:crypto';
import { createWriteStream } from 'node:fs';
import path from 'node:path';
import { pipeline } from 'node:stream/promises';
import type { MultipartFile } from '@fastify/multipart';
import type { FastifyRequest } from 'fastify';
import { AppError } from './errors.js';
import { removeQuietly } from './files.js';

export interface SavedUpload {
  tmpFile: string;
  originalName: string;
}

/** Cleaned-up original file name (no paths, no control characters). */
export function cleanFileName(name: string): string {
  // eslint-disable-next-line no-control-regex
  const base = path.basename(name.replace(/\\/g, '/')).replace(/[\u0000-\u001f\u007f]/g, '');
  return base.trim().slice(0, 200) || 'file';
}

async function saveOne(part: MultipartFile, dir: string): Promise<SavedUpload> {
  const tmpFile = path.join(dir, `upload-${randomUUID()}`);
  await pipeline(part.file, createWriteStream(tmpFile));
  if (part.file.truncated) {
    await removeQuietly(tmpFile);
    throw new AppError(
      'PAYLOAD_TOO_LARGE',
      `"${part.filename}" supera la dimensione massima consentita`,
    );
  }
  return { tmpFile, originalName: cleanFileName(part.filename) };
}

/**
 * Saves all files of a multipart request to temporary files.
 * On error removes those already saved.
 */
export async function saveUploads(request: FastifyRequest, tmpDir: string): Promise<SavedUpload[]> {
  if (!request.isMultipart()) {
    throw new AppError('VALIDATION_ERROR', 'Richiesta non valida: atteso multipart/form-data');
  }
  const saved: SavedUpload[] = [];
  try {
    for await (const part of request.files()) saved.push(await saveOne(part, tmpDir));
  } catch (err) {
    await Promise.all(saved.map((s) => removeQuietly(s.tmpFile)));
    if (err instanceof AppError) throw err;
    const code = (err as { code?: string }).code;
    if (code === 'FST_REQ_FILE_TOO_LARGE') {
      throw new AppError('PAYLOAD_TOO_LARGE', 'File troppo grande');
    }
    if (code === 'FST_FILES_LIMIT')
      throw new AppError('VALIDATION_ERROR', 'Troppi file in una richiesta');
    throw err;
  }
  if (!saved.length) throw new AppError('VALIDATION_ERROR', 'Nessun file ricevuto');
  return saved;
}
