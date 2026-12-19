import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

export async function checkProductStorage({ fetchSite, owner, get, change }) {
  const admin = '/api/admin/products';
  const list = '/api/products';
  const menu = async () => (await get('/api/settings')).products;
  const publicIds = async () => (await get(list)).items.map((item) => item.id);
  const home = async () => get('/api/blocks');
  const selectedIds = async () => (await home()).products.map((item) => item.id);
  const sitemap = async () => (await fetchSite('/sitemap.xml')).text();
  const initial = await get(admin, owner);
  assert.equal(initial.options.enabled, false);
  assert.equal((await fetchSite(admin)).status, 401);
  assert.equal((await fetchSite(list)).status, 404);
  assert.equal(await menu(), null);
  let revision = initial.revision;
  const write = async (path, body, status = 200, match = revision) => {
    const response = await change('products' + path, path ? 'PUT' : 'POST', body, {
      ...owner,
      'If-Match': String(match),
    });
    assert.equal(response.status, status, 'products' + path);
    if (!response.ok) return;
    const data = await response.json();
    assert.equal(data.revision, ++revision);
    return data.items;
  };
  const options = { enabled: true, title: 'Домашний уход', description: 'Подборка салона' };
  await write('/options', options);
  assert.equal(await menu(), null);
  const form = new FormData();
  const bytes = await readFile(new URL('../public/images/copper.webp', import.meta.url));
  form.append('file', new Blob([bytes], { type: 'image/webp' }), 'product.webp');
  const upload = await fetchSite(admin + '/images', { method: 'POST', headers: owner, body: form });
  assert.equal(upload.status, 200);
  const { url: imageUrl } = await upload.json();
  assert.ok(imageUrl.startsWith(list + '/images/'));
  const preview = imageUrl.replace(list, admin);
  assert.equal((await fetchSite(preview)).status, 401);
  assert.equal((await fetchSite(preview, { headers: owner })).status, 200);
  assert.equal((await fetchSite(imageUrl)).status, 404);

  const oil = {
    title: 'Масло & блеск',
    description: 'Для укладки',
    price: 1990,
    brand: 'Молодость',
    volume: '40 мл',
    serviceCategoryId: 'parikmakherskiy-zal-zhenskie',
    imageUrl,
  };
  assert.equal((await change('products', 'POST', oil, {})).status, 401);
  await write('', oil, 409, initial.revision);
  await write('', { ...oil, imageUrl: imageUrl.replace(list, '/api/promotions') }, 400);
  await write('', { ...oil, price: 0 }, 400);
  await write('', { ...oil, price: 1.5 }, 400);
  const cream = { title: 'Крем', description: 'Для рук', price: 900, demo: true };
  const [demo] = await write('', cream);
  const demoPath = '/products/' + demo.id;
  assert.match(await (await fetchSite(demoPath)).text(), /name="robots" content="noindex/);
  assert.match(await (await fetchSite('/products')).text(), /name="robots" content="noindex/);
  assert.ok(!(await sitemap()).includes('/products'));
  await write('/' + demo.id, { ...cream, archived: true });
  assert.equal(await menu(), null);
  assert.equal((await fetchSite(list)).status, 404);
  await write('/' + demo.id, cream);
  const [first] = await write('', oil);
  const [extra] = await write('', { title: 'Шампунь', description: 'Для волос', price: 1200 });
  assert.deepEqual(await publicIds(), [extra.id, first.id, demo.id]);
  assert.equal((await menu()).title, options.title);
  assert.equal((await fetchSite(imageUrl, { method: 'HEAD' })).status, 200);
  const detailPath = '/products/' + first.id;
  const share = await (await fetchSite(detailPath)).text();
  assert.match(share, /property="og:title" content="Масло &amp; блеск — /);
  assert.ok(share.includes(imageUrl));
  assert.ok((await sitemap()).includes(owner.origin + detailPath));
  assert.ok(!(await sitemap()).includes(demoPath));

  const selection = [first.id, demo.id];
  const result = await change('blocks', 'POST', { type: 'products', payload: { selection } });
  assert.equal(result.status, 200);
  const { block } = await result.json();
  const saved = async () =>
    (await get('/api/admin/blocks', owner)).blocks.find((item) => item.id === block.id);
  const edit = async (body) =>
    assert.equal((await change('blocks/' + block.id, 'PATCH', body)).status, 200);
  assert.deepEqual(await selectedIds(), selection);
  assert.ok(!JSON.stringify(await home()).includes(extra.id));

  const ids = [demo.id, first.id, extra.id, ...initial.items.map((item) => item.id)];
  await write('/order', { ids: [first.id, ...ids.slice(1)] }, 400);
  await write('/order', { ids });
  assert.deepEqual(await publicIds(), ids.slice(0, 3));
  assert.deepEqual(await selectedIds(), selection);
  await write('/' + first.id, { ...oil, archived: true });
  assert.deepEqual(await selectedIds(), [demo.id]);
  assert.ok(!JSON.stringify(await home()).includes(first.id));
  assert.equal((await fetchSite(detailPath)).status, 404);
  assert.equal((await fetchSite(imageUrl)).status, 404);
  assert.equal((await fetchSite(preview, { headers: owner })).status, 200);
  assert.ok(!(await sitemap()).includes(first.id));
  assert.deepEqual((await saved()).payload.selection, selection);
  await write('/' + first.id, { ...oil, price: 2200 });
  assert.deepEqual(await selectedIds(), selection);
  assert.equal((await home()).products[0].price, 2200);
  assert.equal((await fetchSite(imageUrl)).status, 200);
  await edit({ enabled: false });
  assert.deepEqual(await selectedIds(), []);
  assert.deepEqual(await publicIds(), ids.slice(0, 3));
  await edit({ enabled: true, payload: { selection: [] } });
  assert.ok(!(await home()).blocks.some((item) => item.id === block.id));
  await edit({ payload: { selection } });
  await write('/options', { ...options, enabled: false });
  assert.equal(await menu(), null);
  assert.deepEqual(await selectedIds(), []);
  for (const path of [list, imageUrl, detailPath, '/products'])
    assert.equal((await fetchSite(path)).status, 404, path);
  assert.deepEqual((await saved()).payload.selection, selection);
  assert.equal((await change('blocks/' + block.id, 'DELETE')).status, 200);
  console.log(
    'Products, independent selection, archives, demo indexing and protected photos passed.',
  );
}
