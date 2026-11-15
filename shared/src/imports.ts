import { z } from 'zod';
import { csvParam, listQuerySchema } from './api.js';
import { DEFAULT_DURATION_MS, durationMsSchema, FITS } from './slides.js';
import { colorSchema, tagNameSchema, type TagDto } from './tags.js';

export const IMPORT_KINDS = ['pdf', 'images'] as const;
export type ImportKind = (typeof IMPORT_KINDS)[number];

export const IMPORT_STATUSES = [
  'uploading',
  'queued',
  'processing',
  'completed',
  'completed_with_errors',
  'failed',
  'cancelled',
] as const;
export type ImportStatus = (typeof IMPORT_STATUSES)[number];

export const IMPORT_STATUS_LABELS: Record<ImportStatus, string> = {
  uploading: 'Caricamento',
  queued: 'In coda',
  processing: 'In elaborazione',
  completed: 'Completata',
  completed_with_errors: 'Completata con errori',
  failed: 'Fallita',
  cancelled: 'Annullata',
};

export const IMPORT_KIND_LABELS: Record<ImportKind, string> = {
  pdf: 'PDF',
  images: 'Immagini',
};

export const FINISHED_IMPORT_STATUSES: readonly ImportStatus[] = [
  'completed',
  'completed_with_errors',
  'failed',
  'cancelled',
];

export const PDF_QUALITIES = ['standard', 'high'] as const;

export const importOptionsSchema = z.object({
  tagName: tagNameSchema,
  extraTagIds: z.array(z.number().int().positive()).max(50).default([]),
  slideNamePattern: z.string().trim().min(1).max(200).default('{filename}'),
  durationMs: durationMsSchema.default(DEFAULT_DURATION_MS),
  fit: z.enum(FITS).default('cover'),
  background: colorSchema.default('#000000'),
  /** Se indicato, le slide create vengono aggiunte al canale nell'ordine dell'importazione. */
  channelId: z.number().int().positive().nullable().default(null),
  channelPosition: z.enum(['start', 'end']).default('end'),
  pdf: z
    .object({
      /** Intervalli tipo "1-5, 8"; vuoto = tutte. */
      pages: z.string().trim().max(200).default(''),
      targetWidth: z.number().int().min(320).max(7680).default(1920),
      targetHeight: z.number().int().min(320).max(7680).default(1080),
      quality: z.enum(PDF_QUALITIES).default('standard'),
    })
    .optional(),
});
export type ImportOptions = z.output<typeof importOptionsSchema>;
export type ImportOptionsInput = z.input<typeof importOptionsSchema>;

export const createImportSchema = z.object({
  kind: z.enum(IMPORT_KINDS),
  name: z.string().trim().min(1).max(200),
  options: importOptionsSchema,
});
export type CreateImportInput = z.input<typeof createImportSchema>;

export const startImportSchema = z.object({
  /** Ordine dei file (nomi originali) per le importazioni di immagini. */
  order: z.array(z.string()).max(10_000).optional(),
});

export interface ImportErrorItem {
  item: string;
  message: string;
}

export interface ImportDto {
  id: number;
  kind: ImportKind;
  name: string;
  status: ImportStatus;
  tag: TagDto | null;
  options: ImportOptions;
  totalItems: number;
  processedItems: number;
  failedItems: number;
  errors: ImportErrorItem[];
  slideCount: number;
  createdBy: { id: number; name: string } | null;
  createdAt: number;
  startedAt: number | null;
  finishedAt: number | null;
}

export const importsListQuerySchema = listQuerySchema(['createdAt', 'name', 'status'], {
  defaultOrder: 'desc',
}).extend({
  kind: csvParam(z.enum(IMPORT_KINDS)).optional(),
  status: csvParam(z.enum(IMPORT_STATUSES)).optional(),
  createdBy: z.coerce.number().int().positive().optional(),
});

export interface ImportProgressEvent {
  importId: number;
  status: ImportStatus;
  totalItems: number;
  processedItems: number;
  failedItems: number;
}

/**
 * Pagine da intervalli tipo "1-5, 8, 10-12" (1-based, ordinate, senza duplicati).
 * Stringa vuota = tutte. Lancia un errore se l'intervallo non è valido.
 */
export function parsePageRanges(spec: string, pageCount: number): number[] {
  const trimmed = spec.trim();
  if (!trimmed) return Array.from({ length: pageCount }, (_, i) => i + 1);
  const pages = new Set<number>();
  for (const part of trimmed.split(/[,;]/)) {
    const p = part.trim();
    if (!p) continue;
    const m = /^(\d+)\s*(?:-\s*(\d+))?$/.exec(p);
    if (!m) throw new Error(`Intervallo di pagine non valido: "${p}"`);
    const from = Number(m[1]);
    const to = m[2] ? Number(m[2]) : from;
    if (from < 1 || to < from) throw new Error(`Intervallo di pagine non valido: "${p}"`);
    for (let n = from; n <= Math.min(to, pageCount); n++) pages.add(n);
  }
  if (!pages.size) throw new Error(`Nessuna pagina valida (il documento ne ha ${pageCount})`);
  return [...pages].sort((a, b) => a - b);
}

/**
 * Nome di una slide da un modello: `{name}`, `{filename}`, `{page}`, `{index}`, `{date}`.
 */
export function formatSlideName(
  pattern: string,
  vars: { name: string; filename?: string; page?: number; index: number; date: string },
): string {
  const out = pattern.replace(/\{(name|filename|page|index|date)\}/g, (_, key: string) => {
    const v = vars[key as keyof typeof vars];
    return v === undefined ? '' : String(v);
  });
  return out.trim().slice(0, 200) || vars.name;
}

/** Nome del file senza estensione. */
export function stripExtension(filename: string): string {
  return filename.replace(/\.[^./\\]+$/, '');
}

/** Ordinamento naturale dei nomi di file: img2 prima di img10. */
export const naturalCompare = new Intl.Collator('it', { numeric: true, sensitivity: 'base' })
  .compare;
