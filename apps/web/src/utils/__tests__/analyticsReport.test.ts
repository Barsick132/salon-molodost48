import { afterEach, expect, it, vi } from 'vitest';
import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils';
import { api } from '@/api/client';
import { analyticsToday, type AnalyticsReport } from '@/types/analytics';
import AnalyticsPage from '@/pages/admin/AnalyticsPage.vue';
import { analyticsCsv, changeText, localTime, metricText, shiftDay } from '../analyticsReport';

vi.mock('@/api/client', () => ({ api: vi.fn() }));
enableAutoUnmount(afterEach);
afterEach(() => {
  vi.resetAllMocks();
});

const current = {
  visitors: 3,
  visits: 4,
  views: 6,
  clicks: 4,
  converted: 2,
  convertedVisitors: 1,
  bookings: 1,
};
const report: AnalyticsReport = {
  from: '2026-11-16',
  to: '2026-11-22',
  previousFrom: '2026-11-09',
  previousTo: '2026-11-15',
  firstDay: '2026-11-01',
  generatedAt: '2026-11-22T16:25:00.000Z',
  current,
  previous: { ...current, converted: 1, visitors: 2 },
  trend: [
    { ...current, label: '2026-11-16' },
    { ...current, label: '2026-11-17', converted: 1 },
  ],
  pages: [{ ...current, page: 'home' }],
  goals: [{ action: 'book', clicks: 2, visits: 1, visitors: 1 }],
  clicks: [
    { action: 'book', page: 'home', area: 'header', target: '', clicks: 2, visits: 1, visitors: 1 },
    {
      action: 'phone',
      page: 'home',
      area: 'footer',
      target: '',
      clicks: 1,
      visits: 1,
      visitors: 1,
    },
    {
      action: 'category',
      page: 'services',
      area: 'services',
      target: 'Маникюр',
      clicks: 1,
      visits: 1,
      visitors: 1,
    },
  ],
  sources: [{ ...current, label: 'Яндекс' }],
  devices: [],
  entries: [],
  activity: [{ weekday: 2, hour: 12, views: 5, visits: 2, clicks: 2, converted: 1 }],
};

it('uses salon dates, visit-based conversions and percentage-point differences', () => {
  expect(shiftDay('2024-03-01', -1)).toBe('2024-02-29');
  expect(localTime(report.generatedAt)).toBe('19:25');
  expect(metricText(current, 'conversion')).toBe('50%');
  expect(metricText({ ...current, visits: 0, converted: 0 }, 'conversion')).toBe('—');
  expect(changeText('conversion', report)).toBe('+25 п. п.');
  expect(changeText('visitors', report)).toBe('+50%');
  expect(changeText('visitors', { ...report, firstDay: '2026-11-10' })).toBe('');
});

it('exports a Russian CSV with consistent columns and protects spreadsheet users from formulas in titles', () => {
  const row = report.clicks[2]!;
  const csv = analyticsCsv({ ...report, clicks: [{ ...row, target: ' =SUM("1")' }] });
  expect(csv.startsWith('\uFEFF')).toBe(true);
  expect(csv).toContain('"Предыдущий период"');
  expect(csv).toContain('"Прайс";"\' =SUM(""1"")"');
  expect(csv).toContain('"Вт 12:00–13:00"');
  expect(csv.split('\r\n').every((line) => line.split(';').length === 15)).toBe(true);
  expect(analyticsCsv({ ...report, firstDay: null })).not.toContain('"Предыдущий период"');
});

it('distinguishes namesakes in clicks, search and CSV while keeping old rows readable', async () => {
  const row = report.clicks[2]!;
  const ids = ['34a6a388-204d-450c-a353-e4f54b5aeaf3', '72b03669-65a3-46d2-ad8b-ffd4ce5deea3'];
  const data = { ...report, clicks: [row, ...ids.map((targetId) => ({ ...row, targetId }))] };
  vi.mocked(api).mockResolvedValue(data);
  const page = mount(AnalyticsPage);
  await flushPromises();
  await page
    .findAll('.tabs button')
    .find((b) => b.text() === 'Клики')!
    .trigger('click');
  const labels = page.findAll('.clicks tbody th').map((el) => el.text());
  expect(new Set(labels).size).toBe(3);
  expect(labels[0]).toContain('без ID');
  const csv = analyticsCsv(data);
  for (const id of ids) {
    expect(csv).toContain('Маникюр · ' + id);
    await page.get('input[type="search"]').setValue(id);
    expect(page.findAll('.clicks tbody tr')).toHaveLength(1);
    expect(page.get('.clicks abbr').attributes('title')).toBe(id);
  }
});

