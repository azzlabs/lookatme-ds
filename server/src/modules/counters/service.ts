import { randomBytes } from 'node:crypto';
import {
  COUNTER_HISTORY_LIMIT,
  COUNTER_WIDGET_CALLS,
  nextCounterValue,
  type CounterCallDto,
  type CounterData,
  type CounterDto,
  type CounterOperatorState,
  type CountersListQuery,
} from '@lookatme/shared';
import { and, count, desc, eq, inArray, lt, sql } from 'drizzle-orm';
import { normalizeSearchText, type Db } from '../../db/index.js';
import { counterCalls, counters } from '../../db/schema.js';
import { AppError } from '../../lib/errors.js';
import { orderBy, pageOffset, searchCondition } from '../../lib/list.js';
import { getSettings } from '../../lib/settings.js';
import type { Tx } from '../tags/service.js';

export type CounterRow = typeof counters.$inferSelect;
type CallRow = typeof counterCalls.$inferSelect;

export const newCounterToken = () => randomBytes(24).toString('base64url');
export const counterSearchText = (name: string) => normalizeSearchText(name);

const toCall = (r: CallRow): CounterCallDto => ({
  id: r.id,
  number: r.number,
  label: r.label,
  at: r.createdAt,
});

/** Latest calls of several counters (one query per counter, there are few per page). */
function lastCalls(db: Tx, ids: number[]): Map<number, CounterCallDto> {
  const out = new Map<number, CounterCallDto>();
  for (const id of ids) {
    const r = db
      .select()
      .from(counterCalls)
      .where(eq(counterCalls.counterId, id))
      .orderBy(desc(counterCalls.id))
      .limit(1)
      .get();
    if (r) out.set(id, toCall(r));
  }
  return out;
}

function callCounts(db: Tx, ids: number[]): Map<number, number> {
  if (!ids.length) return new Map();
  return new Map(
    db
      .select({ id: counterCalls.counterId, n: count() })
      .from(counterCalls)
      .where(inArray(counterCalls.counterId, ids))
      .groupBy(counterCalls.counterId)
      .all()
      .map((r) => [r.id, r.n]),
  );
}

export function toCounterDto(
  row: CounterRow,
  lastCall: CounterCallDto | null = null,
  callCount = 0,
): CounterDto {
  return {
    id: row.id,
    name: row.name,
    value: row.value,
    keepHistory: row.keepHistory,
    wrapAt: row.wrapAt,
    publicToken: row.publicToken,
    lastCall,
    callCount,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

export function getCounter(db: Tx, id: number): CounterRow {
  const row = db.select().from(counters).where(eq(counters.id, id)).get();
  if (!row) throw new AppError('NOT_FOUND', 'errors.counters.notFound');
  return row;
}

export function counterDetail(db: Tx, id: number): CounterDto {
  const row = getCounter(db, id);
  return toCounterDto(row, lastCalls(db, [id]).get(id) ?? null, callCounts(db, [id]).get(id) ?? 0);
}

export function findByToken(db: Tx, token: string): CounterRow | undefined {
  if (!token || token.length > 100) return undefined;
  return db.select().from(counters).where(eq(counters.publicToken, token)).get();
}

const SORT = {
  name: sql`lower(${counters.name})`,
  value: counters.value,
  updatedAt: counters.updatedAt,
};

export function listCounters(db: Db, q: CountersListQuery) {
  const where = searchCondition(counters.searchText, q.q);
  const rows = db
    .select()
    .from(counters)
    .where(where)
    .orderBy(...orderBy(SORT, q.sort, q.order, counters.id))
    .limit(pageOffset(q).limit)
    .offset(pageOffset(q).offset)
    .all();
  const total = db.select({ n: count() }).from(counters).where(where).get()?.n ?? 0;
  const ids = rows.map((r) => r.id);
  const last = lastCalls(db, ids);
  const counts = callCounts(db, ids);
  return {
    items: rows.map((r) => toCounterDto(r, last.get(r.id) ?? null, counts.get(r.id) ?? 0)),
    total,
  };
}

/** Data for widgets (`counter` source). */
export function counterData(db: Tx, id: number): CounterData {
  const row = getCounter(db, id);
  const calls = row.keepHistory
    ? db
        .select()
        .from(counterCalls)
        .where(eq(counterCalls.counterId, id))
        .orderBy(desc(counterCalls.id))
        .limit(COUNTER_WIDGET_CALLS)
        .all()
        .map((r) => ({ number: r.number, label: r.label, at: r.createdAt }))
    : [];
  return { id: row.id, name: row.name, value: row.value, updatedAt: row.updatedAt, calls };
}

export function operatorState(db: Tx, row: CounterRow): CounterOperatorState {
  return {
    name: row.name,
    value: row.value,
    next: nextCounterValue(row.value, row.wrapAt),
    lastCall: lastCalls(db, [row.id]).get(row.id) ?? null,
    updatedAt: row.updatedAt,
    language: getSettings(db).screenLanguage,
  };
}

/** Calls the next number (atomic: two operators at once get different numbers). */
export function callNext(db: Db, id: number, label: string): CounterRow {
  return db.transaction((tx) => {
    const row = getCounter(tx, id);
    const value = nextCounterValue(row.value, row.wrapAt);
    const now = Date.now();
    tx.update(counters).set({ value, updatedAt: now }).where(eq(counters.id, id)).run();
    if (row.keepHistory) {
      tx.insert(counterCalls).values({ counterId: id, number: value, label, createdAt: now }).run();
      pruneHistory(tx, id);
    }
    return { ...row, value, updatedAt: now };
  });
}

/**
 * Goes back one number (correcting a wrong call): if the last recorded call
 * is the one for the current number, it is removed from the history.
 */
export function callPrevious(db: Db, id: number): CounterRow {
  return db.transaction((tx) => {
    const row = getCounter(tx, id);
    if (row.value <= 0) return row;
    const value = row.value - 1;
    const now = Date.now();
    tx.update(counters).set({ value, updatedAt: now }).where(eq(counters.id, id)).run();
    const last = tx
      .select()
      .from(counterCalls)
      .where(eq(counterCalls.counterId, id))
      .orderBy(desc(counterCalls.id))
      .limit(1)
      .get();
    if (last && last.number === row.value) {
      tx.delete(counterCalls).where(eq(counterCalls.id, last.id)).run();
    }
    return { ...row, value, updatedAt: now };
  });
}

function pruneHistory(tx: Tx, id: number) {
  const cutoff = tx
    .select({ id: counterCalls.id })
    .from(counterCalls)
    .where(eq(counterCalls.counterId, id))
    .orderBy(desc(counterCalls.id))
    .limit(1)
    .offset(COUNTER_HISTORY_LIMIT)
    .get();
  if (cutoff) {
    tx.delete(counterCalls)
      .where(and(eq(counterCalls.counterId, id), lt(counterCalls.id, cutoff.id + 1)))
      .run();
  }
}
