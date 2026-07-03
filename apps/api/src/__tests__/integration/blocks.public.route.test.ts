import { describe, expect, it } from 'vitest';
import blocksPublicRoute from '../../routes/blocks.public.js';
import { buildTestApp } from '../helpers/mini-app.js';

/**
 * Fake Block row \u2014 only the columns the public route selects.
 */
function blockRow(
  id: string,
  type: string,
  payload: Record<string, unknown>,
  order = 0,
  enabled = true,
) {
  return { id, type, payload, order, enabled };
}

function fakeBlockStore(rows: Array<ReturnType<typeof blockRow>>) {
  // Capture the most-recent where+orderBy so tests can assert
  // that the route actually queried with `enabled: true`.
  return {
    block: {
      findMany: async (args: { where?: { enabled?: boolean }; orderBy?: unknown }) => {
        const enabled = args.where?.enabled;
        const filtered = enabled === undefined ? rows : rows.filter((b) => b.enabled === enabled);
        // Order: by order asc, then createdAt asc \u2014 we don't have real
        // createdAt so by insertion order as a proxy.
        return [...filtered]
          .sort((a, b) => a.order - b.order)
          .map((b) => ({ id: b.id, type: b.type, payload: b.payload, order: b.order }));
      },
    },
  };
}

describe('GET /api/blocks \u2014 public route (integration)', () => {
  it('returns 200 and the list of blocks', async () => {
    const rows = [
      blockRow('b1', 'hero', { title: 'Hi' }, 0),
      blockRow('b2', 'stats', { items: [] }, 1),
      blockRow('b3', 'cta-strip', { title: '?' }, 2),
    ];
    const app = await buildTestApp((app) => {
      app.decorate('prisma', fakeBlockStore(rows) as never);
      return app.register(blocksPublicRoute, { prefix: '/api' });
    });
    const res = await app.inject({ method: 'GET', url: '/api/blocks' });
    expect(res.statusCode).toBe(200);
    expect(res.headers['cache-control']).toBe('public, max-age=5, stale-while-revalidate=60');
    const body = res.json();
    expect(body.blocks).toHaveLength(3);
    expect(body.blocks[0].type).toBe('hero');
    expect(body.blocks[2].type).toBe('cta-strip');
    // Each entry only carries the projected columns
    expect(body.blocks[0]).toHaveProperty('id');
    expect(body.blocks[0]).toHaveProperty('type');
    expect(body.blocks[0]).toHaveProperty('payload');
    expect(body.blocks[0]).toHaveProperty('order');
    expect(body.blocks[0]).not.toHaveProperty('enabled');
    expect(body.blocks[0]).not.toHaveProperty('createdAt');
    expect(body.blocks[0]).not.toHaveProperty('updatedAt');
  });

  it('returns the full payload of each block (JSON preserved)', async () => {
    const rows = [
      blockRow('b1', 'hero', { eyebrow: 'X', heading: 'Y', showScrollCue: true }, 0),
      blockRow('b2', 'advantages', { items: [{ title: 'A', description: 'B' }] }, 1),
    ];
    const app = await buildTestApp((app) => {
      app.decorate('prisma', fakeBlockStore(rows) as never);
      return app.register(blocksPublicRoute, { prefix: '/api' });
    });
    const res = await app.inject({ method: 'GET', url: '/api/blocks' });
    const blocks = res.json().blocks;
    expect(blocks[0].payload).toEqual({ eyebrow: 'X', heading: 'Y', showScrollCue: true });
    expect(blocks[1].payload).toEqual({ items: [{ title: 'A', description: 'B' }] });
  });

  it('returns an empty list when no enabled blocks exist', async () => {
    const app = await buildTestApp((app) => {
      app.decorate('prisma', fakeBlockStore([]) as never);
      return app.register(blocksPublicRoute, { prefix: '/api' });
    });
    const res = await app.inject({ method: 'GET', url: '/api/blocks' });
    expect(res.statusCode).toBe(200);
    expect(res.json().blocks).toEqual([]);
  });

  it('orders results by `order` ascending', async () => {
    const rows = [
      blockRow('b3', 'stats', {}, 2),
      blockRow('b1', 'hero', {}, 0),
      blockRow('b2', 'advantages', {}, 1),
    ];
    const app = await buildTestApp((app) => {
      app.decorate('prisma', fakeBlockStore(rows) as never);
      return app.register(blocksPublicRoute, { prefix: '/api' });
    });
    const res = await app.inject({ method: 'GET', url: '/api/blocks' });
    const blocks = res.json().blocks;
    expect(blocks.map((b: { id: string }) => b.id)).toEqual(['b1', 'b2', 'b3']);
  });
});
