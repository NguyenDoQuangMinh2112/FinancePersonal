import { describe, expect, it, vi } from 'vitest';
import type { ShoppingItemDto } from '@finmate/contracts';
import { createPlanningTools } from './planning-tools';
import type { ToolContext } from './types';

const CTX: ToolContext = {
  userId: 'user-1',
  timezone: 'Asia/Ho_Chi_Minh',
  todayLocal: '2026-12-23',
  now: new Date('2026-12-23T03:00:00.000Z'),
};

function item(overrides: Partial<ShoppingItemDto>): ShoppingItemDto {
  return {
    id: 'item-id',
    name: 'Nồi chiên',
    url: null,
    estimatedPrice: '1500000.00',
    actualPrice: null,
    plannedPurchaseDate: null,
    priority: 'MEDIUM',
    status: 'PLANNED',
    notes: null,
    event: null,
    savingsGoal: null,
    transactionId: null,
    purchasedAt: null,
    createdAt: '2026-12-01T00:00:00.000Z',
    updatedAt: '2026-12-01T00:00:00.000Z',
    ...overrides,
  };
}

const SUMMARY = {
  plannedEstimatedTotal: '4500000.00',
  overdueCount: 1,
  purchasedActualThisMonth: '800000.00',
};

function toolsWith(pages: ShoppingItemDto[][], total = pages.flat().length) {
  const list = vi.fn(async (_userId: string, query: { page: number }) => ({
    data: pages[query.page - 1] ?? [],
    meta: { page: query.page, pageSize: 50, total, totalPages: pages.length },
    summary: SUMMARY,
  }));
  const events = {
    list: vi.fn(async () => ({
      data: [
        {
          id: 'event-tet',
          title: 'Tết 2027',
          startAt: '2027-02-06T00:00:00.000Z',
          endAt: '2027-02-07T00:00:00.000Z',
        },
      ],
    })),
  };
  const tools = new Map(
    createPlanningTools({ shopping: { list }, events } as never).map((tool) => [tool.name, tool]),
  );
  const run = (name: string, args: Record<string, unknown> = {}) =>
    tools.get(name)!.execute(args, CTX);
  return { list, events, run };
}

