/**
 * Test helper — build a minimal Fastify instance with a fake
 * `prisma` decorator so route handlers can be exercised without
 * a real database.
 *
 * Usage:
 *   import { buildTestApp } from './helpers/mini-app.js';
 *   const app = await buildTestApp((app) => {
 *     app.decorate('prisma', fakePrisma);
 *     await app.register(myRoute);
 *   });
 *
 *   const res = await app.inject({ method: 'GET', url: '/api/foo' });
 */

import Fastify, { type FastifyInstance } from 'fastify';

export async function buildTestApp(
  setup: (app: FastifyInstance) => Promise<void> | void,
): Promise<FastifyInstance> {
  const app = Fastify({ logger: false });
  await setup(app);
  await app.ready();
  return app;
}