it('switches metrics and drills into the clicks behind each goal or page', async () => {
  vi.mocked(api).mockResolvedValue(report);
  const page = mount(AnalyticsPage);
  await flushPromises();
  expect(api).toHaveBeenCalledWith(
    '/admin/analytics',
    expect.objectContaining({ query: { days: 7 } }),
  );
  await page.get('.summary button[aria-label="Конверсия"]').trigger('click');
  expect(page.get('.chart strong').text()).toContain('25%');
  await page.get('input[type="range"]').setValue('0');
  expect(page.get('.chart strong').text()).toContain('50%');
  await page.get('.breakdown tbody button').trigger('click');
  expect(page.findAll('.clicks tbody tr')).toHaveLength(2);
  await page.get('.goals button').trigger('click');
  expect(page.findAll('.clicks tbody tr')).toHaveLength(1);
  expect(page.get('.clicks tbody').text()).toContain('Шапка');
  await page.get('.filters button').trigger('click');
  await page.get('input[type="search"]').setValue('мани');
  expect(page.get('.clicks tbody').text()).toContain('Маникюр');
});

it('opens on the busiest hour and supports arrow navigation through empty hours', async () => {
  vi.mocked(api).mockResolvedValue(report);
  const page = mount(AnalyticsPage);
  await flushPromises();
  await page
    .findAll('.tabs button')
    .find((b) => b.text() === 'По времени')!
    .trigger('click');
  expect(page.findAll('.hours button')).toHaveLength(168);
  expect(page.get('.readout').text()).toContain('Конверсия 50%');
  await page.get('.hours button[aria-pressed="true"]').trigger('keydown', { key: 'ArrowRight' });
  expect(page.get('.readout').text()).toContain('Вт 13:00–14:00');
  expect(page.get('.readout').text()).toContain('Конверсия —');
});

it('ignores an older response when the salon changes periods while loading', async () => {
  let finish!: (response: AnalyticsReport) => void;
  const pending = new Promise<AnalyticsReport>((resolve) => {
    finish = resolve;
  });
  vi.mocked(api)
    .mockReturnValueOnce(pending)
    .mockResolvedValueOnce({
      ...report,
      trend: [{ ...current, label: '00:00' }],
    });
  const page = mount(AnalyticsPage);
  await page
    .findAll('.presets button')
    .find((b) => b.text() === 'Сегодня')!
    .trigger('click');
  await flushPromises();
  expect(api).toHaveBeenLastCalledWith(
    '/admin/analytics',
    expect.objectContaining({ query: { days: 1 } }),
  );
  expect(page.get('.chart h2').text()).toContain('по часам');
  finish(report);
  await flushPromises();
  expect(page.get('.chart h2').text()).toContain('по часам');
});

it('retries failed requests and distinguishes a real empty result from an error', async () => {
  vi.mocked(api)
    .mockRejectedValueOnce(new Error())
    .mockResolvedValueOnce({
      ...report,
      current: { ...current, visits: 0 },
      firstDay: null,
    });
  const page = mount(AnalyticsPage);
  await flushPromises();
  expect(page.find('.empty').exists()).toBe(false);
  await page.get('[role="alert"] button').trigger('click');
  await flushPromises();
  expect(page.find('[role="alert"]').exists()).toBe(false);
  expect(page.get('.empty').text()).toContain('пока нет данных');
  expect(page.find('.chart').exists()).toBe(false);
  await page.get('[aria-label="Выбрать даты"]').trigger('click');
  await page.get('[aria-label="С"]').setValue(analyticsToday());
  await page.get('[aria-label="По"]').setValue(shiftDay(analyticsToday(), -1));
  expect(page.get('button[type="submit"]').attributes('disabled')).toBeDefined();
});
