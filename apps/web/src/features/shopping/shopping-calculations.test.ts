import { describe, expect, it } from 'vitest';
import {
  matchesShoppingSearch,
  plannedTotalAfterSave,
  summarizeShopping,
} from './shopping-calculations';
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

describe('plannedTotalAfterSave', () => {
  const OTHER: ShoppingItem = { ...ITEM, id: 'shop-other', estimatedPrice: 3_000_000 };

  it('adds a new planned item and ignores a new cancelled one', () => {
    expect(plannedTotalAfterSave(3_000_000, null, 'PLANNED', 500_000)).toBe(3_500_000);
    expect(plannedTotalAfterSave(3_000_000, null, 'CANCELLED', 500_000)).toBe(3_000_000);
  });

  it('swaps the old estimate of a planned item for the new one', () => {
    expect(plannedTotalAfterSave(4_200_000, ITEM, 'PLANNED', 1_500_000)).toBe(4_500_000);
    expect(plannedTotalAfterSave(4_200_000, ITEM, 'CANCELLED', 1_500_000)).toBe(3_000_000);
  });

  it('counts a cancelled item again only when it is reopened', () => {
    const cancelled: ShoppingItem = { ...ITEM, status: 'CANCELLED' };
    expect(plannedTotalAfterSave(3_000_000, cancelled, 'PLANNED', 1_200_000)).toBe(4_200_000);
    expect(plannedTotalAfterSave(3_000_000, cancelled, 'CANCELLED', 1_200_000)).toBe(3_000_000);
  });

  it('matches summarizeShopping after the save', () => {
    const today = '2027-02-01';
    const before = summarizeShopping([ITEM, OTHER], today).plannedTotal;
    const saved = { ...ITEM, estimatedPrice: 900_000 };
    expect(plannedTotalAfterSave(before, ITEM, 'PLANNED', 900_000)).toBe(
      summarizeShopping([saved, OTHER], today).plannedTotal,
    );
  });
});
