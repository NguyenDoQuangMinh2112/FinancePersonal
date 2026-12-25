import { describe, expect, it, vi } from 'vitest';
import { MemoryService } from './memory.service';

const USER_ID = 'user-1';

const saved = {
  id: 'memory-1',
  userId: USER_ID,
  key: 'Ví ăn uống',
  value: 'MoMo',
  category: 'RULE',
  source: 'ASSISTANT_CONFIRMED',
  consentAt: new Date('2026-12-25T00:00:00.000Z'),
  createdAt: new Date('2026-12-25T00:00:00.000Z'),
  updatedAt: new Date('2026-12-25T00:00:00.000Z'),
};

function makeHarness() {
  const tx = {
    aiMemory: {
      count: vi.fn(async () => 0),
      upsert: vi.fn(async () => saved),
    },
  };
  const prisma = {
    $transaction: vi.fn(async (callback: (client: typeof tx) => Promise<unknown>) => callback(tx)),
  };
  const activity = {
    log: vi.fn(async (_client: unknown, _input: unknown) => undefined),
  };
  const service = new MemoryService(prisma as never, activity as never, {} as never);
  return { service, prisma, tx, activity };
}

describe('MemoryService.save transaction participation', () => {
  it('uses a caller-provided tx for writes and the activity log', async () => {
    const harness = makeHarness();

    const result = await harness.service.save(
      USER_ID,
      { key: 'Ví ăn uống', value: 'MoMo', category: 'RULE' },
      'ASSISTANT_CONFIRMED',
      harness.tx as never,
    );

    expect(result).toMatchObject({
      id: 'memory-1',
      key: 'Ví ăn uống',
      value: 'MoMo',
      category: 'RULE',
      source: 'ASSISTANT_CONFIRMED',
    });
    expect(harness.prisma.$transaction).not.toHaveBeenCalled();
    expect(harness.tx.aiMemory.count).toHaveBeenCalledWith({
      where: { userId: USER_ID, key: { not: 'Ví ăn uống' } },
    });
    expect(harness.tx.aiMemory.upsert).toHaveBeenCalledWith({
      where: { userId_key: { userId: USER_ID, key: 'Ví ăn uống' } },
      create: expect.objectContaining({
        userId: USER_ID,
        key: 'Ví ăn uống',
        value: 'MoMo',
        category: 'RULE',
        source: 'ASSISTANT_CONFIRMED',
        embeddingModel: null,
      }),
      update: expect.objectContaining({
        value: 'MoMo',
        category: 'RULE',
        source: 'ASSISTANT_CONFIRMED',
        embeddingModel: null,
      }),
    });
    expect(harness.activity.log).toHaveBeenCalledWith(
      harness.tx,
      expect.objectContaining({
        action: 'ai_memory.saved',
        entityId: 'memory-1',
        summary: 'Lưu một mục ghi nhớ cho Milo',
      }),
    );
  });

  it('opens its own transaction when no tx is passed', async () => {
    const harness = makeHarness();

    await harness.service.save(
      USER_ID,
      { key: 'Ví ăn uống', value: 'MoMo', category: 'RULE' },
      'USER_EXPLICIT',
    );

    expect(harness.prisma.$transaction).toHaveBeenCalledTimes(1);
    expect(harness.tx.aiMemory.upsert).toHaveBeenCalledTimes(1);
  });
});
