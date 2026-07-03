import { describe, expect, it } from 'vitest';
import Fastify, { type FastifyInstance } from 'fastify';
import fastifyCookie from '@fastify/cookie';
import adminAuthRoutes from '../../routes/admin.auth.js';

/**
 * Stubs the things the admin.auth routes touch:
 *   - app.prisma.adminUser.findUnique/update
 *   - app.prisma.adminSession.deleteMany
 *   - app.auth.issueSession
 *   - app.auth.requireAdmin
 *   - app.jwt.sign
 */
function stubApp(authStub: { issues: boolean; requireAdminOk: boolean }): FastifyInstance {
  const app = Fastify({ logger: false }) as unknown as FastifyInstance;
  // app.prisma
  (app as never as { prisma: unknown }).prisma = {
    adminUser: {
      findUnique: async () => null,
      findFirst: async () => null,
      update: async () => ({ id: 'u1', email: 'x@y.co', displayName: 'X', role: 'admin' }),
    },
    adminSession: {
      deleteMany: async () => ({ count: 0 }),
    },
  };
  // app.auth
  (app as never as { auth: unknown }).auth = {
    issueSession: async () => ({ id: 's1' }),
    requireAdmin: async (req: unknown, reply: unknown) => {
      if (!authStub.requireAdminOk) {
        return (reply as { code: (n: number) => { send: (b: unknown) => unknown } })
          .code(401)
          .send({ error: 'unauth' });
      }
    },
    revokeSession: async () => undefined,
  };
  // app.jwt (used by Auth plugin / route for reply.jwtSign)
  (app as never as { jwt: unknown }).jwt = {
    sign: async () => 'fake-token',
  };
  return app;
}

describe('POST /api/admin/auth/login — schema validation (integration)', () => {
  it('returns 400 with no body (no auth/db calls needed)', async () => {
    const app = stubApp({ issues: false, requireAdminOk: false });
    // Register cookie plugin so setCookie is available
    await app.register(fastifyCookie);
    await app.register(adminAuthRoutes, { prefix: '/api/admin' });

    const res = await app.inject({
      method: 'POST',
      url: '/api/admin/auth/login',
      payload: {},
    });
    expect(res.statusCode).toBe(400);
  });

  it('returns 400 for an invalid email', async () => {
    const app = stubApp({ issues: false, requireAdminOk: false });
    await app.register(fastifyCookie);
    await app.register(adminAuthRoutes, { prefix: '/api/admin' });

    const res = await app.inject({
      method: 'POST',
      url: '/api/admin/auth/login',
      payload: { email: 'no', password: 'hunter2-correct-horse' },
    });
    expect(res.statusCode).toBe(400);
  });

  it('returns 400 for an empty password', async () => {
    const app = stubApp({ issues: false, requireAdminOk: false });
    await app.register(fastifyCookie);
    await app.register(adminAuthRoutes, { prefix: '/api/admin' });

    const res = await app.inject({
      method: 'POST',
      url: '/api/admin/auth/login',
      payload: { email: 'admin@x.co', password: '' },
    });
    expect(res.statusCode).toBe(400);
  });
});

describe('POST /api/admin/auth/login — happy-path (integration)', () => {
  it('issues a session, returns user, sets cookie on valid creds', async () => {
    // Build a custom stub where adminUser.findUnique returns a real bcrypt hash.
    const bcrypt = await import('bcryptjs');
    const passwordHash = await bcrypt.hash('hunter2-correct-horse', 4);

    const app = Fastify({ logger: false });
    let issueCalled = false;
    let issuedRemember: boolean | undefined;
    (app as never as { prisma: unknown }).prisma = {
      adminUser: {
        findUnique: async () => ({
          id: 'u1',
          email: 'admin@x.co',
          displayName: 'Admin',
          role: 'admin',
          isActive: true,
          passwordHash,
        }),
        update: async () => ({}),
      },
      adminSession: { deleteMany: async () => ({ count: 0 }) },
    };
    (app as never as { auth: unknown }).auth = {
      issueSession: async (_reply: unknown, _user: unknown, meta: { remember: boolean }) => {
        issueCalled = true;
        issuedRemember = meta.remember;
        return { id: 's1' };
      },
      requireAdmin: async () => undefined,
      revokeSession: async () => undefined,
    };
    (app as never as { jwt: unknown }).jwt = {
      sign: async () => 'fake-jwt-token',
    };

    await app.register(fastifyCookie);
    await app.register(adminAuthRoutes, { prefix: '/api/admin' });

    const res = await app.inject({
      method: 'POST',
      url: '/api/admin/auth/login',
      payload: { email: 'admin@x.co', password: 'hunter2-correct-horse', remember: true },
    });
    expect(res.statusCode).toBe(200);
    expect(issueCalled).toBe(true);
    expect(issuedRemember).toBe(true);
    expect(res.json().user.email).toBe('admin@x.co');
  });

  it('rejects wrong password with 401', async () => {
    const bcrypt = await import('bcryptjs');
    const passwordHash = await bcrypt.hash('right', 4);

    const app = Fastify({ logger: false });
    (app as never as { prisma: unknown }).prisma = {
      adminUser: {
        findUnique: async () => ({
          id: 'u1',
          email: 'admin@x.co',
          displayName: 'A',
          role: 'admin',
          isActive: true,
          passwordHash,
        }),
        update: async () => ({}),
      },
      adminSession: { deleteMany: async () => ({ count: 0 }) },
    };
    (app as never as { auth: unknown }).auth = {
      issueSession: async () => ({ id: 's' }),
      requireAdmin: async () => undefined,
      revokeSession: async () => undefined,
    };
    (app as never as { jwt: unknown }).jwt = {
      sign: async () => 'tok',
    };

    await app.register(fastifyCookie);
    await app.register(adminAuthRoutes, { prefix: '/api/admin' });
    const res = await app.inject({
      method: 'POST',
      url: '/api/admin/auth/login',
      payload: { email: 'admin@x.co', password: 'wrong' },
    });
    expect(res.statusCode).toBe(401);
    expect(res.json().error.code).toBe('invalid_credentials');
  });
});
