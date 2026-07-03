import { describe, expect, it } from 'vitest';

/**
 * The shared package's index.ts is a barrel — its only purpose is
 * to re-export the public API. This test guards against accidentally
 * dropping an export (e.g. when refactoring the directory structure).
 */
describe('shared index — barrel re-exports', () => {
  it('re-exports every expected constant', async () => {
    const idx = await import('../index.js');
    const expectedConstants = [
      'DEFAULT_ACCENT_COLOR',
      'DEFAULT_ADDRESS',
      'DEFAULT_BOOKING_LABEL',
      'DEFAULT_BRAND_NAME',
      'DEFAULT_BRAND_TAGLINE',
      'DEFAULT_DIKIDI_URL',
      'DEFAULT_EMAIL',
      'DEFAULT_PHONES',
      'DEFAULT_SEO_DESCRIPTION',
      'DEFAULT_SEO_TITLE',
      'DEFAULT_WORKING_HOURS_TEXT',
    ];
    for (const c of expectedConstants) {
      expect(idx).toHaveProperty(c);
      expect((idx as Record<string, unknown>)[c]).toBeDefined();
    }
  });

  it('re-exports every block schema', async () => {
    const idx = await import('../index.js');
    expect(idx.BlockType).toBeDefined();
    expect(idx.HeroBlock).toBeDefined();
    expect(idx.StatsBlock).toBeDefined();
    expect(idx.AdvantagesBlock).toBeDefined();
    expect(idx.CtaStripBlock).toBeDefined();
    expect(idx.BlockPayloadByType).toBeDefined();
    expect(idx.BlockMeta).toBeDefined();
    expect(idx.CreateBlock).toBeDefined();
    expect(idx.UpdateBlock).toBeDefined();
    expect(idx.ReorderBlocks).toBeDefined();
  });

  it('re-exports every site DTO and DEFAULT_SITE_SETTINGS', async () => {
    const idx = await import('../index.js');
    expect(idx.ContactDto).toBeDefined();
    expect(idx.MapDto).toBeDefined();
    expect(idx.VisibilityDto).toBeDefined();
    expect(idx.BrandDto).toBeDefined();
    expect(idx.CtaDto).toBeDefined();
    expect(idx.DEFAULT_SITE_SETTINGS).toBeDefined();
  });

  it('re-exports every admin schema', async () => {
    const idx = await import('../index.js');
    expect(idx.AdminUser).toBeDefined();
    expect(idx.AdminLoginRequest).toBeDefined();
    expect(idx.AdminLoginResponse).toBeDefined();
  });

  it('re-exports every service schema', async () => {
    const idx = await import('../index.js');
    expect(idx.Service).toBeDefined();
    expect(idx.ServiceCategory).toBeDefined();
    expect(idx.YandexServiceRow).toBeDefined();
  });

  it('re-exports common API response shapes', async () => {
    const idx = await import('../index.js');
    expect(idx.ApiError).toBeDefined();
    expect(idx.Pagination).toBeDefined();
    expect(idx.PaginatedList).toBeDefined();
  });
});
