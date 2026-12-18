import { describe, expect, it } from 'vitest';
import { orderedIdsAfterMove, serviceOrderAfterMove } from '../reorder';

describe('orderedIdsAfterMove', () => {
  const rows = ['a', 'b', 'c', 'd'].map((id) => ({ id }));

  it('swaps neighbours in either direction without dropping the prefix or mutating the list', () => {
    expect(orderedIdsAfterMove(rows, 'c', -1)).toEqual(['a', 'c', 'b', 'd']);
    expect(orderedIdsAfterMove(rows, 'b', 1)).toEqual(['a', 'c', 'b', 'd']);
    expect(rows.map((row) => row.id)).toEqual(['a', 'b', 'c', 'd']);
  });

  it('skips missing rows and moves past either end', () => {
    expect(orderedIdsAfterMove(rows, 'missing', 1)).toBeNull();
    expect(orderedIdsAfterMove(rows, 'a', -1)).toBeNull();
    expect(orderedIdsAfterMove(rows, 'd', 1)).toBeNull();
  });

  it('inserts at the target position in both drag directions', () => {
    expect(orderedIdsAfterMove(rows, 'b', 'd')).toEqual(['a', 'c', 'd', 'b']);
    expect(orderedIdsAfterMove(rows, 'd', 'b')).toEqual(['a', 'd', 'b', 'c']);
    expect(orderedIdsAfterMove(rows, 'a', 'a')).toBeNull();
    expect(orderedIdsAfterMove(rows, 'a', 'missing')).toBeNull();
    expect(rows.map((row) => row.id)).toEqual(['a', 'b', 'c', 'd']);
  });
});

describe('serviceOrderAfterMove', () => {
  const first = { id: 'a', categoryId: 'hair', isActive: true };
  const hidden = { ...first, id: 'b', isActive: false };
  const last = { ...first, id: 'c' };
  const other = { ...first, id: 'd', categoryId: 'nails' };
  const services = [first, hidden, last, other];

  it('preserves hidden slots and sends only the selected category', () => {
    expect(serviceOrderAfterMove(services, last, -1, false)).toEqual(['c', 'b', 'a']);
    expect(serviceOrderAfterMove(services, first, 1, false)).toEqual(['c', 'b', 'a']);
    expect(serviceOrderAfterMove(services, hidden, 1, false)).toBeNull();
    expect(serviceOrderAfterMove(services, hidden, 1, true)).toEqual(['a', 'c', 'b']);
  });

  it('does not cross a category boundary in the unfiltered table', () => {
    expect(serviceOrderAfterMove(services, last, 1, true)).toBeNull();
    expect(serviceOrderAfterMove(services, other, -1, false)).toBeNull();
    expect(serviceOrderAfterMove(services, first, other.id, true)).toBeNull();
  });

  it('drags between visible services, keeping hidden slots fixed until explicitly shown', () => {
    const rows = [...services, { ...first, id: 'e' }];
    expect(serviceOrderAfterMove(rows, first, 'e', false)).toEqual(['c', 'b', 'e', 'a']);
    expect(serviceOrderAfterMove(rows, first, 'e', true)).toEqual(['b', 'c', 'e', 'a']);
    expect(serviceOrderAfterMove(rows, first, hidden.id, false)).toBeNull();
    expect(serviceOrderAfterMove(rows, hidden, first.id, false)).toBeNull();
  });
});
