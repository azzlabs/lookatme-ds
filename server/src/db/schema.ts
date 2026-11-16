import type {
  ImportErrorItem,
  ImportKind,
  ImportOptions,
  ImportStatus,
  ChannelLayout,
  MediaKind,
  Orientation,
  PlayerInfo,
  Role,
  LayoutOptions,
  SlideContent,
  SlideType,
} from '@lookatme/shared';
import {
  index,
  integer,
  primaryKey,
  sqliteTable,
  text,
  uniqueIndex,
  type AnySQLiteColumn,
} from 'drizzle-orm/sqlite-core';
import { sql } from 'drizzle-orm';

/**
 * Schema del database (vedi specs/02-modello-dati.md).
 * Le tabelle vengono aggiunte milestone dopo milestone, ognuna con la sua migrazione.
 * Date: epoch ms UTC.
 */

const now = () => Date.now();

export const settings = sqliteTable('settings', {
  key: text('key').primaryKey(),
  /** Valore JSON. */
  value: text('value', { mode: 'json' }).notNull(),
});

export const users = sqliteTable(
  'users',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    email: text('email').notNull().unique(),
    name: text('name').notNull(),
    passwordHash: text('password_hash').notNull(),
    role: text('role').$type<Role>().notNull(),
    isActive: integer('is_active', { mode: 'boolean' }).notNull().default(true),
    mustChangePassword: integer('must_change_password', { mode: 'boolean' })
      .notNull()
      .default(false),
    lastLoginAt: integer('last_login_at'),
    searchText: text('search_text').notNull().default(''),
    createdAt: integer('created_at').notNull().$defaultFn(now),
    updatedAt: integer('updated_at').notNull().$defaultFn(now),
  },
  (t) => [
    index('users_name_idx').on(t.name),
    index('users_role_idx').on(t.role),
    index('users_last_login_idx').on(t.lastLoginAt),
  ],
);

export const sessions = sqliteTable(
  'sessions',
  {
    /** sha256 del token del cookie: il token in chiaro non viene salvato. */
    id: text('id').primaryKey(),
    userId: integer('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    remember: integer('remember', { mode: 'boolean' }).notNull().default(false),
    expiresAt: integer('expires_at').notNull(),
    ip: text('ip'),
    userAgent: text('user_agent'),
    createdAt: integer('created_at').notNull().$defaultFn(now),
    lastUsedAt: integer('last_used_at').notNull().$defaultFn(now),
  },
  (t) => [index('sessions_user_idx').on(t.userId), index('sessions_expires_idx').on(t.expiresAt)],
);

export const auditLog = sqliteTable(
  'audit_log',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    userId: integer('user_id').references(() => users.id, { onDelete: 'set null' }),
    action: text('action').notNull(),
    entity: text('entity'),
    entityId: integer('entity_id'),
    details: text('details', { mode: 'json' }),
    createdAt: integer('created_at').notNull().$defaultFn(now),
  },
  (t) => [
    index('audit_created_idx').on(t.createdAt),
    index('audit_user_idx').on(t.userId),
    index('audit_action_idx').on(t.action),
  ],
);

// ── M2: media, tag, slide, importazioni ──────────────────────────────────────

export const imports = sqliteTable(
  'imports',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    kind: text('kind').$type<ImportKind>().notNull(),
    name: text('name').notNull(),
    status: text('status').$type<ImportStatus>().notNull(),
    tagId: integer('tag_id').references((): AnySQLiteColumn => tags.id, { onDelete: 'set null' }),
    options: text('options', { mode: 'json' }).$type<ImportOptions>().notNull(),
    /** Ordine dei file scelto dall'utente (nomi salvati su disco). */
    fileOrder: text('file_order', { mode: 'json' }).$type<string[]>(),
    totalItems: integer('total_items').notNull().default(0),
    processedItems: integer('processed_items').notNull().default(0),
    failedItems: integer('failed_items').notNull().default(0),
    errors: text('errors', { mode: 'json' }).$type<ImportErrorItem[]>().notNull().default([]),
    searchText: text('search_text').notNull().default(''),
    createdBy: integer('created_by').references(() => users.id, { onDelete: 'set null' }),
    createdAt: integer('created_at').notNull().$defaultFn(now),
    startedAt: integer('started_at'),
    finishedAt: integer('finished_at'),
  },
  (t) => [index('imports_created_idx').on(t.createdAt), index('imports_status_idx').on(t.status)],
);

