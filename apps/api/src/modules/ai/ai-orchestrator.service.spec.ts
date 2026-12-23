import { describe, expect, it } from 'vitest';
import { stripNul } from './ai-orchestrator.service';

describe('stripNul', () => {
  it('removes U+0000 from every string of an assistant outcome, keeping its shape', () => {
    const date = new Date('2026-12-23T00:00:00.000Z');
    const outcome = {
      text: 'Tuần này bạn chi 55.000đ\u0000.',
      toolsUsed: ['get_spending_summary\u0000'],
      iterations: 2,
      model: null,
      uiPayloads: [{ summary_card: { title: 'Chi tiêu\u0000 23/12/2026', transactionCount: 2 } }],
      proposals: [{ summaryVi: 'Chi 20.000đ — Ăn\u0000 sáng', payload: { amount: '20000.00' } }],
      at: date,
    };

    expect(stripNul(outcome)).toEqual({
      text: 'Tuần này bạn chi 55.000đ.',
      toolsUsed: ['get_spending_summary'],
      iterations: 2,
      model: null,
      uiPayloads: [{ summary_card: { title: 'Chi tiêu 23/12/2026', transactionCount: 2 } }],
      proposals: [{ summaryVi: 'Chi 20.000đ — Ăn sáng', payload: { amount: '20000.00' } }],
      at: date,
    });
    expect(stripNul(outcome).at).toBe(date);
  });
});
