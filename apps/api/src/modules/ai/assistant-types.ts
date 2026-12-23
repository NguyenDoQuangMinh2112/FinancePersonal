import type { MiloMood, UiPayload } from '@finmate/contracts';
import type { ToolProposalDraft } from './tools/types';

export type AssistantProvider = 'groq' | 'gemini' | 'openrouter' | 'rules';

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
}

export type AssistantLoopEvent =
  | { type: 'status'; message: string }
  | { type: 'answer'; outcome: AssistantOutcome }
  /** Every LLM provider failed before a usable answer; caller must run the rules fallback. */
  | { type: 'fallback' };