export const media = sqliteTable(
  'media',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    uid: text('uid').notNull().unique(),
    kind: text('kind').$type<MediaKind>().notNull(),
    originalName: text('original_name').notNull(),
    mime: text('mime').notNull(),
    sizeBytes: integer('size_bytes').notNull(),
    width: integer('width'),
    height: integer('height'),
    durationMs: integer('duration_ms'),
    checksum: text('checksum').notNull(),
    filePath: text('file_path').notNull(),
    thumbPath: text('thumb_path'),
    importId: integer('import_id').references(() => imports.id, { onDelete: 'set null' }),
    searchText: text('search_text').notNull().default(''),
    createdBy: integer('created_by').references(() => users.id, { onDelete: 'set null' }),
    createdAt: integer('created_at').notNull().$defaultFn(now),
    updatedAt: integer('updated_at').notNull().$defaultFn(now),
  },
  (t) => [
    index('media_checksum_idx').on(t.checksum),
    index('media_created_idx').on(t.createdAt),
    index('media_kind_idx').on(t.kind),
    index('media_import_idx').on(t.importId),
  ],
);

export const tags = sqliteTable(
  'tags',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    name: text('name').notNull(),
    color: text('color'),
    createdBy: integer('created_by').references(() => users.id, { onDelete: 'set null' }),
    createdAt: integer('created_at').notNull().$defaultFn(now),
    updatedAt: integer('updated_at').notNull().$defaultFn(now),
  },
  // Nomi unici senza distinzione di maiuscole.
  (t) => [uniqueIndex('tags_name_lower_idx').on(sql`lower(${t.name})`)],
);

export const slides = sqliteTable(
  'slides',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    name: text('name').notNull(),
    type: text('type').$type<SlideType>().notNull(),
    config: text('config', { mode: 'json' }).$type<SlideContent['config']>().notNull(),
    defaultDurationMs: integer('default_duration_ms').notNull().default(10_000),
    thumbPath: text('thumb_path'),
    importId: integer('import_id').references(() => imports.id, { onDelete: 'set null' }),
    searchText: text('search_text').notNull().default(''),
    createdBy: integer('created_by').references(() => users.id, { onDelete: 'set null' }),
    createdAt: integer('created_at').notNull().$defaultFn(now),
    updatedAt: integer('updated_at').notNull().$defaultFn(now),
  },
  (t) => [
    index('slides_updated_idx').on(t.updatedAt),
    index('slides_name_idx').on(t.name),
    index('slides_type_idx').on(t.type),
    index('slides_import_idx').on(t.importId),
  ],
);

export const slideTags = sqliteTable(
  'slide_tags',
  {
    slideId: integer('slide_id')
      .notNull()
      .references(() => slides.id, { onDelete: 'cascade' }),
    tagId: integer('tag_id')
      .notNull()
      .references(() => tags.id, { onDelete: 'cascade' }),
  },
  (t) => [
    primaryKey({ columns: [t.slideId, t.tagId] }),
    index('slide_tags_tag_idx').on(t.tagId, t.slideId),
  ],
);

export const slideMedia = sqliteTable(
  'slide_media',
  {
    slideId: integer('slide_id')
      .notNull()
      .references(() => slides.id, { onDelete: 'cascade' }),
    mediaId: integer('media_id')
      .notNull()
      .references(() => media.id, { onDelete: 'restrict' }),
  },
  (t) => [
    primaryKey({ columns: [t.slideId, t.mediaId] }),
    index('slide_media_media_idx').on(t.mediaId),
  ],
);

/** Slide incluse nelle composizioni (livelli `slide`): per cicli, utilizzo ed eliminazione. */
export const slideRefs = sqliteTable(
  'slide_refs',
  {
    slideId: integer('slide_id')
      .notNull()
      .references(() => slides.id, { onDelete: 'cascade' }),
    refSlideId: integer('ref_slide_id')
      .notNull()
      .references(() => slides.id, { onDelete: 'restrict' }),
    /** Livelli che la includono. */
    count: integer('count').notNull().default(1),
  },
  (t) => [
    primaryKey({ columns: [t.slideId, t.refSlideId] }),
    index('slide_refs_ref_idx').on(t.refSlideId),
  ],
);

// ── M3: canali e schermi ─────────────────────────────────────────────────────

export const channels = sqliteTable(
  'channels',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    name: text('name').notNull(),
    slug: text('slug').notNull().unique(),
    description: text('description').notNull().default(''),
    layout: text('layout').$type<ChannelLayout>().notNull(),
    layoutOptions: text('layout_options', { mode: 'json' }).$type<LayoutOptions>().notNull(),
    background: text('background').notNull().default('#000000'),
    searchText: text('search_text').notNull().default(''),
    createdBy: integer('created_by').references(() => users.id, { onDelete: 'set null' }),
    createdAt: integer('created_at').notNull().$defaultFn(now),
    updatedAt: integer('updated_at').notNull().$defaultFn(now),
  },
  (t) => [index('channels_name_idx').on(t.name), index('channels_updated_idx').on(t.updatedAt)],
);

