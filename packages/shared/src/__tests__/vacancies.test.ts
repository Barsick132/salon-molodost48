import { describe, expect, it } from 'vitest';
import { VacancyDetails, VacancyOptions, VacancyOrder, MAX_VACANCIES } from '../index.js';

const job = { title: 'Колорист', description: 'Сложное окрашивание' };
const id = '4ca7822c-57b3-46f7-b433-fd3576279d26';

describe('vacancies', () => {
  it('starts hidden with no home block and accepts a minimal active position', () => {
    expect(VacancyOptions.parse({})).toEqual({
      enabled: false,
      title: 'Вакансии',
      description: '',
    });
    expect(VacancyOptions.safeParse({ homeBlock: true }).success).toBe(false);
    expect(VacancyOptions.safeParse({ title: '   ' }).success).toBe(false);
    expect(VacancyDetails.parse({ ...job, title: ' Колорист ' })).toMatchObject({
      ...job,
      archived: false,
      imageUrl: '',
      photoFocus: 'center',
      requirements: '',
      applyTo: '',
    });
  });

  it.each([
    { title: '  ' },
    { description: '\n' },
    { requirements: 'я'.repeat(2001) },
    { id },
    { archived: 'false' },
    { photoFocus: 'outside' },
    { imageUrl: '/api/admin/vacancies/images/' + id + '.webp' },
    { imageUrl: '/media/' + id + '.jpg' },
    { imageUrl: '/api/vacancies/images/' + id + '.svg' },
    { imageUrl: '/api/vacancies/images/../other.jpg' },
  ])('rejects invalid vacancy fields %o', (fields) => {
    expect(VacancyDetails.safeParse({ ...job, ...fields }).success).toBe(false);
  });

  it('accepts scoped photos and validates the order body', () => {
    for (const ext of ['webp', 'png', 'jpg']) {
      const imageUrl = '/api/vacancies/images/' + id + '.' + ext;
      expect(VacancyDetails.parse({ ...job, imageUrl }).imageUrl).toBe(imageUrl);
    }
    expect(VacancyOrder.parse({ ids: [id] }).ids).toEqual([id]);
    expect(VacancyOrder.safeParse({ ids: Array(MAX_VACANCIES + 1).fill(id) }).success).toBe(false);
  });

  it.each([
    '8 (900) 123-45-67',
    '+79501112233',
    'jobs+team@example.org',
    'https://t.me/salon',
    'HTTPS://example.org/@team?apply=yes',
  ])('accepts %s as a destination', (applyTo) => {
    expect(VacancyDetails.parse({ ...job, applyTo }).applyTo).toBe(applyTo);
  });

  it.each([
    'http://example.org/',
    'javascript:alert(1)',
    'https://me:secret@example.org',
    'https://[invalid',
    'https:///example.org',
    'https://example.org/path\nname',
    'https://example.org\\@other.org',
    'test@example.org?bcc=x@example.org',
    'test%0A@example.org',
    '900',
    '1234567890123456',
    '+1 234-5678 ext. 9',
  ])('rejects unsupported or malformed contacts %s', (applyTo) => {
    expect(VacancyDetails.safeParse({ ...job, applyTo }).success).toBe(false);
  });
});
