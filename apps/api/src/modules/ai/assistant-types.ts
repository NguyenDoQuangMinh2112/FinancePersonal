import type { MiloMood, UiPayload } from '@finmate/contracts';
import type { AnswerIssueCode } from '../../domain/assistant/answer-verifier';
import type { ToolProposalDraft } from './tools/types';

export type AssistantProvider = 'groq' | 'gemini' | 'openrouter' | 'rules';

/** LLM calls and tokens one assistant turn used (free tiers: tokens are the cost to watch). */
export interface AssistantUsage {
  llmCalls: number;
  inputTokens: number;
  outputTokens: number;
}

/**
 * The answer check's verdict: `passed` first time, `corrected` after one retry, `replaced`
 * when deterministic text was shown instead. `issues` lists every problem found on the way.
 */
export interface AnswerVerification {
  status: 'passed' | 'corrected' | 'replaced';
  issues: AnswerIssueCode[];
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
  /** Set when an LLM took part in the turn. */
  usage?: AssistantUsage;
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
  | { type: 'fallback'; usage?: AssistantUsage; verification?: AnswerVerification };
