import { describe, expect, it, vi } from 'vitest';
import { API_ERROR_CODES } from '@finmate/contracts';
import { ProposalService, type CreateProposalInput } from './proposal.service';

const USER_ID = 'user-1';
const CONVERSATION_ID = '00000000-0000-4000-8000-000000000001';
const PROPOSAL_ID = '00000000-0000-4000-8000-000000000010';
const ACCOUNT_ID = '00000000-0000-4000-8000-000000000003';
const CATEGORY_ID = '00000000-0000-4000-8000-000000000002';

const TRANSACTION_SUMMARY = 'Chi 45.000đ — Cà phê';
const transactionPayload = {
  type: 'EXPENSE' as const,
  amount: '45000',
  categoryId: CATEGORY_ID,
  transactionDate: '2026-12-23',
  accountId: ACCOUNT_ID,
  description: 'Cà phê',
};

async function createRecord(input: CreateProposalInput) {
  const create = vi.fn(async () => ({}));
  const service = new ProposalService(
    {} as never,
    {} as never,
    {} as never,
    {} as never,
    {} as never,
    {} as never,
    {} as never,
  );
  const dto = await service.create({ aiActionProposal: { create } } as never, input);
  const [args] = create.mock.calls[0] as unknown as [
    { data: { payload: Record<string, unknown>; payloadHash: string } },
  ];
  return { dto, payload: args.data.payload, payloadHash: args.data.payloadHash };
}

function pendingProposal(overrides: Record<string, unknown> = {}) {
  return {
    id: PROPOSAL_ID,
    userId: USER_ID,
    conversationId: CONVERSATION_ID,
    actionType: 'create_transaction',
    summaryVi: TRANSACTION_SUMMARY,
    payload: transactionPayload,
    payloadHash: 'placeholder',
    status: 'PENDING',
    expiresAt: new Date(Date.now() + 60_000),
    ...overrides,
  };
}

function makeHarness(proposal: Record<string, unknown>) {
  const tx = {
    aiActionProposal: {
      updateMany: vi.fn(async () => ({ count: 1 })),
      update: vi.fn(async () => ({})),
    },
  };
  const prisma = {
    aiActionProposal: {
      findFirst: vi.fn(async () => proposal),
      updateMany: vi.fn(async () => ({ count: 1 })),
      update: vi.fn(async () => ({})),
    },
    $transaction: vi.fn(async (callback: (client: typeof tx) => Promise<unknown>) => callback(tx)),
  };
  const activity = {
    log: vi.fn(async (_client: unknown, _input: { summary: string }) => undefined),
  };
  const transactions = {
    create: vi.fn(async () => ({ id: 'tx-created' })),
    requireUserTimezone: vi.fn(async () => 'Asia/Ho_Chi_Minh'),
  };
  const events = { create: vi.fn(async () => ({ id: 'event-created' })) };
  const memories = { save: vi.fn(async () => ({ id: 'memory-created' })) };
  const transfers = { create: vi.fn(async () => ({ id: 'transfer-created' })) };
  const savingsGoals = {
    createContribution: vi.fn(async () => ({ contribution: { id: 'contribution-created' } })),
  };
  const service = new ProposalService(
    prisma as never,
    activity as never,
    transactions as never,
    events as never,
    memories as never,
    transfers as never,
    savingsGoals as never,
  );
  return { service, prisma, tx, activity, transactions, events, memories, transfers, savingsGoals };
}

