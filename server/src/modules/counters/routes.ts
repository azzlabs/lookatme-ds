import {
  counterActionSchema,
  counterCallsQuerySchema,
  counterInputSchema,
  counterResetSchema,
  countersListQuerySchema,
  type CounterCallDto,
  type CounterDto,
  type CounterOperatorState,
} from '@lookatme/shared';
import { and, count, desc, asc, eq } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { AppContext } from '../../context.js';
import { counterCalls, counters } from '../../db/schema.js';
import { audit } from '../../lib/audit.js';
import { currentUser, requireRole } from '../../lib/auth.js';
import { AppError } from '../../lib/errors.js';
import { listResponse, pageOffset, searchConditionRaw } from '../../lib/list.js';
import {
  callNext,
  callPrevious,
  counterDetail,
  counterSearchText,
  findByToken,
  getCounter,
  listCounters,
  newCounterToken,
  operatorState,
} from './service.js';

const idParams = z.object({ id: z.coerce.number().int().positive() });
const tokenParams = z.object({ token: z.string().min(1).max(100) });

/** Codici di chiusura del WebSocket degli operatori. */
export const COUNTER_WS_CLOSE = { unknown: 4404, revoked: 4403 } as const;

/** Azioni al secondo ammesse per contatore dalla pagina degli operatori. */
const MAX_ACTIONS_PER_SECOND = 5;

