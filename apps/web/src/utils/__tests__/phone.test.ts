import { describe, it, expect } from 'vitest';
import { phoneToTel, pickBookingPhone } from '../phone';

describe('phoneToTel', () => {
  it('converts "8 (474) 271-93-80" to tel:+74742719380', () => {
    expect(phoneToTel('8 (474) 271-93-80')).toBe('tel:+74742719380');
  });
  it('keeps an already-international number untouched', () => {
    expect(phoneToTel('+7 (474) 271-93-80')).toBe('tel:+74742719380');
  });
  it('strips spaces and dashes', () => {
    expect(phoneToTel('8 904 219-19-99')).toBe('tel:+79042191999');
  });
  it('returns empty string when no digits present', () => {
    expect(phoneToTel('no digits here')).toBe('');
    expect(phoneToTel('')).toBe('');
  });
  it('does not transform short numbers', () => {
    // 6 digits, no leading 8 -> keep as-is.
    expect(phoneToTel('123456')).toBe('tel:+123456');
  });
  it('does not replace the leading 8 when the number has 10 digits', () => {
    // Edge: a 10-digit string starting with 8 is too short to be a
    // Russian number, so we leave the 8 alone (no false positive).
    expect(phoneToTel('8 904 219')).toBe('tel:+8904219');
  });
});

describe('pickBookingPhone', () => {
  it('prefers an explicit servicesPhone when set', () => {
    expect(pickBookingPhone('8 (474) 271-93-80', ['8 (904) 219-19-99'])).toBe('8 (474) 271-93-80');
  });
  it('falls back to first non-empty phones entry when servicesPhone is empty', () => {
    expect(pickBookingPhone('', ['8 (904) 219-19-99', '8 (474) 271-93-80'])).toBe(
      '8 (904) 219-19-99',
    );
  });
  it('skips blank entries in phones when picking the fallback', () => {
    expect(pickBookingPhone('', ['', '   ', '8 (474) 271-93-80'])).toBe('8 (474) 271-93-80');
  });
  it('returns empty when both sources are empty', () => {
    expect(pickBookingPhone('', [])).toBe('');
    expect(pickBookingPhone(null, [])).toBe('');
    expect(pickBookingPhone(undefined, [])).toBe('');
  });
  it('treats whitespace-only servicesPhone as empty', () => {
    expect(pickBookingPhone('   ', ['8 (474) 271-93-80'])).toBe('8 (474) 271-93-80');
  });
  it('returns empty when servicesPhone is whitespace and phones are blank', () => {
    expect(pickBookingPhone('   ', ['', '   '])).toBe('');
  });
});
