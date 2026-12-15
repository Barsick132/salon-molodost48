import { describe, it, expect } from 'vitest';
import {
  WorkingHours,
  DaySchedule,
  TimeOfDay,
  formatWorkingHours,
  makeDefaultWeekly,
  DEFAULT_WORKING_HOURS,
  DAYS_OF_WEEK,
} from '../working-hours.js';

describe('TimeOfDay', () => {
  it('accepts valid HH:MM strings', () => {
    expect(TimeOfDay.parse('10:00')).toBe('10:00');
    expect(TimeOfDay.parse('23:59')).toBe('23:59');
    expect(TimeOfDay.parse('00:00')).toBe('00:00');
  });
  it('rejects malformed times', () => {
    expect(() => TimeOfDay.parse('24:00')).toThrow();
    expect(() => TimeOfDay.parse('9:00')).toThrow(); // single-digit hour
    expect(() => TimeOfDay.parse('10:60')).toThrow();
    expect(() => TimeOfDay.parse('10-00')).toThrow();
    expect(() => TimeOfDay.parse('')).toThrow();
  });
});

describe('DaySchedule', () => {
  it('accepts an open day with start/end', () => {
    expect(DaySchedule.parse({ day: 0, isClosed: false, start: '10:00', end: '20:00' })).toEqual({
      day: 0,
      isClosed: false,
      start: '10:00',
      end: '20:00',
    });
  });
  it('accepts a closed day without times', () => {
    expect(DaySchedule.parse({ day: 6, isClosed: true })).toEqual({
      day: 6,
      isClosed: true,
    });
  });
  it('rejects an open day missing start/end', () => {
    expect(() => DaySchedule.parse({ day: 0, isClosed: false })).toThrow();
    expect(() => DaySchedule.parse({ day: 0, isClosed: false, start: '10:00' })).toThrow();
  });
  it('rejects days outside 0..6', () => {
    expect(() => DaySchedule.parse({ day: 7, isClosed: true })).toThrow();
    expect(() => DaySchedule.parse({ day: -1, isClosed: true })).toThrow();
  });
});

describe('WorkingHours — daily mode', () => {
  it('accepts {mode: "daily", daily: {start, end}}', () => {
    expect(WorkingHours.parse({ mode: 'daily', daily: { start: '10:00', end: '20:00' } })).toEqual({
      mode: 'daily',
      daily: { start: '10:00', end: '20:00' },
    });
  });
  it('requires the opening time to precede closing on every open day', () => {
    expect(() =>
      WorkingHours.parse({ mode: 'daily', daily: { start: '20:00', end: '10:00' } }),
    ).toThrow();
    expect(() => WorkingHours.parse(makeDefaultWeekly('10:00', '10:00'))).toThrow();
  });
  it('rejects weekly payload under daily mode', () => {
    expect(() => WorkingHours.parse({ mode: 'daily', weekly: [] })).toThrow();
  });
  it('DEFAULT_WORKING_HOURS is daily 10:00-20:00', () => {
    expect(DEFAULT_WORKING_HOURS).toEqual({
      mode: 'daily',
      daily: { start: '10:00', end: '20:00' },
    });
  });
});

describe('WorkingHours — weekly mode', () => {
  it('requires exactly 7 entries', () => {
    const ok = Array.from({ length: 7 }, (_, d) => ({
      day: d,
      isClosed: false,
      start: '10:00',
      end: '20:00',
    }));
    expect(() => WorkingHours.parse({ mode: 'weekly', weekly: ok })).not.toThrow();
    const tooShort = ok.slice(0, 6);
    expect(() => WorkingHours.parse({ mode: 'weekly', weekly: tooShort })).toThrow();
  });
  it('accepts a mix of open + closed days', () => {
    const weekly = [
      { day: 0, isClosed: false, start: '10:00', end: '20:00' },
      { day: 1, isClosed: false, start: '10:00', end: '20:00' },
      { day: 2, isClosed: false, start: '10:00', end: '20:00' },
      { day: 3, isClosed: false, start: '10:00', end: '20:00' },
      { day: 4, isClosed: false, start: '10:00', end: '20:00' },
      { day: 5, isClosed: true },
      { day: 6, isClosed: true },
    ];
    expect(() => WorkingHours.parse({ mode: 'weekly', weekly })).not.toThrow();
  });
});

