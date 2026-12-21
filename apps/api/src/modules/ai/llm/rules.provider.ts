import { parseVnExpense } from '../../../domain/assistant/vn-expense-parser';
import type { InterpretResult } from './types';

/** Zero-cost, zero-network fallback — never throws, so the gateway chain always terminates. */
export function callRules(userText: string, now: Date): InterpretResult {
  return parseVnExpense(userText, { now });
}
