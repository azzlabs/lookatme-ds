import { z } from 'zod';
import { boolParam, bulkSelectionSchema, listQuerySchema } from './api.js';

export interface TagDto {
  id: number;
  name: string;
  /** Colore esplicito oppure derivato dal nome (vedi `tagColor`). */
  color: string;
}

export interface TagWithCountDto extends TagDto {
  slideCount: number;
  createdAt: number;
}

export const tagNameSchema = z
  .string()
  .trim()
  .min(1, 'Il nome del tag è obbligatorio')
  .max(50, 'Massimo 50 caratteri');

export const colorSchema = z.string().regex(/^#[0-9a-fA-F]{6}$/, 'Colore non valido (#RRGGBB)');

/** Palette dei colori assegnati automaticamente ai tag (toni del tema SB Admin 2). */
export const TAG_PALETTE = [
  '#4e73df',
  '#1cc88a',
  '#36b9cc',
  '#f6c23e',
  '#e74a3b',
  '#6f42c1',
  '#fd7e14',
  '#20c9a6',
  '#e83e8c',
  '#5a5c69',
] as const;

/** Colore di un tag: quello impostato o uno della palette derivato dal nome. */
export function tagColor(name: string, color?: string | null): string {
  if (color) return color;
  let h = 0;
  for (const ch of name.toLowerCase()) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return TAG_PALETTE[h % TAG_PALETTE.length]!;
}

export const tagsListQuerySchema = listQuerySchema(['name', 'slideCount', 'createdAt']).extend({
  unused: boolParam.optional(),
});
export type TagsListQuery = z.output<typeof tagsListQuerySchema>;

export const createTagSchema = z.object({ name: tagNameSchema, color: colorSchema.nullish() });
export const updateTagSchema = createTagSchema.partial();
export type CreateTagInput = z.input<typeof createTagSchema>;

export const mergeTagSchema = z.object({ intoTagId: z.number().int().positive() });

export const tagsBulkSchema = z.object({
  selection: bulkSelectionSchema,
  action: z.discriminatedUnion('type', [
    z.object({ type: z.literal('delete') }),
    z.object({ type: z.literal('merge'), intoTagId: z.number().int().positive() }),
  ]),
});
export type TagsBulkInput = z.input<typeof tagsBulkSchema>;

/** Tag da assegnare: esistenti per id e/o nuovi per nome (creati se non esistono). */
export const tagRefsSchema = z.object({
  tagIds: z.array(z.number().int().positive()).max(100).default([]),
  newTags: z.array(tagNameSchema).max(50).default([]),
});