describe('ProposalService canonical payload hashing', () => {
  it('hashes "45000" and "45000.00" identically at create while preserving payload shape', async () => {
    const raw = await createRecord({
      userId: USER_ID,
      conversationId: CONVERSATION_ID,
      actionType: 'create_transaction',
      summaryVi: TRANSACTION_SUMMARY,
      payload: transactionPayload,
    });
    const canonical = await createRecord({
      userId: USER_ID,
      conversationId: CONVERSATION_ID,
      actionType: 'create_transaction',
      summaryVi: TRANSACTION_SUMMARY,
      payload: { ...transactionPayload, amount: '45000.00' },
    });

    expect(raw.payloadHash).toBe(canonical.payloadHash);
    expect(raw.payload).toMatchObject({ amount: '45000' });
    expect(raw.dto.payload).toMatchObject({ amount: '45000' });
    expect(canonical.payload).toMatchObject({ amount: '45000.00' });
  });

  it('does not flag an unchanged or semantically equal payload as edited on approve', async () => {
    const created = await createRecord({
      userId: USER_ID,
      conversationId: CONVERSATION_ID,
      actionType: 'create_transaction',
      summaryVi: TRANSACTION_SUMMARY,
      payload: transactionPayload,
    });

    for (const edits of [undefined, { amount: '45000.00' }] as const) {
      const harness = makeHarness(
        pendingProposal({ payload: created.payload, payloadHash: created.payloadHash }),
      );

      const result = await harness.service.approve(USER_ID, PROPOSAL_ID, edits);

      expect(result).toEqual({ transaction: { id: 'tx-created' } });
      expect(harness.transactions.create).toHaveBeenCalledWith(
        USER_ID,
        expect.objectContaining({ amount: '45000.00' }),
        false,
        harness.tx,
      );
      expect(harness.activity.log).toHaveBeenCalledWith(
        harness.tx,
        expect.objectContaining({ summary: `Milo: ${TRANSACTION_SUMMARY}` }),
      );
      expect(harness.activity.log.mock.calls[0]![1].summary).not.toContain(
        'đã chỉnh sửa trước khi lưu',
      );
    }
  });

  it.each([
    ['amount', { amount: '50000' }],
    ['description', { description: 'Trà sữa' }],
  ])('flags an edited %s before saving', async (_field, edits) => {
    const created = await createRecord({
      userId: USER_ID,
      conversationId: CONVERSATION_ID,
      actionType: 'create_transaction',
      summaryVi: TRANSACTION_SUMMARY,
      payload: transactionPayload,
    });
    const harness = makeHarness(
      pendingProposal({ payload: created.payload, payloadHash: created.payloadHash }),
    );

    await harness.service.approve(USER_ID, PROPOSAL_ID, edits);

    expect(harness.activity.log.mock.calls[0]![1].summary).toBe(
      `Milo: ${TRANSACTION_SUMMARY} (đã chỉnh sửa trước khi lưu)`,
    );
  });
});

describe('ProposalService.create idempotency', () => {
  const input: CreateProposalInput = {
    userId: USER_ID,
    conversationId: CONVERSATION_ID,
    actionType: 'create_transaction',
    summaryVi: TRANSACTION_SUMMARY,
    payload: transactionPayload,
    idempotencyKey: 'req_1:0',
  };

  /** Just enough of the table to hold rows and look one up by user and key. */
  function makeTable() {
    type Row = { userId: string; idempotencyKey: string; status: string; expiresAt: Date };
    const rows: Row[] = [];
    const db = {
      aiActionProposal: {
        create: async ({ data }: { data: Row }) => rows.push({ ...data, status: 'PENDING' }),
        findFirst: async ({ where }: { where: Pick<Row, 'userId' | 'idempotencyKey'> }) =>
          rows.find(
            (row) => row.userId === where.userId && row.idempotencyKey === where.idempotencyKey,
          ) ?? null,
      },
    };
    const none = {} as never;
    const service = new ProposalService(none, none, none, none, none, none, none);
    const create = (overrides: Partial<CreateProposalInput> = {}) =>
      service.create(db as never, { ...input, ...overrides } as CreateProposalInput);
    return { rows, create };
  }

  it('writes one row for a repeated request and returns the same proposal', async () => {
    const { rows, create } = makeTable();
    const first = await create();
    const second = await create();

    expect(second).toEqual(first);
    expect(rows).toHaveLength(1);
  });

  it('keeps other users, positions and payloads apart', async () => {
    const { rows, create } = makeTable();
    await create();
    await create({ userId: 'user-2' });
    await create({ idempotencyKey: 'req_1:1' });
    await create({ payload: { ...transactionPayload, amount: '50000' } } as never);

    expect(rows).toHaveLength(4);
    expect(new Set(rows.map((row) => row.idempotencyKey)).size).toBe(4);
  });

  it.each([
    ['answered', { status: 'APPROVED' }],
    ['expired', { expiresAt: new Date(0) }],
  ])('asks again once the first proposal is %s', async (_label, change) => {
    const { rows, create } = makeTable();
    const first = await create();
    Object.assign(rows[0]!, change);

    expect((await create()).proposalId).not.toBe(first.proposalId);
    expect(rows).toHaveLength(2);
  });
});