describe('makeDefaultWeekly', () => {
  it('creates 7 open days with the same time pair', () => {
    const w = makeDefaultWeekly('09:00', '21:00');
    expect(w.mode).toBe('weekly');
    expect(w.weekly).toHaveLength(7);
    for (let d = 0; d < 7; d++) {
      expect(w.weekly[d]).toEqual({ day: d, isClosed: false, start: '09:00', end: '21:00' });
    }
  });
  it('defaults to 10:00-20:00 when called without args', () => {
    const w = makeDefaultWeekly();
    expect(w.weekly[0]?.start).toBe('10:00');
    expect(w.weekly[0]?.end).toBe('20:00');
  });
});

describe('formatWorkingHours — daily', () => {
  it('renders daily mode as "Ежедневно HH:MM–HH:MM"', () => {
    expect(formatWorkingHours({ mode: 'daily', daily: { start: '10:00', end: '20:00' } })).toBe(
      'Ежедневно 10:00–20:00',
    );
  });
  it('uses en-dash between start and end', () => {
    const out = formatWorkingHours({ mode: 'daily', daily: { start: '09:30', end: '21:00' } });
    expect(out).toContain('–');
    expect(out).not.toContain('--');
  });
});

describe('formatWorkingHours — weekly grouping', () => {
  it('groups consecutive same-schedule days with a dash', () => {
    const w = [
      { day: 0, isClosed: false, start: '10:00', end: '20:00' }, // Mon
      { day: 1, isClosed: false, start: '10:00', end: '20:00' },
      { day: 2, isClosed: false, start: '10:00', end: '20:00' },
      { day: 3, isClosed: false, start: '10:00', end: '20:00' },
      { day: 4, isClosed: false, start: '10:00', end: '20:00' }, // Fri
      { day: 5, isClosed: true }, // Sat
      { day: 6, isClosed: true }, // Sun
    ];
    expect(formatWorkingHours({ mode: 'weekly', weekly: w })).toBe(
      'пн–пт 10:00–20:00, сб–вс выходной',
    );
  });

  it('groups split weekdays with one closed day in the middle', () => {
    const w = [
      { day: 0, isClosed: false, start: '10:00', end: '20:00' }, // Mon
      { day: 1, isClosed: false, start: '10:00', end: '20:00' }, // Tue
      { day: 2, isClosed: true }, // Wed
      { day: 3, isClosed: true }, // Thu
      { day: 4, isClosed: false, start: '10:00', end: '20:00' }, // Fri
      { day: 5, isClosed: false, start: '10:00', end: '20:00' }, // Sat
      { day: 6, isClosed: true }, // Sun
    ];
    expect(formatWorkingHours({ mode: 'weekly', weekly: w })).toBe(
      'пн–вт 10:00–20:00, ср–чт выходной, пт–сб 10:00–20:00, вс выходной',
    );
  });

  it('renders single-day groups without a dash (just "пн 10:00–20:00")', () => {
    const w = [
      { day: 0, isClosed: false, start: '09:00', end: '18:00' },
      { day: 1, isClosed: true },
      { day: 2, isClosed: true },
      { day: 3, isClosed: true },
      { day: 4, isClosed: true },
      { day: 5, isClosed: true },
      { day: 6, isClosed: true },
    ];
    expect(formatWorkingHours({ mode: 'weekly', weekly: w })).toBe(
      'пн 09:00–18:00, вт–вс выходной',
    );
  });

  it('uses different times for groups that differ', () => {
    const w = [
      { day: 0, isClosed: false, start: '10:00', end: '20:00' },
      { day: 1, isClosed: false, start: '10:00', end: '20:00' },
      { day: 2, isClosed: false, start: '10:00', end: '20:00' },
      { day: 3, isClosed: false, start: '10:00', end: '20:00' },
      { day: 4, isClosed: false, start: '10:00', end: '20:00' },
      { day: 5, isClosed: false, start: '11:00', end: '18:00' },
      { day: 6, isClosed: true },
    ];
    expect(formatWorkingHours({ mode: 'weekly', weekly: w })).toBe(
      'пн–пт 10:00–20:00, сб 11:00–18:00, вс выходной',
    );
  });

  it('handles all-closed week', () => {
    const w = DAYS_OF_WEEK.map((_, day) => ({ day, isClosed: true }));
    expect(formatWorkingHours({ mode: 'weekly', weekly: w })).toBe('пн–вс выходной');
  });

  it('handles all-open same-hours week (matches daily format intent)', () => {
    const w = DAYS_OF_WEEK.map((_, day) => ({
      day,
      isClosed: false,
      start: '10:00',
      end: '20:00',
    }));
    expect(formatWorkingHours({ mode: 'weekly', weekly: w })).toBe('пн–вс 10:00–20:00');
  });
});
