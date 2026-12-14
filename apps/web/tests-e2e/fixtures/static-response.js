/**
 * Mock API server — used by Playwright E2E tests.
 *
 * Public endpoints served from JSON fixtures; admin endpoints return
 * a few static payloads so the admin pages render with realistic data
 * for visual-audit screenshots. Auth endpoints always succeed so the
 * login form can be exercised end-to-end.
 *
 * Anything we don't explicitly handle returns 501 \u2014 better than a
 * misleading success.
 */
import http from 'node:http';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const __dirname = dirname(fileURLToPath(import.meta.url));

const SETTINGS = JSON.parse(readFileSync(join(__dirname, 'site-settings.json'), 'utf8'));
const BLOCKS = JSON.parse(readFileSync(join(__dirname, 'blocks.json'), 'utf8'));
const SERVICES = JSON.parse(readFileSync(join(__dirname, 'services.json'), 'utf8'));

const ADMIN_USER = {
  id: 'admin-cuid',
  email: 'support@molodost48.ru',
  displayName: 'Администратор',
  role: 'admin',
};
const SESSION_TOKEN = 'mock-session-' + Math.random().toString(36).slice(2);

const server = http.createServer((req, res) => {
  const origin = req.headers.origin || '*';
  res.setHeader('Access-Control-Allow-Origin', origin);
  res.setHeader('Vary', 'Origin');
  res.setHeader('Access-Control-Allow-Credentials', 'true');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PATCH, PUT, DELETE, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

  if (req.method === 'OPTIONS') {
    res.writeHead(204).end();
    return;
  }

  // PUBLIC -----------------------------------------------------------

  if (req.method === 'GET' && req.url === '/api/settings') {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify(SETTINGS));
    return;
  }
  if (req.method === 'GET' && req.url === '/api/blocks') {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ blocks: BLOCKS }));
    return;
  }
  if (req.method === 'GET' && req.url === '/api/services') {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ categories: SERVICES }));
    return;
  }
  if (req.method === 'GET' && /\/api\/services\/[\w-]+/.test(req.url)) {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify(SERVICES[0]));
    return;
  }
  if (req.method === 'GET' && req.url.startsWith('/media/')) {
    const svg =
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><rect width="32" height="32" fill="#E11D48"/></svg>';
    res.writeHead(200, { 'Content-Type': 'image/svg+xml' });
    res.end(svg);
    return;
  }

  // AUTH (mock) ------------------------------------------------------

  if (req.method === 'POST' && req.url === '/api/admin/auth/login') {
    res.setHeader('Set-Cookie', `molodost48_session=${SESSION_TOKEN}; Path=/; HttpOnly`);
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ user: ADMIN_USER }));
    return;
  }
  if (req.method === 'GET' && req.url === '/api/admin/auth/me') {
    // The mock always returns the user; the admin layout only checks that
    // it got a 200.
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify(ADMIN_USER));
    return;
  }
  if (req.method === 'POST' && req.url === '/api/admin/auth/logout') {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ ok: true }));
    return;
  }

  // ADMIN services --------------------------------------------------

  if (req.method === 'GET' && req.url === '/api/admin/services/categories') {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(
      JSON.stringify({
        categories: SERVICES.map((c, i) => ({
          id: c.id,
          name: c.name,
          slug: c.slug,
          icon: c.icon,
          description: c.description,
          order: i,
          isActive: true,
          serviceCount: c.services.length,
          createdAt: '2024-01-01T00:00:00Z',
          updatedAt: '2024-01-01T00:00:00Z',
        })),
      }),
    );
    return;
  }
  if (req.method === 'GET' && req.url?.split('?')[0] === '/api/admin/services') {
    const flat = SERVICES.flatMap((c) =>
      c.services.map((s) => ({
        ...s,
        category: { id: c.id, name: c.name, slug: c.slug },
      })),
    );
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ services: flat }));
    return;
  }

  // ADMIN blocks ----------------------------------------------------

  if (req.method === 'GET' && req.url === '/api/admin/blocks') {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ blocks: BLOCKS }));
    return;
  }

  // ADMIN site (settings) -------------------------------------------

  if (req.method === 'GET' && req.url === '/api/admin/site') {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify(SETTINGS));
    return;
  }

  // Anything else returns 501
  res.writeHead(501, { 'Content-Type': 'application/json' });
  res.end(
    JSON.stringify({
      error: { code: 'mock_only', message: `mock does not implement ${req.method} ${req.url}` },
    }),
  );
});

const port = Number(process.env.MOCK_PORT) || 4174;
server.listen(port, () => {
  console.log(`[mock-api] http://127.0.0.1:${port}`);
});