describe('ProposalService atomic approval', () => {
  it('claims the proposal atomically inside one transaction and passes that tx to the writer', async () => {
    const created = await createRecord({
      userId: USER_ID,
      conversationId: CONVERSATION_ID,
      actionType: 'create_transaction',
      summaryVi: TRANSACTION_SUMMARY,
      payload: transactionPayload,
    });
    const harness = makeHarness(
      pendingProposal({ payload: created.payload, payloadHash: created.payloadHash }),
    );

    const result = await harness.service.approve(USER_ID, PROPOSAL_ID);

    expect(result).toEqual({ transaction: { id: 'tx-created' } });
    expect(harness.prisma.$transaction).toHaveBeenCalledTimes(1);
    expect(harness.prisma.aiActionProposal.updateMany).not.toHaveBeenCalled();
    expect(harness.tx.aiActionProposal.updateMany).toHaveBeenCalledWith({
      where: { id: PROPOSAL_ID, userId: USER_ID, status: 'PENDING' },
      data: {
        status: 'APPROVED',
        payload: expect.objectContaining({ amount: '45000.00' }),
        payloadHash: expect.any(String),
      },
    });
    expect(harness.transactions.create).toHaveBeenCalledWith(
      USER_ID,
      expect.objectContaining({ amount: '45000.00' }),
      false,
      harness.tx,
    );
    expect(harness.tx.aiActionProposal.update).toHaveBeenCalledWith({
      where: { id: PROPOSAL_ID },
      data: { executedAt: expect.any(Date) },
    });
    expect(harness.activity.log).toHaveBeenCalledWith(
      harness.tx,
      expect.objectContaining({
        action: 'ai_proposal.approve',
        entityId: PROPOSAL_ID,
        summary: `Milo: ${TRANSACTION_SUMMARY}`,
      }),
    );
    expect(harness.prisma.aiActionProposal.update).not.toHaveBeenCalled();
  });

  it('rejects a lost double-click claim with conflict and never marks the winner FAILED', async () => {
    const created = await createRecord({
      userId: USER_ID,
      conversationId: CONVERSATION_ID,
      actionType: 'create_transaction',
      summaryVi: TRANSACTION_SUMMARY,
      payload: transactionPayload,
    });
    const harness = makeHarness(
      pendingProposal({ payload: created.payload, payloadHash: created.payloadHash }),
    );
    harness.tx.aiActionProposal.updateMany.mockResolvedValue({ count: 0 });

    await expect(harness.service.approve(USER_ID, PROPOSAL_ID)).rejects.toMatchObject({
      status: 409,
      code: API_ERROR_CODES.PROPOSAL_REJECTED,
    });

    expect(harness.transactions.create).not.toHaveBeenCalled();
    expect(harness.tx.aiActionProposal.update).not.toHaveBeenCalled();
    expect(harness.activity.log).not.toHaveBeenCalled();
    expect(harness.prisma.aiActionProposal.update).not.toHaveBeenCalled();
  });

  it('rolls back claim and marks FAILED outside when the write fails', async () => {
    const created = await createRecord({
      userId: USER_ID,
      conversationId: CONVERSATION_ID,
      actionType: 'create_transaction',
      summaryVi: TRANSACTION_SUMMARY,
      payload: transactionPayload,
    });
    const failure = new Error('create failed');

    // Simulate a database transaction: tx mutations only commit when the callback resolves.
    const committed = { status: 'PENDING', executedAt: null as Date | null, logs: 0 };
    const tx = {
      aiActionProposal: {
        updateMany: vi.fn(async ({ data }: { data: { status: string } }) => {
          draft.status = data.status;
          return { count: 1 };
        }),
        update: vi.fn(async ({ data }: { data: { executedAt?: Date } }) => {
          draft.executedAt = data.executedAt ?? null;
        }),
      },
    };
    let draft = { ...committed };
    const prisma = {
      aiActionProposal: {
        findFirst: vi.fn(async () =>
          pendingProposal({ payload: created.payload, payloadHash: created.payloadHash }),
        ),
        update: vi.fn(async ({ data }: { data: { status: string } }) => {
          committed.status = data.status;
          return {};
        }),
      },
      $transaction: vi.fn(async (callback: (client: typeof tx) => Promise<unknown>) => {
        draft = { ...committed };
        const result = await callback(tx);
        Object.assign(committed, draft);
        return result;
      }),
    };
    const activity = {
      log: vi.fn(async (_client: unknown, _input: { summary: string }) => {
        draft.logs += 1;
      }),
    };
    const transactions = {
      create: vi.fn(async () => {
        throw failure;
      }),
      requireUserTimezone: vi.fn(async () => 'Asia/Ho_Chi_Minh'),
    };
    const service = new ProposalService(
      prisma as never,
      activity as never,
      transactions as never,
      { create: vi.fn() } as never,
      { save: vi.fn() } as never,
      {} as never,
      {} as never,
    );

    await expect(service.approve(USER_ID, PROPOSAL_ID)).rejects.toBe(failure);

    expect(transactions.create).toHaveBeenCalledWith(
      USER_ID,
      expect.objectContaining({ amount: '45000.00' }),
      false,
      tx,
    );
    expect(activity.log).not.toHaveBeenCalled();
    expect(tx.aiActionProposal.update).not.toHaveBeenCalled();
    expect(prisma.aiActionProposal.update).toHaveBeenCalledWith({
      where: { id: PROPOSAL_ID },
      data: { status: 'FAILED' },
    });
    expect(committed).toEqual({ status: 'FAILED', executedAt: null, logs: 0 });
  });

  it('rolls back claim and executedAt when the activity log write fails', async () => {
    const created = await createRecord({
      userId: USER_ID,
      conversationId: CONVERSATION_ID,
      actionType: 'create_transaction',
      summaryVi: TRANSACTION_SUMMARY,
      payload: transactionPayload,
    });
    const committed = { status: 'PENDING', executedAt: null as Date | null };
    let draft = { ...committed };
    const tx = {
      aiActionProposal: {
        updateMany: vi.fn(async ({ data }: { data: { status: string } }) => {
          draft.status = data.status;
          return { count: 1 };
        }),
        update: vi.fn(async ({ data }: { data: { executedAt?: Date } }) => {
          draft.executedAt = data.executedAt ?? null;
        }),
      },
    };
    const prisma = {
      aiActionProposal: {
        findFirst: vi.fn(async () =>
          pendingProposal({ payload: created.payload, payloadHash: created.payloadHash }),
        ),
        update: vi.fn(async ({ data }: { data: { status: string } }) => {
          committed.status = data.status;
          return {};
        }),
      },
      $transaction: vi.fn(async (callback: (client: typeof tx) => Promise<unknown>) => {
        draft = { ...committed };
        const result = await callback(tx);
        Object.assign(committed, draft);
        return result;
      }),
    };
    const activity = {
      log: vi.fn(async () => {
        throw new Error('log failed');
      }),
    };
    const service = new ProposalService(
      prisma as never,
      activity as never,
      { create: vi.fn(async () => ({ id: 'tx-created' })) } as never,
      { create: vi.fn() } as never,
      { save: vi.fn() } as never,
      {} as never,
      {} as never,
    );

    await expect(service.approve(USER_ID, PROPOSAL_ID)).rejects.toThrow('log failed');

    expect(prisma.aiActionProposal.update).toHaveBeenCalledWith({
      where: { id: PROPOSAL_ID },
      data: { status: 'FAILED' },
    });
    expect(committed).toEqual({ status: 'FAILED', executedAt: null });
  });

  it('passes the approval tx to event and memory writers too', async () => {
    const eventInput: CreateProposalInput = {
      userId: USER_ID,
      conversationId: CONVERSATION_ID,
      actionType: 'create_event',
      summaryVi: 'Thêm sự kiện “Sinh nhật” vào ngày 20/12/2026',
      payload: {
        title: 'Sinh nhật',
        date: '2026-12-20',
        category: 'OTHER',
        estimatedCost: '50000',
      },
    };
    const eventCreated = await createRecord(eventInput);
    const eventHarness = makeHarness(
      pendingProposal({
        actionType: 'create_event',
        summaryVi: eventInput.summaryVi,
        payload: eventCreated.payload,
        payloadHash: eventCreated.payloadHash,
      }),
    );

    await eventHarness.service.approve(USER_ID, PROPOSAL_ID);

    expect(eventHarness.transactions.requireUserTimezone).toHaveBeenCalledWith(
      USER_ID,
      eventHarness.tx,
    );
    expect(eventHarness.events.create).toHaveBeenCalledWith(
      USER_ID,
      expect.objectContaining({
        title: 'Sinh nhật',
        allDay: true,
        status: 'PLANNED',
        estimatedBudget: '50000.00',
      }),
      eventHarness.tx,
    );

    const memoryInput: CreateProposalInput = {
      userId: USER_ID,
      conversationId: CONVERSATION_ID,
      actionType: 'create_memory',
      summaryVi: 'Ghi nhớ “Ví ăn uống”: MoMo',
      payload: { key: 'Ví ăn uống', value: 'MoMo', category: 'RULE' },
    };
    const memoryCreated = await createRecord(memoryInput);
    const memoryHarness = makeHarness(
      pendingProposal({
        actionType: 'create_memory',
        summaryVi: memoryInput.summaryVi,
        payload: memoryCreated.payload,
        payloadHash: memoryCreated.payloadHash,
      }),
    );

    await memoryHarness.service.approve(USER_ID, PROPOSAL_ID, { value: 'Tiền mặt' });

    expect(memoryHarness.memories.save).toHaveBeenCalledWith(
      USER_ID,
      { key: 'Ví ăn uống', value: 'Tiền mặt', category: 'RULE' },
      'ASSISTANT_CONFIRMED',
      memoryHarness.tx,
    );
    // Memory logs never repeat remembered content and never get the edited suffix.
    expect(memoryHarness.activity.log.mock.calls[0]![1].summary).toBe(
      'Milo: đồng ý lưu một mục ghi nhớ',
    );
  });
});

