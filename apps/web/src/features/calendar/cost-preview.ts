import type { EventCostLine } from './types';

export interface EventCostTotals {
  estimated: number;
  actual: number;
  /** estimated − actual; negative when spending already exceeds the plan. */
  remaining: number;
}

/**
 * Event cost totals once one more planned line is added, computed like EventDetailPage and the
 * server (toDetail in apps/api/src/modules/events/events.service.ts: variance = estimated − actual):
 * Σ planned amounts vs Σ actual amounts (linked spending net of refunds). Whole VND.
 */
export function eventCostsAfterAdding(
  lines: ReadonlyArray<Pick<EventCostLine, 'plannedAmount' | 'actualAmount'>>,
  plannedAmount: number,
): EventCostTotals {
  const estimated = lines.reduce((sum, line) => sum + line.plannedAmount, 0) + plannedAmount;
  const actual = lines.reduce((sum, line) => sum + line.actualAmount, 0);
  return { estimated, actual, remaining: estimated - actual };
}
