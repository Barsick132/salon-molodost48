import { build } from 'vite';
import { cp, mkdir, readFile, readdir, rm } from 'node:fs/promises';
import { extname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const web = fileURLToPath(new URL('../', import.meta.url));
const root = resolve(web, '../..');
const output = resolve(root, 'dist');
const client = resolve(web, 'dist');
const types = {
  '.html': 'text/html',
  '.css': 'text/css',
  '.js': 'text/javascript',
  '.svg': 'image/svg+xml',
  '.webp': 'image/webp',
  '.woff2': 'font/woff2',
};

await build({
  root: web,
  mode: 'sites',
  define: { 'import.meta.env.VITE_API_BASE': JSON.stringify('/api') },
  build: { outDir: client, sourcemap: false },
});
const files = {};
for (const entry of await readdir(client, { recursive: true, withFileTypes: true })) {
  if (!entry.isFile()) continue;
  const path = resolve(entry.parentPath, entry.name);
  const type = types[extname(path)];
  if (!type) throw new Error('Add support for this Vite asset before publishing: ' + entry.name);
  const binary = type === 'image/webp' || type === 'font/woff2';
  const body = await readFile(path, binary ? 'base64' : 'utf8');
  files[path.slice(client.length).replaceAll('\\', '/')] = { type, body, binary };
}
if (!files['/index.html']) throw new Error('Missing SPA entry');
await rm(output, { recursive: true, force: true });
await build({
  configFile: false,
  root: web,
  publicDir: false,
  define: { __SITE_FILES__: JSON.stringify(files) },
  resolve: { alias: { '@molodost/shared': resolve(root, 'packages/shared/src/index.ts') } },
  build: {
    target: 'es2022',
    outDir: resolve(output, 'server'),
    emptyOutDir: true,
    lib: { entry: resolve(web, 'sites/index.ts'), formats: ['es'], fileName: () => 'index.js' },
    rollupOptions: { output: { inlineDynamicImports: true } },
  },
});
await mkdir(resolve(output, '.openai'), { recursive: true });
await cp(resolve(root, '.openai/hosting.json'), resolve(output, '.openai/hosting.json'));
await cp(resolve(root, 'drizzle'), resolve(output, '.openai/drizzle'), { recursive: true });
