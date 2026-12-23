import { describe, expect, it, vi } from 'vitest';
import type { ActivityService } from '../../common/activity.service';
import type { PrismaService } from '../../infrastructure/prisma/prisma.service';
import { CategoriesService } from './categories.service';

type RefCounts = {
  transaction?: number;
  eventExpense?: number;
  budgetItem?: number;
  recurringTransaction?: number;
};

function createService(refs: RefCounts) {
  const count = (value = 0) => ({ count: vi.fn().mockResolvedValue(value) });
  const prisma = {
    category: {
      findFirst: vi.fn().mockResolvedValue({ id: 'cat-1', name: 'Pets', isSystem: false }),
      delete: vi.fn().mockResolvedValue({}),
    },
    transaction: count(refs.transaction),
    eventExpense: count(refs.eventExpense),
    budgetItem: count(refs.budgetItem),
    recurringTransaction: count(refs.recurringTransaction),
  };
  const activity = { logDirect: vi.fn().mockResolvedValue(undefined) };
  const service = new CategoriesService(
    prisma as unknown as PrismaService,
    activity as unknown as ActivityService,
  );
  return { service, prisma };
}

describe('CategoriesService.remove', () => {
  it.each<RefCounts>([{ budgetItem: 1 }, { recurringTransaction: 2 }, { transaction: 1 }])(
    'refuses to delete a category still referenced (%o)',
    async (refs) => {
      const { service, prisma } = createService(refs);

      await expect(service.remove('user-1', 'cat-1')).rejects.toMatchObject({
        status: 409,
        code: 'CATEGORY_IN_USE',
      });
      expect(prisma.category.delete).not.toHaveBeenCalled();
    },
  );

  it('deletes an unreferenced category', async () => {
    const { service, prisma } = createService({});

    await service.remove('user-1', 'cat-1');

    expect(prisma.category.delete).toHaveBeenCalledWith({
      where: { id: 'cat-1', userId: 'user-1' },
    });
  });
});
