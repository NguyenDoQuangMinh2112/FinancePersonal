import { randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { API_PREFIX } from '@finmate/contracts';
import cookieParser from 'cookie-parser';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { PrismaService } from '../src/infrastructure/prisma/prisma.service';
import { ProposalService } from '../src/modules/ai/proposal.service';
import type { ToolProposalDraft } from '../src/modules/ai/tools/types';

const API = `/${API_PREFIX}`;
const DAY = new Date().toISOString().slice(0, 10);

describe('Milo money moves: approving a proposal writes the ledger (e2e)', () => {
  let app: INestApplication;

  const server = () => app.getHttpServer();

  beforeAll(async () => {
    process.env.NODE_ENV = 'test';
    process.env.MILO_LLM_PROVIDER = 'rules';
    process.env.JWT_ACCESS_SECRET ??= 'test-only-secret-finmate-0123456789abcdef';
    process.env.WEB_ORIGIN ??= 'http://localhost:8080';
    const imported = await import('../src/app.module');
    const moduleRef = await Test.createTestingModule({ imports: [imported.AppModule] }).compile();
    app = moduleRef.createNestApplication();
    app.use(cookieParser());
    app.setGlobalPrefix(API_PREFIX);
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  async function setUp() {
    const res = await request(server())
      .post(`${API}/auth/register`)
      .send({
        email: `moves.${randomUUID()}@finmate.test`,
        password: 'Password123!',
        displayName: 'Minh Anh',
      })
      .expect(201);
    const auth = { Authorization: `Bearer ${res.body.accessToken as string}` };
    const userId = res.body.user.id as string;

    const post = async (path: string, body: object) =>
      (await request(server()).post(`${API}${path}`).set(auth).send(body).expect(201)).body;

    const bank = await post('/accounts', { name: 'VCB', type: 'BANK', openingBalance: '5000000' });
    const wallet = await post('/accounts', { name: 'MoMo', type: 'E_WALLET', openingBalance: '0' });
    const goal = await post('/savings-goals', {
      name: 'Du lịch',
      type: 'VACATION',
      targetAmount: '10000000',
      startDate: DAY,
    });
    const conversationId = randomUUID();
    await app.get(PrismaService).aiConversation.create({ data: { id: conversationId, userId } });

    const propose = async (draft: ToolProposalDraft) =>
      (
        await app
          .get(ProposalService)
          .create(app.get(PrismaService), { ...draft, userId, conversationId })
      ).proposalId;
    const approve = (id: string) =>
      request(server()).post(`${API}/ai/proposals/${id}/approve`).set(auth).send({});
    const balances = async () => {
      const list = await request(server()).get(`${API}/accounts`).set(auth).expect(200);
      return Object.fromEntries(
        (list.body.data as Array<{ name: string; balance: string }>).map((a) => [
          a.name,
          a.balance,
        ]),
      );
    };
    return { auth, post, bank, wallet, goal, propose, approve, balances };
  }

  it('transfer: moves the money once, and only for its owner', async () => {
    const { bank, wallet, propose, approve, balances } = await setUp();
    const id = await propose({
      actionType: 'create_transfer',
      summaryVi: 'Chuyển',
      payload: {
        fromAccountId: bank.id,
        toAccountId: wallet.id,
        amount: '2000000',
        transferDate: DAY,
      },
    });

    const stranger = await setUp();
    await stranger.approve(id).expect(404);
    await approve(id).expect(201);
    await approve(id).expect(409);

    expect(await balances()).toMatchObject({ VCB: '3000000.00', MoMo: '2000000.00' });
  });

  it('fund contribution: updates the goal balance', async () => {
    const { auth, bank, goal, propose, approve } = await setUp();
    const id = await propose({
      actionType: 'create_goal_contribution',
      summaryVi: 'Nạp quỹ',
      payload: {
        goalId: goal.id,
        direction: 'CONTRIBUTE',
        amount: '1000000',
        contributionDate: DAY,
        fromAccountId: bank.id,
      },
    });

    await approve(id).expect(201);

    const detail = await request(server())
      .get(`${API}/savings-goals/${goal.id}`)
      .set(auth)
      .expect(200);
    expect(detail.body.currentBalance).toBe('1000000.00');
  });

  it('refund: records it once, and refuses more than what is left of the expense', async () => {
    const { auth, post, bank, propose, approve, balances } = await setUp();
    const categories = await request(server()).get(`${API}/categories`).set(auth).expect(200);
    const category = (categories.body.data as Array<{ id: string; kind: string }>).find(
      (item) => item.kind === 'EXPENSE',
    )!;
    const expense = await post('/transactions', {
      type: 'EXPENSE',
      amount: '300000',
      categoryId: category.id,
      accountId: bank.id,
      transactionDate: DAY,
      description: 'Đơn Shopee',
    });
    const refund = (amount: string) =>
      propose({
        actionType: 'create_refund',
        summaryVi: 'Hoàn tiền',
        payload: { transactionId: expense.id, amount, transactionDate: DAY },
      });

    await approve(await refund('200000')).expect(201);
    await approve(await refund('150000')).expect(422);

    expect(await balances()).toMatchObject({ VCB: '4900000.00' });
  });
});
