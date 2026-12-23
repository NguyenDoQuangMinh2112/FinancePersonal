import { describe, expect, it } from 'vitest';
import { eventCostsAfterAdding } from './cost-preview';

describe('eventCostsAfterAdding', () => {
  it('adds the new planned amount to the estimate and keeps the actual spending', () => {
    const lines = [
      { plannedAmount: 1_200_000, actualAmount: 1_100_000 },
      { plannedAmount: 3_000_000, actualAmount: 0 },
    ];
    expect(eventCostsAfterAdding(lines, 550_000)).toEqual({
      estimated: 4_750_000,
      actual: 1_100_000,
      remaining: 3_650_000,
    });
  });

  it('reports a negative remaining amount when spending is already over the plan', () => {
    expect(
      eventCostsAfterAdding([{ plannedAmount: 500_000, actualAmount: 900_000 }], 100_000),
    ).toEqual({ estimated: 600_000, actual: 900_000, remaining: -300_000 });
  });

  it('works for an event without cost lines', () => {
    expect(eventCostsAfterAdding([], 2_000_000)).toEqual({
      estimated: 2_000_000,
      actual: 0,
      remaining: 2_000_000,
    });
  });
});
