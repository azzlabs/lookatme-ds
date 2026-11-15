import { z } from 'zod';
import { boolParam, bulkSelectionSchema, csvParam, dateParam, listQuerySchema } from './api.js';

export const MEDIA_KINDS = ['image', 'video'] as const;
export type MediaKind = (typeof MEDIA_KINDS)[number];

export const MEDIA_KIND_LABELS: Record<MediaKind, string> = { image: 'Immagine', video: 'Video' };

/** Tipi accettati (controllati sul contenuto del file) → estensione salvata. */
export const MEDIA_MIME_TYPES = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'image/gif': 'gif',
  'image/svg+xml': 'svg',
  'video/mp4': 'mp4',
  'video/webm': 'webm',
} as const;
export type MediaMime = keyof typeof MEDIA_MIME_TYPES;

export const IMAGE_ACCEPT = 'image/jpeg,image/png,image/webp,image/gif,image/svg+xml';
export const MEDIA_ACCEPT = `${IMAGE_ACCEPT},video/mp4,video/webm`;

export interface MediaDto {
  id: number;
  uid: string;
  kind: MediaKind;
  originalName: string;
  mime: string;
  sizeBytes: number;
  width: number | null;
  height: number | null;
  durationMs: number | null;
  url: string;
  thumbUrl: string | null;
  importId: number | null;
  usageCount: number;
  createdAt: number;
}

export interface MediaDetailDto extends MediaDto {
  usedBy: { id: number; name: string }[];
}

/** Risposta dell'upload: `duplicate` = file identico già presente, riusato. */
export interface UploadedMediaDto extends MediaDto {
  duplicate: boolean;
}

export const mediaListQuerySchema = listQuerySchema(
  ['createdAt', 'name', 'sizeBytes', 'durationMs'],
  { defaultOrder: 'desc' },
).extend({
  kind: csvParam(z.enum(MEDIA_KINDS)).optional(),
  inUse: boolParam.optional(),
  importId: z.coerce.number().int().positive().optional(),
  createdFrom: dateParam.optional(),
  createdTo: dateParam.optional(),
});
export type MediaListQuery = z.output<typeof mediaListQuerySchema>;

export const updateMediaSchema = z.object({
  originalName: z.string().trim().min(1, 'Il nome è obbligatorio').max(200),
});

export const mediaBulkSchema = z.object({
  selection: bulkSelectionSchema,
  action: z.discriminatedUnion('type', [z.object({ type: z.literal('delete') })]),
});
export type MediaBulkInput = z.input<typeof mediaBulkSchema>;

/** Dati di un media necessari al renderer (stesso formato del manifest). */
export interface RenderMediaDto {
  id: number;
  kind: MediaKind;
  url: string;
  width: number | null;
  height: number | null;
  durationMs: number | null;
}

export function formatBytes(bytes: number): string {
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  let value = bytes;
  let i = 0;
  while (value >= 1024 && i < units.length - 1) {
    value /= 1024;
    i++;
  }
  const digits = i === 0 || value >= 100 ? 0 : 1;
  return `${value.toLocaleString('it-IT', { maximumFractionDigits: digits })} ${units[i]}`;
}
