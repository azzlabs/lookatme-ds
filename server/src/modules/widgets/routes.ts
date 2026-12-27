import { DATA_SOURCES, dataSourceParamsSchemas, type WidgetDataEnvelope } from '@lookatme/shared';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { AppContext } from '../../context.js';
import { requestT, requireRole } from '../../lib/auth.js';
import { checkFrame, fetchWpCategories, geocode } from './providers.js';

const httpUrl = z
  .string()
  .url()
  .refine((u) => /^https?:\/\//i.test(u), 'validation.httpOnly');

/** Widget data for the dashboard (previews and editor). Players receive it via WebSocket. */
export function widgetsRoutes(app: FastifyInstance, { sources, fetcher }: AppContext): void {
  const viewer = { preHandler: requireRole('viewer') };
  const editor = { preHandler: requireRole('editor') };

  app.get('/api/widgets/data/:source', viewer, async (request): Promise<WidgetDataEnvelope> => {
    const { source } = z.object({ source: z.enum(DATA_SOURCES) }).parse(request.params);
    const params = dataSourceParamsSchemas[source].parse(request.query) as Record<
      string,
      string | number
    >;
    return sources.get({ source, params });
  });

  app.get('/api/widgets/geocode', editor, async (request) => {
    const { q } = z.object({ q: z.string().trim().min(2).max(100) }).parse(request.query);
    return geocode(fetcher, q);
  });

  app.get('/api/widgets/wordpress/categories', editor, async (request) => {
    const { site } = z.object({ site: httpUrl }).parse(request.query);
    return fetchWpCategories(fetcher, site);
  });

  /** Checks whether a page can be shown in a "web page" slide. */
  app.get('/api/widgets/check-frame', editor, async (request) => {
    const { url } = z.object({ url: httpUrl }).parse(request.query);
    const { reason, ...check } = await checkFrame(fetcher, url);
    return { ...check, reason: requestT(request)(reason.key, reason.params) };
  });
}
