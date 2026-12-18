import {
  actionLabels,
  areaLabels,
  pageLabels,
  type AnalyticsReport,
  type MetricTotals,
  type MetricHour,
} from '@/types/analytics';

const locale = 'ru-RU';
const integers = new Intl.NumberFormat(locale);
const decimal = new Intl.NumberFormat(locale, { maximumFractionDigits: 1 });
const date = new Intl.DateTimeFormat(locale, {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  timeZone: 'UTC',
});
const clock = new Intl.DateTimeFormat(locale, {
  hour: '2-digit',
  minute: '2-digit',
  timeZone: 'Europe/Moscow',
});

export const count = (value: number) => integers.format(value);
export const localTime = (iso: string) => clock.format(new Date(iso));
export function dateRange(from: string, to = from) {
  return date.formatRange(new Date(from), new Date(to)).replace(/\s+г\.$/u, '');
}
export function shiftDay(iso: string, days: number) {
  return new Date(Date.parse(iso) + days * 86400000).toISOString().slice(0, 10);
}

export const weekdays = ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс'];
export function hourName(slot: MetricHour) {
  const time = (h: number) => String(h).padStart(2, '0') + ':00';
  return weekdays[slot.weekday - 1] + ' ' + time(slot.hour) + '–' + time(slot.hour + 1);
}

export const metricNames = {
  visitors: 'Посетители',
  visits: 'Визиты',
  views: 'Просмотры',
  clicks: 'Клики',
  bookings: 'К записи',
  conversion: 'Конверсия',
};
export type Metric = keyof typeof metricNames;
export const metrics = Object.keys(metricNames) as Metric[];

export function percent(n: number, total: number) {
  return total > 0 ? (100 * n) / total : null;
}
export function formatRate(n: number | null) {
  if (n === null) return '—';
  if (n > 0 && n < 0.1) return '<0,1%';
  return decimal.format(n) + '%';
}
export function valueFor(totals: MetricTotals, key: Metric) {
  return key === 'conversion' ? percent(totals.converted, totals.visits) : totals[key];
}
export function metricText(totals: MetricTotals, key: Metric) {
  return key === 'conversion' ? formatRate(valueFor(totals, key)) : count(totals[key]);
}

// Percentage changes and percentage-point differences have different denominators.
export function changeText(key: Metric, report: AnalyticsReport) {
  if (!report.firstDay || report.firstDay > report.previousFrom || !report.previous.visits)
    return '';
  const now = valueFor(report.current, key);
  const before = valueFor(report.previous, key);
  if (now === null || before === null) return '';
  if (!before && key !== 'conversion') return 'Было 0';
  const delta = now - before;
  const amount = key === 'conversion' ? delta : (100 * delta) / before;
  const sign = amount < 0 ? '−' : amount > 0 ? '+' : '';
  const magnitude = Math.abs(amount);
  const difference = magnitude > 0 && magnitude < 0.1 ? '<0,1' : decimal.format(magnitude);
  return sign + difference + (key === 'conversion' ? ' п. п.' : '%');
}

function csvCell(value: string | number) {
  if (typeof value === 'number') return String(value);
  // User-supplied titles can look like formulas even after ordinary CSV quoting.
  const safe = /^[\s\uFEFF]*[=+@-]/u.test(value) ? "'" + value : value;
  return '"' + safe.replaceAll('"', '""') + '"';
}

export function analyticsCsv(data: AnalyticsReport) {
  const rows: (string | number)[][] = [
    [
      'Период с',
      'Период по',
      'Раздел',
      'Показатель',
      'Страница',
      'Место',
      'Объект',
      'Посетители',
      'Визиты',
      'Просмотры',
      'Клики',
      'Визиты с целью',
      'Посетители с целью',
      'Визиты с переходом к записи',
      'Конверсия, %',
    ],
  ];
  function totals(group: string, label: string, row: MetricTotals, previous = false) {
    const rate = percent(row.converted, row.visits);
    rows.push([
      previous ? data.previousFrom : data.from,
      previous ? data.previousTo : data.to,
      group,
      label,
      '',
      '',
      '',
      row.visitors,
      row.visits,
      row.views,
      row.clicks,
      row.converted,
      row.convertedVisitors,
      row.bookings,
      rate == null ? '' : rate.toFixed(2).replace('.', ','),
    ]);
  }

  totals('Итого', 'Выбранный период', data.current);
  if (data.firstDay && data.firstDay <= data.previousFrom)
    totals('Итого', 'Предыдущий период', data.previous, true);
  for (const row of data.trend) totals('Динамика', row.label, row);
  for (const row of data.pages) totals('Страницы', pageLabels[row.page], row);
  for (const row of data.sources) totals('Источники', row.label, row);
  for (const row of data.entries) totals('Страницы входа', row.label, row);
  for (const row of data.devices) totals('Устройства', row.label, row);
  for (const row of data.activity) {
    const rate = percent(row.converted, row.visits);
    rows.push([
      data.from,
      data.to,
      'По времени',
      hourName(row),
      '',
      '',
      '',
      '',
      row.visits,
      row.views,
      row.clicks,
      row.converted,
      '',
      '',
      rate == null ? '' : rate.toFixed(2).replace('.', ','),
    ]);
  }
  for (const row of data.goals) {
    const rate = percent(row.visits, data.current.visits);
    rows.push([
      data.from,
      data.to,
      'Цели',
      actionLabels[row.action],
      '',
      '',
      '',
      row.visitors,
      row.visits,
      '',
      row.clicks,
      row.visits,
      row.visitors,
      row.action === 'book' ? row.visits : '',
      rate == null ? '' : rate.toFixed(2).replace('.', ','),
    ]);
  }
  for (const row of data.clicks) {
    rows.push([
      data.from,
      data.to,
      'Клики',
      actionLabels[row.action],
      pageLabels[row.page],
      areaLabels[row.area],
      row.targetId ? row.target + ' · ' + row.targetId : row.target,
      row.visitors,
      row.visits,
      '',
      row.clicks,
      '',
      '',
      '',
      '',
    ]);
  }
  return '\uFEFF' + rows.map((row) => row.map(csvCell).join(';')).join('\r\n');
}

export function downloadReport(report: AnalyticsReport) {
  const url = URL.createObjectURL(
    new Blob([analyticsCsv(report)], { type: 'text/csv;charset=utf-8' }),
  );
  const link = document.createElement('a');
  link.href = url;
  link.download = 'molodost-' + report.from + '_' + report.to + '.csv';
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
