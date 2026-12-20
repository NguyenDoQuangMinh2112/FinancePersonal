import { describe, expect, it } from 'vitest';
import { matchesShoppingSearch } from './shopping-calculations';
import type { ShoppingItem } from './types';

const ITEM: ShoppingItem = {
  id: 'shop-test',
  name: 'Vé máy bay Đà Lạt',
  url: 'https://www.google.com/travel/flights',
  estimatedPrice: 1_200_000,
  actualPrice: null,
  plannedDate: '2027-02-15',
  priority: 'HIGH',
  eventId: 'ev-dalat-2027',
  savingsGoalId: null,
  notes: 'Canh vé sáng sớm để có giá tốt.',
  status: 'PLANNED',
  purchasedAt: null,
  createdAt: '2027-01-20T09:00:00.000Z',
};

describe('matchesShoppingSearch', () => {
  it('accepts an empty or whitespace-only query', () => {
    expect(matchesShoppingSearch(ITEM, '')).toBe(true);
    expect(matchesShoppingSearch(ITEM, '   ')).toBe(true);
  });

  it('matches case- and diacritic-insensitively across name, notes and URL', () => {
    expect(matchesShoppingSearch(ITEM, 'may bay da lat')).toBe(true);
    expect(matchesShoppingSearch(ITEM, '  ĐÀ LẠT  ')).toBe(true);
    expect(matchesShoppingSearch(ITEM, 'sang som')).toBe(true);
    expect(matchesShoppingSearch(ITEM, 'GOOGLE.COM/TRAVEL')).toBe(true);
    expect(matchesShoppingSearch(ITEM, 'apple')).toBe(false);
  });
});
