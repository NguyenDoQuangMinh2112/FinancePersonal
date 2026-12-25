import { describe, expect, it, vi } from 'vitest';
import { AiController } from '../ai/ai.controller';
import { BudgetsController } from '../budgets/budgets.controller';
import { EventsController } from '../events/events.controller';
import { ReportsController } from '../reporting/reports.controller';
import { ShoppingController } from '../shopping/shopping.controller';
import { AI_RATE_LIMIT_MESSAGE } from './ai-rate-limit';
import { RateLimitService } from './rate-limit.service';

const LIMIT = 7;
const ID = '3f1f7f5e-6f0a-4c55-9d53-0a4b8d3f9a11';

describe('AI rate limit', () => {
  it('counts chat and the four other AI endpoints against one budget per user', async () => {
    const limits = new RateLimitService() as never;
    const config = {
      get: (key: string) => ({ AI_RATE_LIMIT_MAX: LIMIT, AI_RATE_LIMIT_WINDOW_MINUTES: 15 })[key],
    } as never;
    const unused = {} as never;
    const answer = vi.fn(async () => ({}));
    const chat = new AiController(
      {
        handleMessage: async function* () {
          yield { event: 'done', data: await answer() };
        },
      } as never,
      unused,
      unused,
      unused,
      limits,
      config,
    );
    const reports = new ReportsController(
      unused,
      unused,
      { monthly: answer } as never,
      limits,
      config,
    );
    const budgets = new BudgetsController(unused, { suggest: answer } as never, limits, config);
    const shopping = new ShoppingController(unused, { evaluate: answer } as never, limits, config);
    const events = new EventsController(unused, { planHoliday: answer } as never, limits, config);

    const req = { headers: {} } as never;
    const res = { setHeader: vi.fn(), on: vi.fn(), end: vi.fn(), write: vi.fn() } as never;
    const holiday = { holidayKey: 'tet-nguyen-dan', title: 'Tết', date: '2027-02-06' };
    const endpoints = (userId: string): Array<() => Promise<unknown>> => {
      const user = { userId } as never;
      return [
        () => chat.chatStream(user, { message: 'xin chào' }, req, res),
        () => reports.aiMonthlyInsights(user, {}, req),
        () => budgets.aiSuggestBudget(user, {}, req),
        () => shopping.evaluate(user, ID, req),
        () => events.planHoliday(user, holiday, req),
      ];
    };

    const mine = endpoints('user-1');
    for (let hit = 0; hit < LIMIT; hit += 1) await mine[hit % mine.length]!();
    expect(answer).toHaveBeenCalledTimes(LIMIT);

    for (const call of mine) {
      await expect(call()).rejects.toMatchObject({ status: 429, message: AI_RATE_LIMIT_MESSAGE });
    }
    expect(answer).toHaveBeenCalledTimes(LIMIT);

    // Another user has their own budget.
    for (const call of endpoints('user-2')) await call();
    expect(answer).toHaveBeenCalledTimes(LIMIT + mine.length);
  });
});
