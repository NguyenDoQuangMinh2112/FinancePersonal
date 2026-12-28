import { tr } from '@/lib/i18n';
import type {
  AccountDto,
  AccountType,
  AnnualGoalCategory,
  AnnualGoalDto,
  AnnualGoalMetric,
  AnnualGoalStatus,
  SavingsContributionDto,
  SavingsDirection,
  SavingsGoalDto,
  SavingsGoalStatus,
  SavingsGoalType,
} from '@finmate/contracts';

/**
 * Test-only in-memory stand-in for the annual-goals / savings-goals / accounts
 * endpoints, used as a `fetch` stub by page tests. Amounts are whole VND
 * numbers here and serialized as API money strings ("30000000.00"). Unknown
 * URLs get an empty 200 so unrelated widgets (dashboard, budgets) stay quiet.
 */

interface FakeAccount {
  id: string;
  name: string;
  type: AccountType;
  balance: number;
}

interface FakeAnnualGoal {
  id: string;
  planYear: number;
  title: string;
  description: string | null;
  category: AnnualGoalCategory;
  metric: AnnualGoalMetric;
  targetAmount: number | null;
  targetCount: number | null;
  currentCount: number;
  startDate: string;
  deadline: string;
  status: AnnualGoalStatus;
}

interface FakeSavingsGoal {
  id: string;
  name: string;
  type: SavingsGoalType;
  targetAmount: number;
  startDate: string;
  deadline: string | null;
  status: SavingsGoalStatus;
  accountId: string;
  annualGoalId: string | null;
  notes: string | null;
}

interface FakeContribution {
  id: string;
  goalId: string;
  direction: SavingsDirection;
  amount: number;
  contributionDate: string;
  note: string | null;
  externalAccountId: string;
}

export interface FakeRequest {
  method: string;
  /** Path after `/api/v1`, including any query string. */
  path: string;
  body: Record<string, unknown> | undefined;
}

const STAMP = '2026-12-01T00:00:00.000Z';
/** Fixed "income − net expense" for the annual summary strip. */
export const FAKE_ACTUAL_ANNUAL_SAVINGS = 36_000_000;

const money = (vnd: number) => `${vnd}.00`;
const percent = (part: number, whole: number) =>
  (Math.round((part * 1000) / whole) / 10).toFixed(1);

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

function apiError(status: number, code: string): Response {
  return json({ error: { code, message: code, details: null, requestId: 'test' } }, status);
}