export function countersRoutes(app: FastifyInstance, ctx: AppContext): void {
  const { db, realtime, counters: hub } = ctx;
  const viewer = { preHandler: requireRole('viewer') };
  const editor = { preHandler: requireRole('editor') };

  /** Il contatore è cambiato: schermi, operatori collegati e dashboard si aggiornano subito. */
  const changed = (id: number) => {
    void ctx.sources.push({ source: 'counter', params: { id } });
    const row = db.select().from(counters).where(eq(counters.id, id)).get();
    if (row) hub.send(id, { type: 'state', state: operatorState(db, row) });
    realtime.dataChanged('counters', [id]);
  };

  // ── Dashboard ─────────────────────────────────────────────────────────────

  app.get('/api/counters', viewer, async (request) => {
    const q = countersListQuerySchema.parse(request.query);
    const { items, total } = listCounters(db, q);
    return listResponse(items, total, q);
  });

  app.get('/api/counters/:id', viewer, async (request): Promise<CounterDto> => {
    const { id } = idParams.parse(request.params);
    return counterDetail(db, id);
  });

  app.post('/api/counters', editor, async (request, reply): Promise<CounterDto> => {
    const me = currentUser(request);
    const input = counterInputSchema.parse(request.body);
    const row = db
      .insert(counters)
      .values({
        ...input,
        searchText: counterSearchText(input.name),
        publicToken: newCounterToken(),
        createdBy: me.id,
      })
      .returning()
      .get();
    audit(db, {
      userId: me.id,
      action: 'create',
      entity: 'counter',
      entityId: row.id,
      details: { name: row.name },
    });
    realtime.dataChanged('counters', [row.id]);
    reply.status(201);
    return counterDetail(db, row.id);
  });

  app.put('/api/counters/:id', editor, async (request): Promise<CounterDto> => {
    const me = currentUser(request);
    const { id } = idParams.parse(request.params);
    const input = counterInputSchema.parse(request.body);
    getCounter(db, id);
    db.update(counters)
      .set({ ...input, searchText: counterSearchText(input.name), updatedAt: Date.now() })
      .where(eq(counters.id, id))
      .run();
    audit(db, {
      userId: me.id,
      action: 'update',
      entity: 'counter',
      entityId: id,
      details: { name: input.name },
    });
    changed(id);
    return counterDetail(db, id);
  });

  app.delete('/api/counters/:id', editor, async (request, reply) => {
    const me = currentUser(request);
    const { id } = idParams.parse(request.params);
    const row = getCounter(db, id);
    db.delete(counters).where(eq(counters.id, id)).run();
    hub.disconnect(id, COUNTER_WS_CLOSE.unknown, 'Contatore eliminato');
    audit(db, {
      userId: me.id,
      action: 'delete',
      entity: 'counter',
      entityId: id,
      details: { name: row.name },
    });
    void ctx.sources.push({ source: 'counter', params: { id } });
    realtime.dataChanged('counters', [id]);
    return reply.status(204).send();
  });

  /** Imposta il valore (di solito 0, es. a inizio giornata) ed eventualmente svuota lo storico. */
  app.post('/api/counters/:id/reset', editor, async (request): Promise<CounterDto> => {
    const me = currentUser(request);
    const { id } = idParams.parse(request.params);
    const { value, clearHistory } = counterResetSchema.parse(request.body ?? {});
    getCounter(db, id);
    db.transaction((tx) => {
      tx.update(counters).set({ value, updatedAt: Date.now() }).where(eq(counters.id, id)).run();
      if (clearHistory) tx.delete(counterCalls).where(eq(counterCalls.counterId, id)).run();
    });
    audit(db, {
      userId: me.id,
      action: 'reset',
      entity: 'counter',
      entityId: id,
      details: { value, clearHistory },
    });
    changed(id);
    return counterDetail(db, id);
  });

  /** Nuovo link per gli operatori: quello vecchio smette subito di funzionare. */
  app.post('/api/counters/:id/regenerate-token', editor, async (request): Promise<CounterDto> => {
    const me = currentUser(request);
    const { id } = idParams.parse(request.params);
    getCounter(db, id);
    db.update(counters)
      .set({ publicToken: newCounterToken(), updatedAt: Date.now() })
      .where(eq(counters.id, id))
      .run();
    hub.disconnect(id, COUNTER_WS_CLOSE.revoked, 'Link non più valido');
    audit(db, { userId: me.id, action: 'regenerate-token', entity: 'counter', entityId: id });
    realtime.dataChanged('counters', [id]);
    return counterDetail(db, id);
  });

  app.get('/api/counters/:id/calls', viewer, async (request) => {
    const { id } = idParams.parse(request.params);
    const q = counterCallsQuerySchema.parse(request.query);
    getCounter(db, id);
    const where = and(eq(counterCalls.counterId, id), searchConditionRaw(counterCalls.label, q.q));
    const dir = q.order === 'asc' ? asc : desc;
    const rows = db
      .select()
      .from(counterCalls)
      .where(where)
      .orderBy(
        q.sort === 'number' ? dir(counterCalls.number) : dir(counterCalls.id),
        dir(counterCalls.id),
      )
      .limit(pageOffset(q).limit)
      .offset(pageOffset(q).offset)
      .all();
    const total = db.select({ n: count() }).from(counterCalls).where(where).get()?.n ?? 0;
    const items: CounterCallDto[] = rows.map((r) => ({
      id: r.id,
      number: r.number,
      label: r.label,
      at: r.createdAt,
    }));
    return listResponse(items, total, q);
  });

  app.delete('/api/counters/:id/calls', editor, async (request, reply) => {
    const me = currentUser(request);
    const { id } = idParams.parse(request.params);
    getCounter(db, id);
    db.delete(counterCalls).where(eq(counterCalls.counterId, id)).run();
    audit(db, { userId: me.id, action: 'clear-history', entity: 'counter', entityId: id });
    changed(id);
    return reply.status(204).send();
  });

  // ── Pagina degli operatori (autenticata dal token nell'URL) ───────────────

  const recent = new Map<number, number[]>();
  const throttle = (id: number) => {
    const now = Date.now();
    const list = (recent.get(id) ?? []).filter((t) => now - t < 1000);
    if (list.length >= MAX_ACTIONS_PER_SECOND) {
      throw new AppError('RATE_LIMITED', 'Troppe chiamate ravvicinate, riprova tra un attimo');
    }
    list.push(now);
    recent.set(id, list);
  };
  const byToken = (token: string) => {
    const row = findByToken(db, token);
    if (!row) throw new AppError('NOT_FOUND', 'Link non valido o non più attivo');
    return row;
  };

  app.get('/api/call/:token', async (request): Promise<CounterOperatorState> => {
    const { token } = tokenParams.parse(request.params);
    return operatorState(db, byToken(token));
  });

  app.post('/api/call/:token/next', async (request): Promise<CounterOperatorState> => {
    const { token } = tokenParams.parse(request.params);
    const { label } = counterActionSchema.parse(request.body);
    const row = byToken(token);
    throttle(row.id);
    const updated = callNext(db, row.id, label);
    changed(row.id);
    return operatorState(db, updated);
  });

  app.post('/api/call/:token/prev', async (request): Promise<CounterOperatorState> => {
    const { token } = tokenParams.parse(request.params);
    counterActionSchema.parse(request.body);
    const row = byToken(token);
    throttle(row.id);
    const updated = callPrevious(db, row.id);
    changed(row.id);
    return operatorState(db, updated);
  });

  app.get('/api/ws/call', { websocket: true }, (socket, request) => {
    const { token } = z.object({ token: z.string().default('') }).parse(request.query);
    const row = findByToken(db, token);
    if (!row) {
      socket.close(COUNTER_WS_CLOSE.unknown, 'Link non valido');
      return;
    }
    hub.add(row.id, socket);
    socket.send(JSON.stringify({ type: 'state', state: operatorState(db, row) }));
  });
}