export const channelSlides = sqliteTable(
  'channel_slides',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    channelId: integer('channel_id')
      .notNull()
      .references(() => channels.id, { onDelete: 'cascade' }),
    slideId: integer('slide_id')
      .notNull()
      .references(() => slides.id, { onDelete: 'restrict' }),
    position: integer('position').notNull(),
    durationMs: integer('duration_ms'),
    isEnabled: integer('is_enabled', { mode: 'boolean' }).notNull().default(true),
    validFrom: integer('valid_from'),
    validTo: integer('valid_to'),
  },
  (t) => [
    index('channel_slides_channel_idx').on(t.channelId, t.position),
    index('channel_slides_slide_idx').on(t.slideId),
  ],
);

export const screens = sqliteTable(
  'screens',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    name: text('name').notNull(),
    slug: text('slug').notNull().unique(),
    location: text('location').notNull().default(''),
    publicKey: text('public_key').notNull().unique(),
    width: integer('width').notNull().default(1920),
    height: integer('height').notNull().default(1080),
    orientation: text('orientation').$type<Orientation>().notNull().default('landscape'),
    defaultChannelId: integer('default_channel_id').references(() => channels.id, {
      onDelete: 'set null',
    }),
    lastSeenAt: integer('last_seen_at'),
    lastIp: text('last_ip'),
    playerInfo: text('player_info', { mode: 'json' }).$type<PlayerInfo>(),
    searchText: text('search_text').notNull().default(''),
    createdBy: integer('created_by').references(() => users.id, { onDelete: 'set null' }),
    createdAt: integer('created_at').notNull().$defaultFn(now),
    updatedAt: integer('updated_at').notNull().$defaultFn(now),
  },
  (t) => [
    index('screens_name_idx').on(t.name),
    index('screens_channel_idx').on(t.defaultChannelId),
  ],
);

// ── M4: programmazione ───────────────────────────────────────────────────────

export const schedules = sqliteTable(
  'schedules',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    screenId: integer('screen_id')
      .notNull()
      .references(() => screens.id, { onDelete: 'cascade' }),
    channelId: integer('channel_id')
      .notNull()
      .references(() => channels.id, { onDelete: 'cascade' }),
    name: text('name').notNull().default(''),
    priority: integer('priority').notNull().default(0),
    daysOfWeek: integer('days_of_week').notNull().default(127),
    startTime: text('start_time'),
    endTime: text('end_time'),
    startDate: text('start_date'),
    endDate: text('end_date'),
    isEnabled: integer('is_enabled', { mode: 'boolean' }).notNull().default(true),
    searchText: text('search_text').notNull().default(''),
    createdBy: integer('created_by').references(() => users.id, { onDelete: 'set null' }),
    createdAt: integer('created_at').notNull().$defaultFn(now),
    updatedAt: integer('updated_at').notNull().$defaultFn(now),
  },
  (t) => [
    index('schedules_screen_idx').on(t.screenId),
    index('schedules_channel_idx').on(t.channelId),
  ],
);

// ── Contatori "chiama numero" ────────────────────────────────────────────────

export const counters = sqliteTable(
  'counters',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    name: text('name').notNull(),
    searchText: text('search_text').notNull().default(''),
    /** Token della pagina degli operatori: chi lo conosce può far avanzare il contatore. */
    publicToken: text('public_token').notNull().unique(),
    value: integer('value').notNull().default(0),
    keepHistory: integer('keep_history', { mode: 'boolean' }).notNull().default(true),
    wrapAt: integer('wrap_at'),
    createdBy: integer('created_by').references(() => users.id, { onDelete: 'set null' }),
    createdAt: integer('created_at').notNull().$defaultFn(now),
    updatedAt: integer('updated_at').notNull().$defaultFn(now),
  },
  (t) => [index('counters_name_idx').on(t.name)],
);

export const counterCalls = sqliteTable(
  'counter_calls',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    counterId: integer('counter_id')
      .notNull()
      .references(() => counters.id, { onDelete: 'cascade' }),
    number: integer('number').notNull(),
    label: text('label').notNull(),
    createdAt: integer('created_at').notNull().$defaultFn(now),
  },
  (t) => [index('counter_calls_counter_idx').on(t.counterId, t.id)],
);
