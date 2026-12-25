import { API_ERROR_CODES, type SaveMemoryInput } from '@finmate/contracts';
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
  expiresAt: null,
  consentAt: new Date('2026-12-25T00:00:00.000Z'),
  createdAt: new Date('2026-12-25T00:00:00.000Z'),
  updatedAt: new Date('2026-12-25T00:00:00.000Z'),
};

function makeHarness() {
  const tx = {
    aiMemory: {
      count: vi.fn(async () => 0),
      upsert: vi.fn(async (_args: { update: { expiresAt: Date | null } }) => saved),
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

describe('MemoryService.save checks', () => {
  const save = (harness: ReturnType<typeof makeHarness>, input: Partial<SaveMemoryInput>) =>
    harness.service.save(
      USER_ID,
      { key: 'Ghi chú', value: 'MoMo', category: 'PREFERENCE', ...input },
      'USER_EXPLICIT',
    );

  it.each([
    { value: 'Thẻ của mình 4111 1111 1111 1111' },
    { key: 'CCCD 001099012345' },
    { value: 'mật khẩu wifi là 12345' },
  ])('refuses sensitive data with a 400 and writes nothing: %j', async (input) => {
    const harness = makeHarness();

    const error = await save(harness, input).catch((reason: unknown) => reason);

    expect(error).toMatchObject({ status: 400, code: API_ERROR_CODES.MEMORY_SENSITIVE_DATA });
    // The error text goes to the client and the logs: it must not repeat the secret.
    expect((error as Error).message).not.toMatch(/4111|001099012345|12345/);
    expect(harness.prisma.$transaction).not.toHaveBeenCalled();
  });

  it('saves an end date, clears it when none is given, and refuses one that has passed', async () => {
    const harness = makeHarness();
    await save(harness, { expiresAt: '2999-01-01T00:00:00.000Z' });
    await save(harness, {});
    expect(harness.tx.aiMemory.upsert.mock.calls.map(([args]) => args.update.expiresAt)).toEqual([
      new Date('2999-01-01T00:00:00.000Z'),
      null,
    ]);

    await expect(save(harness, { expiresAt: '2020-01-01T00:00:00.000Z' })).rejects.toMatchObject({
      code: API_ERROR_CODES.VALIDATION_ERROR,
    });
    expect(harness.tx.aiMemory.upsert).toHaveBeenCalledTimes(2);
  });
});

describe('MemoryService reads', () => {
  const memory = (index: number, overrides: Partial<typeof saved> = {}) => ({
    ...saved,
    id: `memory-${index}`,
    key: `Ghi chú ${index}`,
    value: `nội dung ${index}`,
    category: 'PREFERENCE',
    embeddingModel: 'm',
    ...overrides,
  });

  function makeReader(rows: unknown[], nearest: unknown[] = []) {
    const findMany = vi.fn(async (_args: { where: Record<string, unknown> }) => rows);
    const prisma = { aiMemory: { findMany }, $queryRaw: vi.fn(async () => nearest) };
    const embeddings = { model: 'm', embed: vi.fn(async () => [[1, 0]]) };
    const service = new MemoryService(prisma as never, {} as never, embeddings as never);
    return { service, findMany };
  }

  it('never reads an expired memory, whatever asks for it', async () => {
    const { service, findMany } = makeReader([]);
    await service.list(USER_ID);
    await service.recall(USER_ID, 'ăn uống');
    await service.defaultAccountRules(USER_ID);

    expect(findMany).toHaveBeenCalledTimes(3);
    for (const [{ where }] of findMany.mock.calls) {
      expect(where).toMatchObject({
        userId: USER_ID,
        OR: [{ expiresAt: null }, { expiresAt: { gt: expect.any(Date) } }],
      });
    }
  });

  it('drops memories too far from the message but keeps a related rule', async () => {
    const rows = [
      ...Array.from({ length: 9 }, (_, index) => memory(index)),
      memory(9, { key: 'Ăn trưa', value: 'trừ MoMo', category: 'RULE' }),
    ];
    const near = ({ key, value, category }: (typeof rows)[number], distance: number) => ({
      key,
      value,
      category,
      distance,
    });
    const { service } = makeReader(rows, [near(rows[0]!, 0.2), near(rows[1]!, 0.7)]);

    const recalled = await service.recall(USER_ID, 'ăn trưa 45k');

    expect(recalled.map(({ key }) => key)).toEqual(['Ăn trưa', 'Ghi chú 0']);
  });

  it('reads default-account rules out of plain memory text', async () => {
    const { service } = makeReader([
      { key: 'Ví ăn uống', value: 'MoMo' },
      { key: 'Đi lại', value: 'đi lại mặc định trừ VCB' },
      { key: 'Ngân sách', value: 'ăn trưa không quá 50k' },
    ]);

    expect(await service.defaultAccountRules(USER_ID)).toEqual([
      expect.objectContaining({ categoryKeyword: 'an uong', accountKeyword: 'momo' }),
      expect.objectContaining({ categoryKeyword: 'di lai', accountKeyword: 'vcb' }),
    ]);
  });
});