describe('ProposalService money moves', () => {
  const OTHER_ACCOUNT_ID = '9b2f6f6e-4c2a-4f3e-9b1a-2f6d5c4b3a21';

  it('approves a transfer through the transfers service, inside the claim transaction', async () => {
    const payload = {
      fromAccountId: ACCOUNT_ID,
      toAccountId: OTHER_ACCOUNT_ID,
      amount: '2000000',
      transferDate: '2026-12-23',
    };
    const { service, tx, transfers, transactions } = makeHarness(
      pendingProposal({ actionType: 'create_transfer', payload }),
    );

    await expect(service.approve(USER_ID, PROPOSAL_ID)).resolves.toEqual({
      transfer: { id: 'transfer-created' },
    });
    expect(transfers.create).toHaveBeenCalledWith(
      USER_ID,
      expect.objectContaining({ toAccountId: OTHER_ACCOUNT_ID }),
      tx,
    );
    expect(transactions.create).not.toHaveBeenCalled();
  });

  it('approves a fund contribution, passing the goal id apart from the contribution', async () => {
    const goalId = OTHER_ACCOUNT_ID;
    const payload = {
      goalId,
      direction: 'CONTRIBUTE',
      amount: '1000000',
      contributionDate: '2026-12-23',
      fromAccountId: ACCOUNT_ID,
    };
    const { service, tx, savingsGoals } = makeHarness(
      pendingProposal({ actionType: 'create_goal_contribution', payload }),
    );

    await service.approve(USER_ID, PROPOSAL_ID);

    expect(savingsGoals.createContribution).toHaveBeenCalledWith(
      USER_ID,
      goalId,
      expect.not.objectContaining({ goalId }),
      tx,
    );
  });
});