export function createGoalsFakeApi() {
  let sequence = 0;
  const nextId = (prefix: string) => `${prefix}-${++sequence}`;
  const requests: FakeRequest[] = [];

  const accounts: FakeAccount[] = [
    { id: 'acc-bank', name: 'Vietcombank', type: 'BANK', balance: 80_000_000 },
    { id: 'acc-cash', name: tr('Tiền mặt'), type: 'CASH', balance: 5_000_000 },
    {
      id: 'acc-emergency',
      name: tr('Tiết kiệm - Quỹ khẩn cấp'),
      type: 'SAVINGS',
      balance: 30_000_000,
    },
  ];
  const annualGoals: FakeAnnualGoal[] = [
    {
      id: 'ag-savings',
      planYear: 2027,
      title: tr('Tiết kiệm 120.000.000đ'),
      description: null,
      category: 'SAVINGS',
      metric: 'AMOUNT',
      targetAmount: 120_000_000,
      targetCount: null,
      currentCount: 0,
      startDate: '2027-01-01',
      deadline: '2027-12-31',
      status: 'ACTIVE',
    },
    {
      id: 'ag-travel',
      planYear: 2027,
      title: tr('Đi du lịch 3 lần'),
      description: null,
      category: 'TRAVEL',
      metric: 'COUNT',
      targetAmount: null,
      targetCount: 3,
      currentCount: 1,
      startDate: '2027-01-01',
      deadline: '2027-12-31',
      status: 'ACTIVE',
    },
  ];
  const savingsGoals: FakeSavingsGoal[] = [
    {
      id: 'sg-emergency',
      name: tr('Quỹ khẩn cấp'),
      type: 'EMERGENCY',
      targetAmount: 60_000_000,
      startDate: '2026-01-01',
      deadline: '2027-12-31',
      status: 'ACTIVE',
      accountId: 'acc-emergency',
      annualGoalId: 'ag-savings',
      notes: null,
    },
  ];
  const contributions: FakeContribution[] = [
    {
      id: 'sc-1',
      goalId: 'sg-emergency',
      direction: 'CONTRIBUTE',
      amount: 30_000_000,
      contributionDate: '2026-06-01',
      note: tr('Trích lương'),
      externalAccountId: 'acc-bank',
    },
  ];

  const accountOf = (id: string) => accounts.find((account) => account.id === id);
  const accountRef = (id: string) => {
    const account = accountOf(id);
    return { id, name: account?.name ?? id, type: account?.type ?? 'BANK' };
  };
  const signed = (row: FakeContribution) =>
    row.direction === 'CONTRIBUTE' ? row.amount : -row.amount;
  const balanceOf = (goalId: string) =>
    contributions.filter((row) => row.goalId === goalId).reduce((sum, row) => sum + signed(row), 0);

  /** Chronological rows of one goal with the balance after each. */
  const timeline = (goalId: string) => {
    let running = 0;
    return contributions
      .filter((row) => row.goalId === goalId)
      .sort((a, b) => a.contributionDate.localeCompare(b.contributionDate))
      .map((row) => ({ row, runningBalance: (running += signed(row)) }));
  };

  const contributionDto = (
    row: FakeContribution,
    runningBalance: number,
  ): SavingsContributionDto => {
    const goal = savingsGoals.find((entry) => entry.id === row.goalId);
    const goalAccount = goal?.accountId ?? '';
    const contribute = row.direction === 'CONTRIBUTE';
    return {
      id: row.id,
      goalId: row.goalId,
      direction: row.direction,
      amount: money(row.amount),
      contributionDate: row.contributionDate,
      note: row.note,
      fromAccount: accountRef(contribute ? row.externalAccountId : goalAccount),
      toAccount: accountRef(contribute ? goalAccount : row.externalAccountId),
      transferId: `tr-${row.id}`,
      runningBalance: money(runningBalance),
      createdAt: STAMP,
    };
  };

  const savingsDto = (goal: FakeSavingsGoal): SavingsGoalDto => {
    const balance = balanceOf(goal.id);
    const remaining = Math.max(0, goal.targetAmount - balance);
    const annual = annualGoals.find((entry) => entry.id === goal.annualGoalId);
    const account = accountOf(goal.accountId);
    return {
      id: goal.id,
      name: goal.name,
      type: goal.type,
      targetAmount: money(goal.targetAmount),
      currency: 'VND',
      currentBalance: money(balance),
      remainingAmount: money(remaining),
      progressPercent: percent(balance, goal.targetAmount),
      startDate: goal.startDate,
      deadline: goal.deadline,
      monthlyNeeded: goal.deadline ? money(Math.ceil(remaining / 12)) : null,
      status: goal.status,
      account: {
        id: goal.accountId,
        name: account?.name ?? goal.accountId,
        type: 'SAVINGS',
        balance: money(balance),
        isArchived: false,
      },
      linkedAnnualGoal: annual
        ? { id: annual.id, title: annual.title, planYear: annual.planYear }
        : null,
      notes: goal.notes,
      createdAt: STAMP,
      updatedAt: STAMP,
    };
  };

  const annualDto = (goal: FakeAnnualGoal): AnnualGoalDto => {
    const linked = savingsGoals.filter((entry) => entry.annualGoalId === goal.id);
    const currentAmount = linked.reduce((sum, entry) => sum + balanceOf(entry.id), 0);
    const isAmount = goal.metric === 'AMOUNT' && goal.targetAmount !== null;
    return {
      id: goal.id,
      planYear: goal.planYear,
      title: goal.title,
      description: goal.description,
      category: goal.category,
      metric: goal.metric,
      targetAmount: goal.targetAmount === null ? null : money(goal.targetAmount),
      targetCount: goal.targetCount,
      currentCount: goal.currentCount,
      currentAmount: isAmount ? money(currentAmount) : null,
      progressPercent: isAmount
        ? percent(currentAmount, goal.targetAmount ?? 1)
        : percent(goal.currentCount, goal.targetCount ?? 1),
      startDate: goal.startDate,
      deadline: goal.deadline,
      monthlyAllocationAmount: null,
      effectiveMonthlyAllocation: isAmount
        ? money(Math.round((goal.targetAmount ?? 0) / 12))
        : null,
      requiredMonthlyAmount: isAmount
        ? money(Math.ceil(Math.max(0, (goal.targetAmount ?? 0) - currentAmount) / 12))
        : null,
      status: goal.status,
      linkedSavingsGoals: linked.map((entry) => ({
        id: entry.id,
        name: entry.name,
        targetAmount: money(entry.targetAmount),
        currentBalance: money(balanceOf(entry.id)),
      })),
      createdAt: STAMP,
      updatedAt: STAMP,
    };
  };

  const toVnd = (value: unknown) => Math.round(Number(value));

  function route(
    method: string,
    path: string,
    params: URLSearchParams,
    body: Record<string, unknown>,
  ) {
    let match: RegExpExecArray | null;

    if (path === '/accounts' && method === 'GET') {
      const data: AccountDto[] = accounts.map((account) => ({
        id: account.id,
        name: account.name,
        type: account.type,
        openingBalance: money(account.balance),
        currency: 'VND',
        balance: money(account.balance),
        color: null,
        icon: null,
        notes: null,
        isArchived: false,
        archivedAt: null,
        createdAt: STAMP,
        updatedAt: STAMP,
      }));
      return json({ data, summary: { totalBalance: '0.00', liquidBalance: '0.00' } });
    }

    if (path === '/annual-goals' && method === 'GET') {
      const year = Number(params.get('year') ?? 0);
      const rows = annualGoals.filter((goal) => !year || goal.planYear === year);
      const target = rows
        .filter((goal) => goal.metric === 'AMOUNT' && goal.status !== 'CANCELLED')
        .reduce((sum, goal) => sum + (goal.targetAmount ?? 0), 0);
      return json({
        data: rows.map(annualDto),
        summary: {
          annualSavingsTarget: money(target),
          actualAnnualSavings: money(FAKE_ACTUAL_ANNUAL_SAVINGS),
          annualSavingsProgressPercent: target ? percent(FAKE_ACTUAL_ANNUAL_SAVINGS, target) : null,
          goalCount: rows.length,
        },
      });
    }

    if (path === '/annual-goals' && method === 'POST') {
      const goal: FakeAnnualGoal = {
        id: nextId('ag'),
        planYear: Number(body.planYear),
        title: String(body.title),
        description: (body.description as string | null) ?? null,
        category: body.category as AnnualGoalCategory,
        metric: body.metric as AnnualGoalMetric,
        targetAmount: body.targetAmount ? toVnd(body.targetAmount) : null,
        targetCount: body.targetCount ? Number(body.targetCount) : null,
        currentCount: 0,
        startDate: String(body.startDate),
        deadline: String(body.deadline),
        status: body.status as AnnualGoalStatus,
      };
      annualGoals.push(goal);
      for (const id of (body.savingsGoalIds as string[] | undefined) ?? []) {
        const linked = savingsGoals.find((entry) => entry.id === id);
        if (linked) linked.annualGoalId = goal.id;
      }
      return json(annualDto(goal), 201);
    }

    if ((match = /^\/annual-goals\/([^/]+)(\/count-progress)?$/.exec(path))) {
      const goal = annualGoals.find((entry) => entry.id === match?.[1]);
      if (!goal) return apiError(404, 'NOT_FOUND');
      if (method === 'DELETE') {
        annualGoals.splice(annualGoals.indexOf(goal), 1);
        for (const entry of savingsGoals)
          if (entry.annualGoalId === goal.id) entry.annualGoalId = null;
        return new Response(null, { status: 204 });
      }
      if (match[2] || method === 'PATCH') {
        if (body.currentCount !== undefined) goal.currentCount = Number(body.currentCount);
        if (body.status !== undefined) goal.status = body.status as AnnualGoalStatus;
        if (body.title !== undefined) goal.title = String(body.title);
        return json(annualDto(goal));
      }
    }

    if (path === '/savings-goals' && method === 'GET') {
      const status = params.get('status');
      const rows = savingsGoals.filter((goal) => !status || goal.status === status);
      return json({
        data: rows.map(savingsDto),
        summary: {
          totalBalance: money(rows.reduce((sum, goal) => sum + balanceOf(goal.id), 0)),
          totalTarget: money(rows.reduce((sum, goal) => sum + goal.targetAmount, 0)),
          activeCount: rows.filter((goal) => goal.status === 'ACTIVE').length,
        },
      });
    }

    if (path === '/savings-goals' && method === 'POST') {
      let accountId = body.accountId as string | undefined;
      if (!accountId) {
        accountId = nextId('acc');
        accounts.push({
          id: accountId,
          name: String(body.newAccountName),
          type: 'SAVINGS',
          balance: 0,
        });
      }
      const goal: FakeSavingsGoal = {
        id: nextId('sg'),
        name: String(body.name),
        type: body.type as SavingsGoalType,
        targetAmount: toVnd(body.targetAmount),
        startDate: String(body.startDate),
        deadline: (body.deadline as string | null) ?? null,
        status: 'ACTIVE',
        accountId,
        annualGoalId: (body.annualGoalId as string | null) ?? null,
        notes: (body.notes as string | null) ?? null,
      };
      savingsGoals.push(goal);
      return json(savingsDto(goal), 201);
    }

    if ((match = /^\/savings-goals\/([^/]+)(\/contributions)?$/.exec(path))) {
      const goal = savingsGoals.find((entry) => entry.id === match?.[1]);
      if (!goal) return apiError(404, 'NOT_FOUND');
      const rows = timeline(goal.id);

      if (match[2] && method === 'GET') {
        const page = Number(params.get('page') ?? 1);
        const pageSize = Number(params.get('pageSize') ?? 20);
        const newestFirst = rows.slice().reverse();
        return json({
          data: newestFirst
            .slice((page - 1) * pageSize, page * pageSize)
            .map(({ row, runningBalance }) => contributionDto(row, runningBalance)),
          meta: {
            page,
            pageSize,
            total: newestFirst.length,
            totalPages: Math.ceil(newestFirst.length / pageSize),
          },
        });
      }
      if (match[2] && method === 'POST') {
        const direction = body.direction as SavingsDirection;
        const row: FakeContribution = {
          id: nextId('sc'),
          goalId: goal.id,
          direction,
          amount: toVnd(body.amount),
          contributionDate: String(body.contributionDate),
          note: (body.note as string | null) ?? null,
          externalAccountId: String(
            direction === 'CONTRIBUTE' ? body.fromAccountId : body.toAccountId,
          ),
        };
        if (direction === 'WITHDRAW' && row.amount > balanceOf(goal.id)) {
          return apiError(422, 'INSUFFICIENT_GOAL_BALANCE');
        }
        contributions.push(row);
        const dto = savingsDto(goal);
        const after = timeline(goal.id).find((entry) => entry.row.id === row.id);
        return json(
          {
            contribution: contributionDto(row, after?.runningBalance ?? 0),
            goal: {
              id: goal.id,
              currentBalance: dto.currentBalance,
              progressPercent: dto.progressPercent,
              remainingAmount: dto.remainingAmount,
            },
          },
          201,
        );
      }
      if (method === 'GET') {
        const dto = savingsDto(goal);
        const annual = annualGoals.find((entry) => entry.id === goal.annualGoalId);
        return json({
          ...dto,
          linkedAccount: {
            ...dto.account,
            openingBalance: '0.00',
            color: null,
            icon: null,
            notes: null,
            archivedAt: null,
            createdAt: STAMP,
            updatedAt: STAMP,
          },
          recentContributions: rows
            .slice()
            .reverse()
            .slice(0, 10)
            .map(({ row, runningBalance }) => contributionDto(row, runningBalance)),
          annualGoal: annual
            ? {
                id: annual.id,
                title: annual.title,
                planYear: annual.planYear,
                category: annual.category,
                deadline: annual.deadline,
              }
            : null,
        });
      }
      if (method === 'DELETE') {
        if (rows.length > 0) return apiError(409, 'SAVINGS_GOAL_HAS_CONTRIBUTIONS');
        savingsGoals.splice(savingsGoals.indexOf(goal), 1);
        return new Response(null, { status: 204 });
      }
    }

    if ((match = /^\/savings-contributions\/([^/]+)$/.exec(path)) && method === 'DELETE') {
      const index = contributions.findIndex((row) => row.id === match?.[1]);
      if (index < 0) return apiError(404, 'NOT_FOUND');
      contributions.splice(index, 1);
      return new Response(null, { status: 204 });
    }

    return new Response(null, { status: 200 });
  }

  const fetchImpl = async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const url = new URL(String(input), 'http://localhost');
    const path = url.pathname.replace(/^\/api\/v1/, '');
    const method = (init?.method ?? 'GET').toUpperCase();
    const body =
      typeof init?.body === 'string'
        ? (JSON.parse(init.body) as Record<string, unknown>)
        : undefined;
    requests.push({ method, path: `${path}${url.search}`, body });
    return route(method, path, url.searchParams, body ?? {});
  };

  return { fetch: fetchImpl, requests, accounts, annualGoals, savingsGoals, contributions };
}