describe('shopping tools (read-only, §4.3.8)', () => {
  it('get_shopping_list maps status, priority, overdue and due-soon filters to the service query', async () => {
    const { list, run } = toolsWith([[]]);
    const base = { status: 'PLANNED', sort: 'priority_desc', page: 1, pageSize: 50 };

    await run('get_shopping_list');
    expect(list).toHaveBeenLastCalledWith('user-1', base);

    await run('get_shopping_list', { priority: 'HIGH', overdue: true });
    expect(list).toHaveBeenLastCalledWith('user-1', {
      ...base,
      priority: 'HIGH',
      to: '2026-12-22',
    });

    await run('get_shopping_list', { dueWithinDays: 7 });
    expect(list).toHaveBeenLastCalledWith('user-1', {
      ...base,
      from: '2026-12-23',
      to: '2026-12-30',
    });

    await run('get_shopping_list', { overdue: true, dueWithinDays: 7 });
    expect(list).toHaveBeenLastCalledWith('user-1', { ...base, to: '2026-12-30' });

    // Overdue / due-soon only apply to items not bought yet.
    await run('get_shopping_list', { status: 'PURCHASED', overdue: true, dueWithinDays: 7 });
    expect(list).toHaveBeenLastCalledWith('user-1', {
      status: 'PURCHASED',
      sort: 'planned_asc',
      page: 1,
      pageSize: 50,
    });
  });

  it('get_shopping_list resolves an event by name server-side (ids stay hidden from the model)', async () => {
    const { list, events, run } = toolsWith([
      [item({ name: 'Bánh chưng', event: { id: 'event-tet', title: 'Tết 2027' } })],
    ]);
    const result = await run('get_shopping_list', { eventName: 'tết' });

    expect(events.list).toHaveBeenCalledWith('user-1', expect.any(Object));
    expect(list).toHaveBeenLastCalledWith(
      'user-1',
      expect.objectContaining({ eventId: 'event-tet' }),
    );
    expect(result.content).not.toContain('event-tet');
    expect(result.fallbackText).toContain('Danh sách mua sắm dự kiến (cho Tết 2027)');
    expect(result.fallbackText).toContain('/shopping');

    await expect(run('get_shopping_list', { eventName: 'Đà Lạt' })).rejects.toThrow(
      /Không tìm thấy sự kiện "Đà Lạt"/,
    );
  });

  it('get_shopping_list flags overdue items and shows actual prices for purchased ones', async () => {
    const planned = await toolsWith([
      [item({ name: 'Máy lọc nước', plannedPurchaseDate: '2026-12-20', priority: 'HIGH' })],
    ]).run('get_shopping_list', { overdue: true });
    expect(planned.fallbackText).toContain('Danh sách mua sắm dự kiến (đã quá ngày dự định)');
    expect(planned.fallbackText).toContain(
      '• Máy lọc nước — 1.500.000đ (ưu tiên cao, dự định 20/12/2026, quá hạn)',
    );
    expect(planned.fallbackText).not.toMatch(/đã đánh dấu|Milo đã mua/);

    const purchased = await toolsWith([
      [
        item({
          name: 'Tai nghe',
          status: 'PURCHASED',
          actualPrice: '800000.00',
          purchasedAt: '2026-12-10T05:00:00.000Z',
        }),
      ],
    ]).run('get_shopping_list', { status: 'PURCHASED' });
    expect(purchased.fallbackText).toContain('Các món đã mua — tháng này đã chi 800.000đ:');
    expect(purchased.fallbackText).toContain('• Tai nghe — 800.000đ (đã mua 10/12/2026)');
  });

  it('get_shopping_summary counts every page by status/priority and lists overdue and due-soon items', async () => {
    const { list, run } = toolsWith([
      [
        item({ name: 'Máy lọc nước', plannedPurchaseDate: '2026-12-20', priority: 'HIGH' }),
        item({ name: 'Bánh chưng', plannedPurchaseDate: '2026-12-26', priority: 'HIGH' }),
        item({ name: 'Nồi chiên', priority: 'LOW' }),
      ],
      [
        item({ name: 'Áo khoác', plannedPurchaseDate: '2027-01-20' }),
        item({ name: 'Tai nghe', status: 'PURCHASED', actualPrice: '800000.00' }),
        item({ name: 'Ghế', status: 'PURCHASED', actualPrice: '1200000.00' }),
        item({ name: 'Bàn', status: 'CANCELLED' }),
      ],
    ]);
    const result = await run('get_shopping_summary');

    expect(list).toHaveBeenCalledTimes(2);
    expect(list).toHaveBeenNthCalledWith(2, 'user-1', expect.objectContaining({ page: 2 }));
    const content = JSON.parse(result.content) as Record<string, unknown>;
    expect(content).toMatchObject({
      totalItems: 7,
      byStatus: { PLANNED: 4, PURCHASED: 2, CANCELLED: 1 },
      plannedByPriority: { HIGH: 2, MEDIUM: 1, LOW: 1 },
      plannedEstimatedTotal: '4500000.00',
      purchasedActualTotal: '2000000.00',
      purchasedActualThisMonth: '800000.00',
      dueSoonDays: 7,
      dueSoonCount: 1,
      unscheduledPlannedCount: 1,
    });
    expect((content.overdueItems as Array<{ name: string }>).map((entry) => entry.name)).toEqual([
      'Máy lọc nước',
    ]);
    expect((content.dueSoonItems as Array<{ name: string }>).map((entry) => entry.name)).toEqual([
      'Bánh chưng',
    ]);
    expect(result.fallbackText).toContain(
      'Tổng quan mua sắm: 4 món chưa mua (2 ưu tiên cao, 1 trung bình, 1 thấp), 2 món đã mua, 1 món đã hủy.',
    );
    expect(result.fallbackText).toContain(
      'Dự kiến còn cần 4.500.000đ (ước tính); đã mua thực tế 2.000.000đ, riêng tháng này 800.000đ.',
    );
    expect(result.fallbackText).toContain('Quá ngày dự định (1): Máy lọc nước (20/12/2026).');
    expect(result.fallbackText).toContain(
      'Sắp đến ngày mua trong 7 ngày (1): Bánh chưng (26/12/2026).',
    );
    expect(result.fallbackText).toContain(
      '1 món chưa có ngày dự định nên chưa được tính vào dự báo',
    );
    expect(result.fallbackText).toContain('/shopping');
  });

  it('get_shopping_summary reports an empty list without numbers', async () => {
    const result = await toolsWith([[]]).run('get_shopping_summary');
    expect(result.fallbackText).toContain('Danh sách mua sắm đang trống.');
  });
});
