import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ShoppingItemDto } from '@finmate/contracts';
import { setAccessToken } from '@/lib/api-client';
import { applyShoppingDiff, fetchShoppingData, mapShoppingItemToModel } from './shopping-api';
import type { ShoppingData, ShoppingItem } from './types';

const TZ = 'Asia/Ho_Chi_Minh';

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(body === undefined ? null : JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

function itemDto(overrides: Partial<ShoppingItemDto> = {}): ShoppingItemDto {
  return {
    id: '11111111-1111-4111-8111-111111111111',
    name: 'Vé máy bay Đà Lạt',
    url: 'https://example.com/ve',
    estimatedPrice: '2500000',
    actualPrice: null,
    plannedPurchaseDate: '2027-03-10',
    priority: 'HIGH',
    status: 'PLANNED',
    notes: 'Hạng phổ thông',
    event: { id: 'ev-dalat', title: 'Du lịch Đà Lạt' },
    savingsGoal: null,
    transactionId: null,
    purchasedAt: null,
    createdAt: '2027-01-01T00:00:00.000Z',
    updatedAt: '2027-01-01T00:00:00.000Z',
    ...overrides,
  };
}

function shoppingItem(overrides: Partial<ShoppingItem> = {}): ShoppingItem {
  return {
    id: 'srv-item',
    name: 'Sữa',
    estimatedPrice: 20000,
    actualPrice: null,
    plannedDate: '2027-03-20',
    priority: 'MEDIUM',
    eventId: null,
    savingsGoalId: null,
    status: 'PLANNED',
    purchasedAt: null,
    createdAt: '2027-01-01T00:00:00.000Z',
    ...overrides,
  };
}

const fetchMock = vi.fn<typeof fetch>();

beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal('fetch', fetchMock);
  setAccessToken('token-1');
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('shopping-api mapping', () => {
  it('maps a shopping DTO into the preview model', () => {
    const item = mapShoppingItemToModel(itemDto(), TZ);

    expect(item).toEqual({
      id: '11111111-1111-4111-8111-111111111111',
      name: 'Vé máy bay Đà Lạt',
      url: 'https://example.com/ve',
      estimatedPrice: 2500000,
      actualPrice: null,
      plannedDate: '2027-03-10',
      priority: 'HIGH',
      eventId: 'ev-dalat',
      savingsGoalId: null,
      notes: 'Hạng phổ thông',
      status: 'PLANNED',
      purchasedAt: null,
      createdAt: '2027-01-01T00:00:00.000Z',
    });
  });

  it('maps purchased items and timestamps in the user timezone', () => {
    const item = mapShoppingItemToModel(
      itemDto({
        status: 'PURCHASED',
        actualPrice: '2400000',
        // 18:30 UTC is already the next day in Ho Chi Minh City (UTC+7).
        purchasedAt: '2027-03-09T18:30:00.000Z',
        event: null,
        savingsGoal: { id: 'goal-1', name: 'Du lịch' },
      }),
      TZ,
    );

    expect(item.status).toBe('PURCHASED');
    expect(item.actualPrice).toBe(2400000);
    expect(item.purchasedAt).toBe('2027-03-10');
    expect(item.eventId).toBeNull();
    expect(item.savingsGoalId).toBe('goal-1');
  });

  it('loads every page of the paginated shopping list', async () => {
    fetchMock
      .mockResolvedValueOnce(
        jsonResponse({
          data: [itemDto({ id: 'item-1', name: 'Một' })],
          meta: { page: 1, pageSize: 100, total: 2, totalPages: 2 },
          summary: {
            plannedEstimatedTotal: '1000',
            overdueCount: 0,
            purchasedActualThisMonth: '0',
          },
        }),
      )
      .mockResolvedValueOnce(
        jsonResponse({
          data: [itemDto({ id: 'item-2', name: 'Hai' })],
          meta: { page: 2, pageSize: 100, total: 2, totalPages: 2 },
          summary: {
            plannedEstimatedTotal: '1000',
            overdueCount: 0,
            purchasedActualThisMonth: '0',
          },
        }),
      );

    const data = await fetchShoppingData(TZ);

    expect(data.items.map((item) => item.name)).toEqual(['Một', 'Hai']);
    const urls = fetchMock.mock.calls.map(([url]) => String(url));
    expect(urls).toEqual([
      '/api/v1/shopping-items?page=1&pageSize=100&sort=planned_asc',
      '/api/v1/shopping-items?page=2&pageSize=100&sort=planned_asc',
    ]);
  });
});

describe('applyShoppingDiff', () => {
  interface RecordedCall {
    method: string;
    url: string;
    body?: unknown;
  }

  it('deletes, patches and creates items through the shopping endpoints', async () => {
    const calls: RecordedCall[] = [];
    fetchMock.mockImplementation(async (input, init) => {
      const url = String(input);
      const method = init?.method ?? 'GET';
      const rawBody = init?.body;
      calls.push({
        method,
        url,
        ...(rawBody ? { body: JSON.parse(String(rawBody)) } : {}),
      });
      if (method === 'DELETE') return new Response(null, { status: 204 });
      if (method === 'POST' && url === '/api/v1/shopping-items') {
        return jsonResponse({ id: 'srv-new' }, 201);
      }
      return jsonResponse({});
    });

    const base: ShoppingData = {
      items: [
        shoppingItem({ id: 'srv-del', name: 'Đồ cũ' }),
        shoppingItem({
          id: 'srv-p',
          name: 'Sữa',
          estimatedPrice: 20000,
          priority: 'MEDIUM',
        }),
        shoppingItem({
          id: 'srv-u',
          name: 'Tai nghe',
          estimatedPrice: 100000,
          actualPrice: 100000,
          status: 'PURCHASED',
          purchasedAt: '2027-03-01',
        }),
      ],
    };

    const next: ShoppingData = {
      items: [
        shoppingItem({
          id: 'srv-p',
          name: 'Sữa hạt',
          estimatedPrice: 25000,
          priority: 'HIGH',
        }),
        shoppingItem({
          id: 'srv-u',
          name: 'Tai nghe',
          estimatedPrice: 100000,
          actualPrice: 120000,
          status: 'PURCHASED',
          purchasedAt: '2027-03-01',
        }),
        shoppingItem({
          id: 'local-item',
          name: 'Túi mới',
          estimatedPrice: 500000,
          plannedDate: '2027-04-01',
          priority: 'LOW',
          eventId: 'ev-1',
          savingsGoalId: 'preview-goal-id',
          status: 'CANCELLED',
        }),
      ],
    };

    const idMap = new Map<string, string>();
    await applyShoppingDiff(base, next, TZ, idMap);

    expect(calls.map((call) => `${call.method} ${call.url}`)).toEqual([
      'DELETE /api/v1/shopping-items/srv-del',
      'PATCH /api/v1/shopping-items/srv-p',
      'PATCH /api/v1/shopping-items/srv-u',
      'POST /api/v1/shopping-items',
      'PATCH /api/v1/shopping-items/srv-new',
    ]);
    expect(calls[1]?.body).toEqual({
      name: 'Sữa hạt',
      estimatedPrice: '25000',
      priority: 'HIGH',
    });
    expect(calls[2]?.body).toEqual({ actualPrice: '120000' });
    expect(calls[3]?.body).toEqual({
      name: 'Túi mới',
      url: null,
      estimatedPrice: '500000',
      plannedPurchaseDate: '2027-04-01',
      priority: 'LOW',
      eventId: 'ev-1',
      // Preview savings-goal ids are not real API goals yet.
      savingsGoalId: null,
      notes: null,
    });
    expect(calls[4]?.body).toEqual({ status: 'CANCELLED' });
    expect(idMap.get('local-item')).toBe('srv-new');
  });
});
