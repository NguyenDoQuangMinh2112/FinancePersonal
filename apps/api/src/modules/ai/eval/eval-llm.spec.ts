import { describe, expect, it, vi } from 'vitest';
import { routeVnIntent } from '../../../domain/assistant/vn-intent-router';
import type { LlmGenerateOutcome, LlmRouting } from '../llm/types';
import { createMockRegistry, EVAL_CASES, runLane } from './eval-llm';

const routing = (fallbackReason: string | null): LlmRouting => ({
  fallbackChain: ['cloudflare'],
  skippedProviders: [],
  fallbackReason,
});
const answer = (text: string, tool?: string): LlmGenerateOutcome => ({
  provider: 'cloudflare',
  model: 'm',
  turn: {
    text,
    toolCalls: tool ? [{ id: '1', name: tool, argumentsRaw: '{}' }] : [],
    usage: { promptTokens: 100, completionTokens: 10 },
  },
  routing: routing(null),
  estimatedNeurons: 1.5,
});
const failed = (reason: string): LlmGenerateOutcome => ({
  provider: 'rules',
  model: null,
  turn: null,
  routing: routing(reason),
});

describe('eval:llm', () => {
  const routed = EVAL_CASES.map((item) => ({
    ...item,
    route: routeVnIntent(item.message, item.previousDomains),
  }));
  const isAmbiguous = ({ route, tools }: (typeof routed)[number]) =>
    route.domains.includes('general') && tools.length > 0;

  it.each(routed.filter((item) => !isAmbiguous(item)))(
    'is winnable: the router offers the expected tool for "$message"',
    ({ route, tools }) => {
      const offered = createMockRegistry()
        .selectByName(route.toolNames)
        .map((tool) => tool.name);
      expect(offered).toEqual(expect.arrayContaining(tools.slice(0, 1)));
    },
  );

  it('has five follow-ups and five questions only the classifier can place', () => {
    expect(EVAL_CASES.filter((item) => item.history)).toHaveLength(5);
    const ambiguous = routed.filter(isAmbiguous);
    expect(ambiguous).toHaveLength(5);
    const known = new Set(
      createMockRegistry()
        .list()
        .map((tool) => tool.name),
    );
    expect(ambiguous.flatMap(({ tools }) => tools).filter((tool) => !known.has(tool))).toEqual([]);
  });

  it('scores tools, first-time verification, tokens and errors', async () => {
    const outcomes = [
      // Right tool, right figure, after one 429.
      failed('rate_limited'),
      answer('', 'get_account_balances'),
      answer('Tổng số dư là 12.500.000đ.'),
      // Right tool, invented figure, fixed on the retry.
      answer('', 'get_account_balances'),
      answer('Tổng số dư là 99.000.000đ.'),
      answer('Tổng số dư là 12.500.000đ.'),
      // No tool, and nothing left to answer with.
      answer('Mình chưa rõ ý bạn.'),
      failed('key_rejected'),
    ];
    const generate = vi.fn(async () => outcomes.shift()!);
    const question = EVAL_CASES[0]!;

    const report = await runLane({ generate }, Array(6).fill(question), 0);

    // The refused key ends the lane: the last three questions are never asked.
    expect(generate).toHaveBeenCalledTimes(8);
    expect(report).toMatchObject({
      cases: 6,
      unanswered: 3,
      correctTools: 2,
      verified: 3,
      verifiedFirstTime: 2,
      entityBound: 3,
      routerSources: { keyword: 3 },
      promptTokens: 600,
      completionTokens: 60,
      estimatedNeurons: 9,
      errors: { rate_limited: 1, key_rejected: 1 },
      mistakes: [`${question.message} -> (không gọi công cụ)`],
    });
  });
});
