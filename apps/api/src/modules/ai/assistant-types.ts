import type { MiloMood, UiPayload } from '@finmate/contracts';
import type { AnswerIssueCode } from '../../domain/assistant/answer-verifier';
import type { AssistantDomain } from '../../domain/assistant/vn-intent-router';
import type { LlmProviderName, LlmRouting } from './llm/types';
import type { ToolProposalDraft } from './tools/types';

export type AssistantProvider = LlmProviderName;

/** LLM calls and tokens one assistant turn used (free tiers: tokens are the cost to watch). */
export interface AssistantUsage {
  llmCalls: number;
  promptTokens: number;
  completionTokens: number;
  /** Cloudflare calls only: an estimate from the price list, not the billed number. */
  estimatedNeurons?: number;
}

/**
 * The answer check's verdict: `passed` first time, `corrected` after one retry, `replaced`
 * when deterministic text was shown instead. `issues` lists every problem found on the way.
 */
export interface AnswerVerification {
  status: 'passed' | 'corrected' | 'replaced';
  issues: AnswerIssueCode[];
}

/** Which step chose the turn's domains (and so its tools). */
export type RouterSource = 'keyword' | 'history_carryover' | 'llm_classifier' | 'fallback_general';

/** Where one turn's time went (ms) and what the runtime saved. Numbers and codes, safe to log. */
export interface TurnSpans {
  routerSource: RouterSource;
  routerMs: number;
  historyMs: number;
  memoryMs: number;
  llmMs: number;
  /** Wall-clock: tools that ran together count once. */
  toolMs: number;
  verifierMs: number;
  totalMs: number;
  parallelToolBatches: number;
  dedupedToolCalls: number;
  abortedBy: 'client' | 'turn_timeout' | null;
}

export function newTurnSpans(): TurnSpans {
  return {
    routerSource: 'keyword',
    routerMs: 0,
    historyMs: 0,
    memoryMs: 0,
    llmMs: 0,
    toolMs: 0,
    verifierMs: 0,
    totalMs: 0,
    parallelToolBatches: 0,
    dedupedToolCalls: 0,
    abortedBy: null,
  };
}

/** Final assistant result produced by the LLM agent loop or the deterministic rules fallback. */
export interface AssistantOutcome {
  text: string;
  mood: MiloMood;
  provider: AssistantProvider;
  model: string | null;
  toolsUsed: string[];
  iterations: number;
  /** All structured payloads emitted by tools during this assistant turn, in order. */
  uiPayloads?: UiPayload[];
  /** Set only for L2 propose_transaction: persisted by the orchestrator as a PENDING proposal. */
  proposal?: ToolProposalDraft;
  /** L2 propose_transactions: one PENDING proposal per item, in order. */
  proposals?: ToolProposalDraft[];
  /** The routed domains, which a follow-up message inherits. */
  domains?: AssistantDomain[];
  /** Set when an LLM took part in the turn. */
  usage?: AssistantUsage;
  /** Providers the whole turn went through. */
  routing?: LlmRouting;
  /** Set when an LLM wrote the final answer (not for proposals or deterministic text). */
  verification?: AnswerVerification;
}

export type AssistantLoopEvent =
  | { type: 'status'; message: string }
  | { type: 'answer'; outcome: AssistantOutcome }
  /**
   * No usable LLM answer (every provider failed, or the answer failed the check with no tool
   * text to show instead): the caller runs the rules fallback. Carries what the LLM used.
   */
  | {
      type: 'fallback';
      domains?: AssistantDomain[];
      usage?: AssistantUsage;
      routing?: LlmRouting;
      verification?: AnswerVerification;
    };
