import {
  analyticsToday,
  deviceLabels,
  goalActions,
  pageLabels,
  sourceLabels,
  type AnalyticsReport,
  type MetricClick,
  type MetricGoal,
  type MetricHour,
  type MetricPageRow,
  type MetricPoint,
  type MetricSegment,
  type MetricTotals,
} from '../src/types/analytics';
import { HttpError } from './http';
import type { Database } from './storage';

// Day keys are already local to the salon. Use UTC only to count calendar days.
const dayMs = 86_400_000;
const shift = (day: string, days: number) =>
  new Date(Date.parse(day) + days * dayMs).toISOString().slice(0, 10);

function dayKey(value: string | null): value is string {
  return (
    !!value &&
    /^\d{4}-\d{2}-\d{2}$/.test(value) &&
    Number.isFinite(Date.parse(value)) &&
    shift(value, 0) === value
  );
}

function range(params: URLSearchParams, today: string) {
  let from = params.get('from');
  let to = params.get('to');
  const count = [...params].length;
  if (!count || (count === 1 && params.has('days'))) {
    const days = params.get('days') ?? '7';
    if (!['1', '7', '30', '90'].includes(days))
      throw new HttpError(400, 'invalid_period', 'Выберите 1, 7, 30 или 90 дней.');
    from = shift(today, 1 - Number(days));
    to = today;
  } else if (
    count !== 2 ||
    !dayKey(from) ||
    !dayKey(to) ||
    from > to ||
    from < shift(today, -89) ||
    to > today
  ) {
    throw new HttpError(400, 'invalid_period', 'Укажите даты в пределах последних 90 дней.');
  }
  const days = 1 + (Date.parse(to) - Date.parse(from)) / dayMs;
  return { from, to, days, previousFrom: shift(from, -days), previousTo: shift(from, -1) };
}

const empty: MetricTotals = {
  visitors: 0,
  visits: 0,
  views: 0,
  clicks: 0,
  converted: 0,
  convertedVisitors: 0,
  bookings: 0,
};
const counts = `COUNT(DISTINCT visitor) AS visitors, COUNT(DISTINCT session) AS visits`;
const activity = `
  COUNT(*) FILTER (WHERE action = 'view') AS views,
  COUNT(*) FILTER (WHERE action <> 'view') AS clicks,
  COUNT(DISTINCT session) FILTER (WHERE goal) AS converted`;
const totals = `${counts}, ${activity},
  COUNT(DISTINCT visitor) FILTER (WHERE goal) AS convertedVisitors,
  COUNT(DISTINCT session) FILTER (WHERE action = 'book') AS bookings`;

const hour = new Intl.DateTimeFormat('en', {
  timeZone: 'Europe/Moscow',
  hour: 'numeric',
  hourCycle: 'h23',
});

function trendPoints(rows: MetricPoint[], from: string, days: number, today: string, now: Date) {
  const lookup = new Map(rows.map((row) => [row.label, row]));
  const hourly = days === 1;
  const length = !hourly ? days : from === today ? Number(hour.format(now)) + 1 : 24;
  return Array.from({ length }, (_, i) => {
    const label = hourly ? String(i).padStart(2, '0') + ':00' : shift(from, i);
    return lookup.get(label) ?? { ...empty, label };
  });
}

