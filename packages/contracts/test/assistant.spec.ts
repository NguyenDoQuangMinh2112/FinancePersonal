import { describe, expect, it } from 'vitest';
import {
  AGENT_CAPTURE_STATUSES,
  AGENT_DRAFT_TYPES,
  AGENT_INPUT_TYPES,
  AGENT_MAX_INPUT_CHARS,
  agentCaptureInputSchema,
  agentDraftItemUpdateSchema,
  agentParseResultSchema,
} from '../src/assistant';

describe('assistant enums', () => {
  it('exposes the capture input types, statuses and draft types', () => {
    expect(AGENT_INPUT_TYPES).toEqual(['TEXT', 'VOICE']);
    expect(AGENT_CAPTURE_STATUSES).toEqual(['PENDING', 'CONFIRMED', 'DISCARDED', 'EXPIRED']);
    expect(AGENT_DRAFT_TYPES).toEqual(['INCOME', 'EXPENSE']);
  });
});

describe('agentCaptureInputSchema', () => {
  it('trims text and defaults inputType to TEXT', () => {
    expect(agentCaptureInputSchema.parse({ text: '  ăn phở 45k  ' })).toEqual({
      text: 'ăn phở 45k',
      inputType: 'TEXT',
    });
  });

  it('accepts VOICE input from a browser transcript', () => {
    expect(
      agentCaptureInputSchema.parse({ text: 'cà phê 30 nghìn', inputType: 'VOICE' }).inputType,
    ).toBe('VOICE');
  });

  it('rejects empty, whitespace-only and over-long input', () => {
    expect(agentCaptureInputSchema.safeParse({ text: '' }).success).toBe(false);
    expect(agentCaptureInputSchema.safeParse({ text: '   ' }).success).toBe(false);
    expect(
      agentCaptureInputSchema.safeParse({ text: 'a'.repeat(AGENT_MAX_INPUT_CHARS + 1) }).success,
    ).toBe(false);
  });
});

describe('agentDraftItemUpdateSchema', () => {
  it('accepts partial edits including clearing category/account', () => {
    expect(agentDraftItemUpdateSchema.parse({ amount: '45000.00' })).toEqual({
      amount: '45000.00',
    });
    expect(agentDraftItemUpdateSchema.parse({ categoryId: null, accountId: null })).toEqual({
      categoryId: null,
      accountId: null,
    });
  });

  it('rejects an empty edit, negative money and malformed dates', () => {
    expect(agentDraftItemUpdateSchema.safeParse({}).success).toBe(false);
    expect(agentDraftItemUpdateSchema.safeParse({ amount: '-1000.00' }).success).toBe(false);
    expect(agentDraftItemUpdateSchema.safeParse({ amount: '1000' }).success).toBe(false);
    expect(agentDraftItemUpdateSchema.safeParse({ transactionDate: '18-12-2026' }).success).toBe(
      false,
    );
    expect(agentDraftItemUpdateSchema.safeParse({ categoryId: 'not-a-uuid' }).success).toBe(false);
  });
});

describe('agentParseResultSchema', () => {
  const draft = {
    type: 'EXPENSE',
    amount: '45000.00',
    transactionDate: '2026-12-18',
    description: 'Ăn phở',
    categoryNameSuggestion: 'Food',
    accountNameSuggestion: 'Tiền mặt',
    confidence: 0.92,
    needsReview: false,
    warnings: [],
  };

  it('accepts a valid parse result with drafts and a clarification message', () => {
    expect(agentParseResultSchema.parse({ drafts: [draft], message: null }).drafts).toHaveLength(1);
    expect(agentParseResultSchema.parse({ drafts: [], message: 'Chưa nhận ra khoản nào.' })).toEqual(
      { drafts: [], message: 'Chưa nhận ra khoản nào.' },
    );
  });

  it('rejects invalid structured provider output', () => {
    expect(
      agentParseResultSchema.safeParse({ drafts: [{ ...draft, amount: '45k' }], message: null })
        .success,
    ).toBe(false);
    expect(
      agentParseResultSchema.safeParse({ drafts: [{ ...draft, confidence: 1.5 }], message: null })
        .success,
    ).toBe(false);
    expect(
      agentParseResultSchema.safeParse({ drafts: [{ ...draft, type: 'TRANSFER' }], message: null })
        .success,
    ).toBe(false);
  });
});
