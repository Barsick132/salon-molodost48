import { expect } from '@playwright/test';

export async function checkLoft(page) {
  const hero = page.locator('section.hero').first();
  const next = hero.getByRole('button', { name: 'Следующее фото' });
  const previous = hero.getByRole('button', { name: 'Предыдущее фото' });
  const photos = hero.locator('.hero__bg img');
  const booking = hero.locator('a.hero__cta-primary');

  // Vue can briefly render both photos while the outgoing one leaves.
  const expectPhoto = async (name) => {
    await expect
      .poll(() =>
        photos.evaluateAll((images) =>
          images.map((img) => (img.naturalWidth ? img.getAttribute('src') : null)),
        ),
      )
      .toEqual(['/images/' + name + '.webp']);
    await expect(photos).toBeVisible();
  };

  await page.evaluate(() => document.fonts.ready.then(() => true));
  for (const width of [320, 390, 760, 768, 945, 1440, 1920, 1280]) {
    await page.setViewportSize({ width, height: 850 });
    const lines = await hero.locator('h1').evaluate((heading) => {
      return heading.offsetHeight / parseFloat(getComputedStyle(heading).lineHeight);
    });
    expect(lines, 'Cover heading at ' + width + 'px').toBeCloseTo(1, 1);
  }
  await expectPhoto('cover');
  await expect(booking).toBeVisible();
  await expect(booking).toHaveAttribute('href', 'https://dikidi.ru/#widget=212727');
  await next.press('Enter');
  await expectPhoto('manicure');
  await next.click();
  await expectPhoto('copper');
  await next.click();
  await expectPhoto('cover');
  await previous.press('Space');
  await expectPhoto('copper');

  await page.setViewportSize({ width: 320, height: 740 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await next.click();
  await hero.locator('.hero__bg img[src="/images/cover.webp"]').waitFor({ state: 'attached' });
  // Sample at the start, before waiting for the old slide to disappear.
  const motion = await hero.evaluate(async (section) => {
    await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    return section
      .getAnimations({ subtree: true })
      .filter((a) => a.playState === 'running' && a.effect?.getComputedTiming().duration > 0)
      .map((a) => a.animationName || a.transitionProperty || 'running animation');
  });
  expect(motion).toEqual([]);
  await expectPhoto('cover');
  await expect(booking).toBeVisible();
  const surface = hero.locator('.cover');
  const point = (clientX) => ({ identifier: 1, clientX, clientY: 170 });
  await surface.dispatchEvent('touchstart', { touches: [point(215)] });
  await surface.dispatchEvent('touchend', { changedTouches: [point(90)] });
  await expectPhoto('manicure');
  await surface.dispatchEvent('touchstart', { touches: [point(90)] });
  await surface.dispatchEvent('touchend', { changedTouches: [point(215)] });
  await expectPhoto('cover');
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  console.log('Cover gallery passed keyboard, wraparound, mobile and reduced motion checks.');
}

// Serve editable titles only to this tab, leaving the Worker fixtures intact.
export async function checkNames(context, fetchSite) {
  const page = await context.newPage();
  const settings = await (await fetchSite('/api/settings')).json();
  const { blocks } = await (await fetchSite('/api/blocks')).json();
  const cover = blocks.find((block) => block.type === 'hero').payload;
  // Supply the edited snapshot before Vue mounts, as the Worker does in production.
  await page.route('/', async (route) => {
    const html = await (await fetchSite('/')).text();
    const body = html.replace(
      /(<script type="application\/json" id="initial-page">)([\s\S]*?)(<\/script>)/,
      (_, start, raw, end) => {
        const data = JSON.parse(raw);
        data.settings = settings;
        data.home.blocks = blocks;
        return start + JSON.stringify(data).replaceAll('<', '\\u003c') + end;
      },
    );
    await route.fulfill({ body, contentType: 'text/html; charset=utf-8' });
  });
  await page.route('**/api/settings', (route) => route.fulfill({ json: settings }));
  await page.route('**/api/blocks', (route) => route.fulfill({ json: { blocks } }));

  const labels = page.locator('.brand__text, .hero__title, .footer-wordmark > .fitted-name');
  const heading = page.locator('.hero__title');

  async function checkLayout(name, width) {
    // Wait for the font swap and the following resize observation.
    await page.evaluate(async () => {
      await document.fonts.ready;
      await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    });
    const words = name.split(' ');
    await expect
      .poll(
        () =>
          labels.evaluateAll((els) =>
            els.map((el) => {
              const bounds = el.getBoundingClientRect();
              return Array.from(el.querySelectorAll('.name-word'), (word) => {
                const range = document.createRange();
                range.selectNodeContents(word);
                const rect = word.getBoundingClientRect();
                if (range.getClientRects().length !== 1) return 'split';
                if (rect.left < bounds.left - 0.1 || rect.right > bounds.right + 0.1)
                  return 'overflow';
                return word.textContent;
              });
            }),
          ),
        { message: name + ' at ' + width + 'px' },
      )
      .toEqual([words, words, words]);

    // The measured size must either be the original design size or be so
    // close to the limit that another fraction of a pixel overflows.
    const result = await heading.evaluate((el) => {
      const words = Array.from(el.querySelectorAll('.name-word'));
      const lines = new Set(words.map((word) => word.offsetTop)).size;
      const size = parseFloat(getComputedStyle(el).fontSize);
      const available = el.parentElement.getBoundingClientRect().width;
      const original = el.style.fontSize;
      el.style.fontSize = size + 0.05 + 'px';
      const tooWide = words.some((word) => word.getBoundingClientRect().width > available);
      el.style.fontSize = original;
      return { lines, size, available, tooWide };
    });
    expect(result.lines).toBe(words.length);
    expect(result.size).toBeGreaterThan(0);
    if (!result.tooWide) expect(result.size).toBeCloseTo(result.available * 0.194, 1);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
      width,
    );
  }

  for (const [name, width, fallback] of [
    ['МОЛОДОСТЬ', 320, true],
    ['Молодость', 360, false],
    ['Шоколадница', 360, false],
    ['ПАРИКМАХЕРСКАЯ', 375, false],
    ['Мастерская красоты', 390, false],
    ['Арт-студия', 320, false],
    ['IIIIIIIIIII', 360, false],
    ['Ш'.repeat(120), 320, false],
  ]) {
    settings.brand.name = name;
    cover.title = fallback ? '' : name;
    if (fallback) await page.route('**/*.woff2', (route) => route.abort());
    else await page.unroute('**/*.woff2');
    await page.setViewportSize({ width, height: 800 });
    await page.goto('/');
    await expect(labels).toHaveText([name, name, name]);
    await checkLayout(name, width);
  }

  // A previously reduced title should regain all available space after rotation.
  await page.setViewportSize({ width: 740, height: 360 });
  await checkLayout(settings.brand.name, 740);
  await page.close();
}
