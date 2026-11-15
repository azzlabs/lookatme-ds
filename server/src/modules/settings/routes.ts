import { settingsSchema, type SettingsDto } from '@lookatme/shared';
import type { FastifyInstance } from 'fastify';
import type { AppContext } from '../../context.js';
import { audit } from '../../lib/audit.js';
import { currentUser, requireRole } from '../../lib/auth.js';
import { getSettings, updateSettings } from '../../lib/settings.js';

export function settingsRoutes(app: FastifyInstance, { db, realtime }: AppContext): void {
  app.get('/api/settings', { preHandler: requireRole('viewer') }, async (): Promise<SettingsDto> =>
    getSettings(db),
  );

  app.put(
    '/api/settings',
    { preHandler: requireRole('admin') },
    async (request): Promise<SettingsDto> => {
      const me = currentUser(request);
      const input = settingsSchema.parse(request.body);
      updateSettings(db, input);
      audit(db, { userId: me.id, action: 'update', entity: 'settings', details: input });
      realtime.dataChanged('settings');
      return getSettings(db);
    },
  );
}
