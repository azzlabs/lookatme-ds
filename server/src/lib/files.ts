import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { open, rename, copyFile, unlink } from 'node:fs/promises';
import { promisify } from 'node:util';
import { MEDIA_MIME_TYPES, type MediaKind, type MediaMime } from '@lookatme/shared';
import { fileTypeFromFile } from 'file-type';
import sharp from 'sharp';

const execFileAsync = promisify(execFile);

export const THUMB_SIZE = 480;

export function sha256File(file: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const hash = createHash('sha256');
    createReadStream(file)
      .on('data', (chunk) => hash.update(chunk))
      .on('end', () => resolve(hash.digest('hex')))
      .on('error', reject);
  });
}

async function looksLikeSvg(file: string): Promise<boolean> {
  const fh = await open(file, 'r');
  try {
    const buf = Buffer.alloc(4096);
    const { bytesRead } = await fh.read(buf, 0, buf.length, 0);
    const head = buf
      .subarray(0, bytesRead)
      .toString('utf8')
      .replace(/^\uFEFF/, '')
      .trimStart();
    return /^(<\?xml[^>]*>\s*)?(<!--[\s\S]*?-->\s*)*(<!DOCTYPE svg[^>]*>\s*)?<svg[\s>]/i.test(head);
  } finally {
    await fh.close();
  }
}

/**
 * File type from the content (not from the extension). `null` if it is not one of the allowed ones.
 */
export async function detectMediaType(
  file: string,
): Promise<{ mime: MediaMime; kind: MediaKind } | null> {
  const detected = await fileTypeFromFile(file);
  let mime: string | undefined = detected?.mime;
  // SVGs are text: file-type doesn't recognize them or sees them as generic XML.
  if ((!mime || mime === 'application/xml') && (await looksLikeSvg(file))) mime = 'image/svg+xml';
  if (!mime || !(mime in MEDIA_MIME_TYPES)) return null;
  return { mime: mime as MediaMime, kind: mime.startsWith('video/') ? 'video' : 'image' };
}

export interface ImageInfo {
  width: number | null;
  height: number | null;
}

/** Image dimensions taking the EXIF rotation into account. */
export async function imageInfo(file: string): Promise<ImageInfo> {
  const meta = await sharp(file, { animated: false }).metadata();
  const rotated = (meta.orientation ?? 1) >= 5;
  const w = meta.width ?? null;
  const h = meta.height ?? null;
  return rotated ? { width: h, height: w } : { width: w, height: h };
}

/** WebP thumbnail (longest side THUMB_SIZE), straightened according to EXIF. */
export async function writeImageThumb(input: string | Buffer, out: string): Promise<void> {
  await sharp(input, { animated: false })
    .rotate()
    .resize(THUMB_SIZE, THUMB_SIZE, { fit: 'inside', withoutEnlargement: true })
    .webp({ quality: 80 })
    .toFile(out);
}

// ── Video: optional ffprobe/ffmpeg ──────────────────────────────────────────

let ffmpegAvailable: Promise<boolean> | undefined;

export function hasFfmpeg(): Promise<boolean> {
  ffmpegAvailable ??= Promise.all([
    execFileAsync('ffprobe', ['-version']),
    execFileAsync('ffmpeg', ['-version']),
  ]).then(
    () => true,
    () => false,
  );
  return ffmpegAvailable;
}

export interface VideoInfo {
  width: number | null;
  height: number | null;
  durationMs: number | null;
}

export async function videoInfo(file: string): Promise<VideoInfo> {
  if (!(await hasFfmpeg())) return { width: null, height: null, durationMs: null };
  try {
    const { stdout } = await execFileAsync('ffprobe', [
      '-v',
      'error',
      '-print_format',
      'json',
      '-show_format',
      '-show_streams',
      file,
    ]);
    const data = JSON.parse(stdout) as {
      format?: { duration?: string };
      streams?: { codec_type?: string; width?: number; height?: number }[];
    };
    const v = data.streams?.find((s) => s.codec_type === 'video');
    const seconds = Number(data.format?.duration);
    return {
      width: v?.width ?? null,
      height: v?.height ?? null,
      durationMs: Number.isFinite(seconds) ? Math.round(seconds * 1000) : null,
    };
  } catch {
    return { width: null, height: null, durationMs: null };
  }
}

/** Thumbnail of a video (frame at 1 s, or the first one if shorter). False if ffmpeg is missing. */
export async function writeVideoThumb(
  file: string,
  out: string,
  durationMs: number | null,
): Promise<boolean> {
  if (!(await hasFfmpeg())) return false;
  const at = durationMs !== null && durationMs < 2000 ? '0' : '1';
  try {
    const { stdout } = await execFileAsync(
      'ffmpeg',
      [
        '-v',
        'error',
        '-ss',
        at,
        '-i',
        file,
        '-frames:v',
        '1',
        '-f',
        'image2pipe',
        '-vcodec',
        'png',
        '-',
      ],
      { encoding: 'buffer', maxBuffer: 64 * 1024 * 1024 },
    );
    await writeImageThumb(stdout, out);
    return true;
  } catch {
    return false;
  }
}

/** Moves a file, even across different filesystems. */
export async function moveFile(from: string, to: string): Promise<void> {
  try {
    await rename(from, to);
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code !== 'EXDEV') throw err;
    await copyFile(from, to);
    await unlink(from);
  }
}

export async function removeQuietly(file: string | null | undefined): Promise<void> {
  if (!file) return;
  try {
    await unlink(file);
  } catch {
    // already removed
  }
}
