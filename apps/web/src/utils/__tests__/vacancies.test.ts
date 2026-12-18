import { it, expect } from 'vitest';
import { applicationLink, vacancyLines } from '../vacancies';

const contact = { email: 'salon@example.org', phones: ['8 (904) 555-12-34'] };
const title = 'Стилист & колорист';
const link = (applyTo: string) => applicationLink({ title, applyTo }, contact);

it('uses a dedicated destination before the salon contact and encodes the position', () => {
  const url = new URL(link('team@example.org')!.href);
  expect(url.protocol).toBe('mailto:');
  expect(url.pathname).toBe('team@example.org');
  expect(url.searchParams.get('subject')).toBe('Отклик на вакансию «Стилист & колорист»');
  expect(link('+7 (900) 123-45-67')?.href).toBe('tel:+79001234567');
  expect(link('https://t.me/example?text=@salon')?.type).toBe('web');
  expect(link('javascript:alert(1)')).toBeNull();
});

it('falls back to the current salon contacts and produces no empty actions', () => {
  const job = { title, applyTo: '' };
  expect(link('')?.label).toBe(contact.email);
  expect(applicationLink(job, { ...contact, email: '' })?.href).toBe('tel:+79045551234');
  expect(applicationLink(job, { email: '', phones: [] })).toBeNull();
});

it('keeps pasted lists readable without damaging ranges or schedules', () => {
  expect(vacancyLines(' • Практика\n1. Обучение\r\n \n– График 2/2\n3–5 лет')).toEqual([
    'Практика',
    'Обучение',
    'График 2/2',
    '3–5 лет',
  ]);
});