export async function analyticsReport(
  db: Database,
  url: URL,
  now = new Date(),
): Promise<AnalyticsReport> {
  const today = analyticsToday(now);
  const { from, to, previousFrom, previousTo, days } = range(url.searchParams, today);
  const cutoff = now.getTime();
  // Only fixed SQL fragments are composed here. Aggregate in D1 so browser and
  // visit identifiers never reach the response, even for the longest period.
  const query = async <T>(sql: string, start = from, end = to) => {
    const { results } = await db
      .prepare(
        `
      WITH events AS (
        SELECT rowid AS seq, *, action IN (${goalActions.map(() => '?').join(',')}) AS goal
        FROM analytics_events WHERE day BETWEEN ? AND ? AND recorded_at <= ?
      )
      ${sql}
    `,
      )
      .bind(...goalActions, start, end, cutoff)
      .all<T>();
    return results;
  };
  const summary = async (start: string, end: string) =>
    (await query<MetricTotals>(`SELECT ${totals} FROM events`, start, end))[0]!;
  const segments = async (
    column: 'source' | 'device' | 'entry',
    labels: Record<string, string>,
  ): Promise<MetricSegment[]> => {
    // Attribute the whole visit's activity to its first viewed page in this
    // period. Break simultaneous view ties by insertion order.
    const table =
      column === 'entry'
        ? `(SELECT visitor, session, action, goal, FIRST_VALUE(CASE WHEN action = 'view' THEN page END) OVER (
           PARTITION BY session ORDER BY action <> 'view', recorded_at, seq
         ) AS entry FROM events) WHERE entry IS NOT NULL`
        : 'events';
    const rows = await query<MetricSegment>(`SELECT ${column} AS label, ${totals}
      FROM ${table} GROUP BY ${column} ORDER BY visits DESC, label`);
    return rows.map((row) => ({ ...row, label: labels[row.label] ?? 'Другое' }));
  };
  const [first, current, previous, points, hours, goals, pages, clicks, sources, devices, entries] =
    await Promise.all([
      db
        .prepare(
          'SELECT MIN(day) AS firstDay FROM analytics_events WHERE day BETWEEN ? AND ? AND recorded_at <= ?',
        )
        .bind(shift(today, -179), today, cutoff)
        .first<{ firstDay: string | null }>(),
      summary(from, to),
      summary(previousFrom, previousTo),
      query<MetricPoint>(`SELECT ${days === 1 ? "printf('%02d:00', hour)" : 'day'} AS label, ${totals}
        FROM events GROUP BY label`),
      query<MetricHour>(`SELECT (CAST(strftime('%w', day) AS INTEGER) + 6) % 7 + 1 AS weekday,
        hour, COUNT(DISTINCT session) AS visits, ${activity}
        FROM events GROUP BY weekday, hour ORDER BY weekday, hour`),
      query<MetricGoal>(
        `SELECT action, COUNT(*) AS clicks, ${counts} FROM events WHERE goal GROUP BY action`,
      ),
      query<MetricPageRow>(
        `SELECT page, ${totals} FROM events GROUP BY page ORDER BY views DESC, visits DESC, page`,
      ),
      // Take the most recently stored caption for each group. Legacy rows
      // and static actions have no catalogue ID and retain their label grouping.
      query<MetricClick>(`SELECT c.action, c.page, c.area, last.target, c.targetId,
          c.clicks, c.visitors, c.visits
        FROM (
          SELECT action, page, area, target_id AS targetId, MAX(seq) AS lastSeq,
            COUNT(*) AS clicks, ${counts}
          FROM events WHERE action <> 'view'
          GROUP BY action, page, area, target_id, CASE WHEN target_id = '' THEN target END
        ) c JOIN analytics_events last ON last.rowid = c.lastSeq
        ORDER BY c.clicks DESC, c.visits DESC, c.action, c.page, c.area, last.target, c.targetId`),
      segments('source', sourceLabels),
      segments('device', deviceLabels),
      segments('entry', pageLabels),
    ]);
  return {
    from,
    to,
    previousFrom,
    previousTo,
    generatedAt: now.toISOString(),
    firstDay: first?.firstDay ?? null,
    current,
    previous,
    trend: trendPoints(points, from, days, today, now),
    activity: hours,
    goals: goalActions.map(
      (action) =>
        goals.find((row) => row.action === action) ?? { action, clicks: 0, visits: 0, visitors: 0 },
    ),
    pages,
    clicks,
    sources,
    devices,
    entries,
  };
}
