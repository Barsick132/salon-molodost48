/**
 * Integrations plugin — exposes integration configs to all routes.
 * Provides a typed getter for each known integration.
 */

import fp from 'fastify-plugin';
import type { FastifyPluginAsync } from 'fastify';
import { DEFAULT_DIKIDI_URL, DEFAULT_DIKIDI_BUTTON_LABEL } from '@molodost/shared';
import type { DikidiConfig } from '@molodost/shared';

declare module 'fastify' {
  interface FastifyInstance {
    integrations: {
      getDikidi(): Promise<DikidiConfig>;
    };
  }
}

const plugin: FastifyPluginAsync = async (app) => {
  app.decorate('integrations', {
    async getDikidi() {
      const row = await app.prisma.integrationConfig.findUnique({
        where: { id: 'dikidi' },
      });
      if (!row) {
        // Safe defaults when nothing is configured yet
        return {
          enabled: false,
          widgetUrl: DEFAULT_DIKIDI_URL,
          buttonLabel: DEFAULT_DIKIDI_BUTTON_LABEL,
        };
      }
      const cfg = (row.config as Partial<DikidiConfig>) ?? {};
      return {
        enabled: row.enabled,
        widgetUrl: cfg.widgetUrl ?? DEFAULT_DIKIDI_URL,
        buttonLabel: cfg.buttonLabel ?? DEFAULT_DIKIDI_BUTTON_LABEL,
      };
    },
  });
};

export default fp(plugin, { name: 'integrations' });