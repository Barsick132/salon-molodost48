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
