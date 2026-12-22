import { describe, expect, it } from 'vitest';
import {
  AiMessageDtoSchema,
  ChartDataSchema,
  SseEventSchema,
  SummaryCardSchema,
  UiPayloadSchema,
} from '../src/ai';

const PROPOSAL_ID = '22222222-2222-4222-8222-222222222222';
const CONVERSATION_ID = '11111111-1111-4111-8111-111111111111';

describe('AI chat contracts', () => {
  it('accepts a ui_payload SSE event with a summary card and chart data', () => {
    const parsed = SseEventSchema.parse({
      event: 'ui_payload',
      data: {
        summary_card: {
          title: 'Chi tiêu hôm nay',
          fromDate: '2026-12-21',
          toDate: '2026-12-21',
          totalExpense: '450000.00',
          totalIncome: '0.00',
          net: '-450000.00',
          transactionCount: 2,
          budgetProgress: {
            planned: '5000000.00',
            actual: '450000.00',
            remaining: '4550000.00',
            utilizationPercent: '9.0',
            status: 'OK',
          },
        },
        chart_data: {
          type: 'pie',
          title: 'Chi tiêu theo danh mục',
          data: [{ label: 'Food', value: 450000, color: '#72CDB1' }],
        },
      },
    });
    expect(parsed.event).toBe('ui_payload');
  });

  it('rejects a chart payload with an unsupported chart type or non-numeric value', () => {
    expect(
      ChartDataSchema.safeParse({ type: 'line', title: 'x', data: [] }).success,
    ).toBe(false);
    expect(
      ChartDataSchema.safeParse({
        type: 'bar',
        title: 'x',
        data: [{ label: 'A', value: '450000' }],
      }).success,
    ).toBe(false);
  });

  it('rejects budget progress with an unknown status and empty summary cards', () => {
    expect(SummaryCardSchema.safeParse({ title: 'x' }).success).toBe(false);
    expect(
      UiPayloadSchema.safeParse({
        summary_card: {
          title: 'x',
          fromDate: '2026-12-01',
          toDate: '2026-12-21',
          budgetProgress: {
            planned: '1.00',
            actual: '1.00',
            remaining: '0.00',
            utilizationPercent: '100.0',
            status: 'BROKEN',
          },
        },
      }).success,
    ).toBe(false);
  });

  it('keeps proposalId on assistant messages optional and nullable', () => {
    expect(
      AiMessageDtoSchema.parse({
        id: '33333333-3333-4333-8333-333333333333',
        role: 'assistant',
        content: 'Xong',
        miloMood: 'saving',
        createdAt: '2026-12-21T10:00:00.000Z',
      }).proposalId,
    ).toBeUndefined();
    expect(
      AiMessageDtoSchema.parse({
        id: '33333333-3333-4333-8333-333333333333',
        role: 'assistant',
        content: 'Xong',
        miloMood: 'saving',
        proposalId: PROPOSAL_ID,
        createdAt: '2026-12-21T10:00:00.000Z',
      }).proposalId,
    ).toBe(PROPOSAL_ID);
  });

  it('defaults uiPayloads to an empty array and accepts stored summary card + chart payloads', () => {
    const base = {
      id: '33333333-3333-4333-8333-333333333333',
      role: 'assistant' as const,
      content: 'Tổng chi tiêu tuần này',
      miloMood: 'warning' as const,
      createdAt: '2026-12-22T10:00:00.000Z',
    };
    expect(AiMessageDtoSchema.parse(base).uiPayloads).toEqual([]);

    const payload = {
      summary_card: {
        title: 'Chi tiêu 21/12/2026 – 22/12/2026',
        fromDate: '2026-12-21',
        toDate: '2026-12-22',
        totalExpense: '500000.00',
        totalIncome: '0.00',
        net: '-500000.00',
        transactionCount: 2,
      },
      chart_data: {
        type: 'pie' as const,
        title: 'Chi tiêu theo danh mục',
        data: [{ label: 'Transportation', value: 500000 }],
      },
    };
    expect(
      AiMessageDtoSchema.parse({ ...base, uiPayloads: [payload] }).uiPayloads,
    ).toEqual([payload]);
  });

  it('parses proposal SSE events and done events', () => {
    expect(
      SseEventSchema.parse({
        event: 'proposal',
        data: {
          proposalId: PROPOSAL_ID,
          actionType: 'create_transaction',
          summaryVi: 'Chi 30.000đ — Cà phê (2026-12-21)',
          payload: { amount: '30000' },
          expiresAt: '2026-12-21T10:15:00.000Z',
        },
      }).event,
    ).toBe('proposal');
    expect(
      SseEventSchema.parse({ event: 'done', data: { conversationId: CONVERSATION_ID } }).event,
    ).toBe('done');
  });
});
