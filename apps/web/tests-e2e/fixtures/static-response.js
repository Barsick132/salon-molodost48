/**
 * Mock API server — used by Playwright E2E tests to serve the public
 * endpoints (GET /api/settings, GET /api/blocks, GET /api/services).
 *
 * This avoids the need to spin up Postgres + the real API in CI.
 * Static dist is served by `vite preview` on :4173, mock on :4174.
 *
 * Endpoints implemented:
 *   GET /api/settings -> static siteSettings
 *   GET /api/blocks    -> 4 enabled blocks (hero/stats/advantages/cta-strip)
 *   GET /api/services  -> 2 categories x 2 services
 *
 * Anything else returns 501.
 */
import http from 'node:http';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const __dirname = dirname(fileURLToPath(import.meta.url));

const SETTINGS = JSON.parse(readFileSync(join(__dirname, 'site-settings.json'), 'utf8'));
const BLOCKS = JSON.parse(readFileSync(join(__dirname, 'blocks.json'), 'utf8'));
const SERVICES = JSON.parse(readFileSync(join(__dirname, 'services.json'), 'utf8'));

const server = http.createServer((req, res) => {
  // Echo the request Origin (cannot use `*` when credentials include).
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
  // /media/* — return a tiny SVG so image src doesn't 404.
  if (req.method === 'GET' && req.url.startsWith('/media/')) {
    const svg =
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><rect width="32" height="32" fill="#E11D48"/></svg>';
    res.writeHead(200, { 'Content-Type': 'image/svg+xml' });
    res.end(svg);
    return;
  }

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
