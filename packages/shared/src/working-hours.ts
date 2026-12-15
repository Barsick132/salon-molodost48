/**
 * Working hours — structured schedule for the public contacts page and
 * the admin "Контакты" form.
 *
 * Two modes:
 *  - `daily`   — one pair of times that applies to every day of the
 *    week ("Ежедневно 10:00–20:00"). The per-day form is hidden.
 *  - `weekly`  — explicit per-day hours, with `isClosed: true` for
 *    days off. Used for saloons that work different hours on weekdays
 *    vs weekends, or close on Mondays, etc. The "Ежедневно" mass-edit
 *    block is hidden in this mode.
 *
 * Times are stored as "HH:MM" 24h strings (no timezone, no seconds).
 * The renderer on the public site (and the admin preview line) groups
 * consecutive same-schedule days so the output reads naturally:
 *   "пн-пт 10:00–20:00, сб-вс выходной"
 * rather than enumerating all 7 entries.
 */
import { z } from 'zod';

/** "HH:MM" 24h clock. Looser than ISO 8601 (no seconds). */
export const TimeOfDay = z
  .string()
  .regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Часы работы должны быть в формате HH:MM');
export type TimeOfDay = z.infer<typeof TimeOfDay>;

/** One day's schedule. start/end are required when not closed. */
export const DaySchedule = z
  .object({
    /** 0 = Monday, 6 = Sunday (ISO weekday order). */
    day: z.number().int().min(0).max(6),
    /** Closed / day off — disables the time fields. */
    isClosed: z.boolean(),
    /** Required when isClosed === false. */
    start: TimeOfDay.optional(),
    end: TimeOfDay.optional(),
  })
  .refine((d) => d.isClosed || (d.start && d.end), {
    message: 'Нужно указать время начала и окончания для рабочего дня',
  })
  .refine((d) => d.isClosed || (d.start && d.end && d.start < d.end), {
    message: 'Закрытие должно быть позже открытия',
  });
export type DaySchedule = z.infer<typeof DaySchedule>;

/** Mon..Sun, the only 7 days the schedule can have. */
export const DAYS_OF_WEEK = ['пн', 'вт', 'ср', 'чт', 'пт', 'сб', 'вс'] as const;
export type DayKey = (typeof DAYS_OF_WEEK)[number];

/** Either one global pair, or 7 explicit days. */
export const WorkingHours = z.discriminatedUnion('mode', [
  z.object({
    mode: z.literal('daily'),
    daily: z
      .object({ start: TimeOfDay, end: TimeOfDay })
      .refine((pair) => pair.start < pair.end, 'Закрытие должно быть позже открытия'),
  }),
  z.object({
    mode: z.literal('weekly'),
    /** Always 7 entries, sorted by day (Mon..Sun). */
    weekly: z.array(DaySchedule).length(7),
  }),
]);
export type WorkingHours = z.infer<typeof WorkingHours>;

/** A safe default that the admin form can pre-fill. */
export const DEFAULT_WORKING_HOURS: WorkingHours = {
  mode: 'daily',
  daily: { start: '10:00', end: '20:00' },
};

/** Build a 7-day weekly default with the same open hours every day. */
export function makeDefaultWeekly(
  start = '10:00',
  end = '20:00',
): {
  mode: 'weekly';
  weekly: { day: number; isClosed: boolean; start?: string; end?: string }[];
} {
  return {
    mode: 'weekly',
    weekly: Array.from({ length: 7 }, (_, day) => ({
      day,
      isClosed: false,
      start,
      end,
    })),
  };
}

/**
 * Render the schedule as a short Russian string for the public site
 * (and the admin preview). Consecutive same-schedule days are grouped:
 *   weekly [пн..пт 10:00-20:00, сб-вс 10:00-18:00] -> "пн-пт 10:00–20:00, сб-вс 10:00–18:00"
 *   weekly [Mon..Fri open, Sat..Sun closed]        -> "пн-пт 10:00–20:00, сб-вс выходной"
 *   daily 10:00-20:00                              -> "Ежедневно 10:00–20:00"
 *
 * Single-day groups fall back to the short form ("пн 10:00–20:00").
 */
export function formatWorkingHours(wh: WorkingHours): string {
  if (wh.mode === 'daily') {
    return `Ежедневно ${wh.daily.start}–${wh.daily.end}`;
  }
  // weekly
  const parts: string[] = [];
  let runStart = 0;
  let runSig: string | null = null;
  for (let i = 0; i <= 7; i++) {
    const cur: DaySchedule | undefined = i < 7 ? wh.weekly[i] : undefined;
    const sig: string | null = !cur ? null : cur.isClosed ? 'closed' : `${cur.start}–${cur.end}`;
    if (sig !== runSig) {
      if (runSig !== null && runStart < i - 1) {
        parts.push(`${DAYS_OF_WEEK[runStart]}–${DAYS_OF_WEEK[i - 1]} ${describeSig(runSig!)}`);
      } else if (runSig !== null && runStart === i - 1) {
        parts.push(`${DAYS_OF_WEEK[runStart]} ${describeSig(runSig!)}`);
      }
      runStart = i;
      runSig = sig;
    }
  }
  return parts.join(', ');
}

function describeSig(sig: string): string {
  return sig === 'closed' ? 'выходной' : sig;
}
