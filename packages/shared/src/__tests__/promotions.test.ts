import { describe, expect, it } from 'vitest';
import {
  MAX_HOME_PROMOTIONS,
  MAX_PROMOTIONS,
  PromotionBlock,
  PromotionDetails,
  PromotionOptions,
  PromotionOrder,
  promotionStatus,
  promotionToday,
} from '../index.js';

const offer = { title: 'Уход в подарок', description: 'При окрашивании волос' };
const id = 'ecafd0fa-dac7-4cca-8479-f994fca33568';
const second = '25013643-6acd-45ac-a804-aaeb6ef12ec6';

describe('promotions', () => {
  it('starts hidden and leaves new offers off the home page until chosen', () => {
    expect(PromotionOptions.parse({})).toEqual({ enabled: false, title: 'Акции', description: '' });
    expect(PromotionOptions.safeParse({ title: ' ' }).success).toBe(false);
    expect(PromotionBlock.parse({})).toEqual({
      title: '',
      description: '',
      showLink: true,
      selection: [],
    });
    const item = PromotionDetails.parse({ ...offer, title: ' Уход в подарок ' });
    expect(item).toMatchObject({
      ...offer,
      imageUrl: '',
      photoFocus: 'center',
      archived: false,
      startDate: '',
      endDate: '',
    });
    expect(promotionStatus(item)).toBe('active');
  });

  it('keeps selection order independent of the section order and rejects duplicates', () => {
    const ids = [second, id];
    expect(PromotionOrder.parse({ ids }).ids).toEqual(ids);
    expect(PromotionOrder.safeParse({ ids: Array(MAX_PROMOTIONS + 1).fill(id) }).success).toBe(
      false,
    );
    expect(PromotionBlock.parse({ selection: [id, second] }).selection).toEqual([id, second]);
    for (const selection of [
      [id, id],
      ['unknown'],
      Array.from({ length: MAX_HOME_PROMOTIONS + 1 }, () => crypto.randomUUID()),
    ]) {
      expect(PromotionBlock.safeParse({ selection }).success).toBe(false);
    }
  });

  it('switches offers at midnight in Lipetsk and includes both boundary dates', () => {
    expect(promotionToday(new Date('2028-02-28T20:59:59.999Z'))).toBe('2028-02-28');
    expect(promotionToday(new Date('2028-02-28T21:00:00Z'))).toBe('2028-02-29');
    const item = PromotionDetails.parse({
      ...offer,
      startDate: '2028-02-29',
      endDate: '2028-02-29',
    });
    expect(promotionStatus(item, '2028-02-28')).toBe('scheduled');
    expect(promotionStatus(item, '2028-02-29')).toBe('active');
    expect(promotionStatus(item, '2028-03-01')).toBe('expired');
    expect(promotionStatus({ ...item, archived: true }, '2028-02-29')).toBe('archived');
    expect(promotionStatus({ ...item, startDate: '' }, '2028-02-28')).toBe('active');
    expect(promotionStatus({ ...item, endDate: '' }, '2028-03-01')).toBe('active');
  });

  it.each([
    { title: '  ' },
    { description: '\n' },
    { badge: 'я'.repeat(41) },
    { id },
    { startDate: '2026-02-29' },
    { endDate: '2026-04-31' },
    { startDate: '0000-12-12' },
    { startDate: '2026-1-2' },
    { endDate: '2026-12-03T00:00:00Z' },
    { startDate: '2026-08-02', endDate: '2026-08-01' },
    { imageUrl: '/api/vacancies/images/' + id + '.webp' },
    { imageUrl: '/api/admin/promotions/images/' + id + '.jpg' },
    { imageUrl: '/api/promotions/images/' + id + '.svg' },
    { photoFocus: 'outside' },
  ])('rejects invalid promotion fields %o', (fields) => {
    expect(PromotionDetails.safeParse({ ...offer, ...fields }).success).toBe(false);
  });

  it.each(['webp', 'jpg', 'png'])('accepts only scoped %s uploads', (ext) => {
    const imageUrl = '/api/promotions/images/' + id + '.' + ext;
    expect(PromotionDetails.parse({ ...offer, imageUrl }).imageUrl).toBe(imageUrl);
  });
});
