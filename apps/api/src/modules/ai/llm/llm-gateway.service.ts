import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { AppEnv } from '../../../config/env';
import { callGemini, GEMINI_MODEL } from './gemini.provider';
import { callGroq } from './groq.provider';
import { TransientLlmError } from './llm-errors';
import { callRules } from './rules.provider';
import {
  buildInterpretPrompt,
  type InterpretContext,
  type InterpretResult,
  type LlmProviderName,
} from './types';

export interface InterpretOutcome {
  result: InterpretResult;
  provider: LlmProviderName;
}

const RETRY_DELAY_MS = 300;

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function isTransient(error: unknown): boolean {
  return error instanceof TransientLlmError || (error as Error)?.name === 'AbortError';
}

/**
 * Groq -> Gemini -> Groq (fast model) -> deterministic rules fallback
 * (docs: finmate_ai_agent_architecture_v2_0.md §8). `MILO_LLM_PROVIDER` can force a
 * single step (cost control / demos); "auto" is the normal cascade. A transient
 * failure (429/5xx/timeout) gets one retry before the provider is skipped; a
 * non-transient one (bad JSON/shape, or a model pulled from the free tier -> 404)
 * is skipped immediately. `rules` never throws, so the chain always terminates.
 */
@Injectable()
export class LlmGatewayService {
  private readonly logger = new Logger(LlmGatewayService.name);
  private readonly groqApiKey?: string;
  private readonly geminiApiKey?: string;
  private readonly groqModel: string;
  private readonly groqFastModel: string;
  private readonly provider: AppEnv['MILO_LLM_PROVIDER'];
  private readonly timeoutMs: number;

  constructor(config: ConfigService<AppEnv, true>) {
    this.groqApiKey = config.get('GROQ_CLOUD_API_KEY', { infer: true });
    this.geminiApiKey = config.get('GEMINI_API_KEY', { infer: true });
    this.groqModel = config.get('GROQ_MODEL', { infer: true });
    this.groqFastModel = config.get('GROQ_FAST_MODEL', { infer: true });
    this.provider = config.get('MILO_LLM_PROVIDER', { infer: true });
    this.timeoutMs = config.get('MILO_LLM_TIMEOUT_MS', { infer: true });
  }

  async interpret(
    userText: string,
    context: InterpretContext,
    now: Date,
    requestId: string,
  ): Promise<InterpretOutcome> {
    const startedAt = Date.now();
    const prompt = buildInterpretPrompt(userText, context);
    const fallbackReasons: string[] = [];
    const allow = (name: Exclude<LlmProviderName, 'rules'>) =>
      this.provider === 'auto' || this.provider === name;

    if (this.groqApiKey && allow('groq')) {
      const result = await this.tryProvider('groq', fallbackReasons, () =>
        this.withTimeout((signal) =>
          callGroq(this.groqApiKey as string, this.groqModel, prompt, signal),
        ),
      );
      if (result) {
        return this.resolved(
          'groq',
          this.groqModel,
          result,
          requestId,
          startedAt,
          fallbackReasons,
        );
      }
    }

    if (this.geminiApiKey && allow('gemini')) {
      const result = await this.tryProvider('gemini', fallbackReasons, () =>
        this.withTimeout((signal) => callGemini(this.geminiApiKey as string, prompt, signal)),
      );
      if (result) {
        return this.resolved('gemini', GEMINI_MODEL, result, requestId, startedAt, fallbackReasons);
      }
    }

    if (this.groqApiKey && allow('groq')) {
      const result = await this.tryProvider('groq', fallbackReasons, () =>
        this.withTimeout((signal) =>
          callGroq(this.groqApiKey as string, this.groqFastModel, prompt, signal),
        ),
      );
      if (result) {
        return this.resolved(
          'groq',
          this.groqFastModel,
          result,
          requestId,
          startedAt,
          fallbackReasons,
        );
      }
    }

    return this.resolved(
      'rules',
      null,
      callRules(userText, now),
      requestId,
      startedAt,
      fallbackReasons,
    );
  }

  private resolved(
    provider: LlmProviderName,
    model: string | null,
    result: InterpretResult,
    requestId: string,
    startedAt: number,
    fallbackReasons: string[],
  ): InterpretOutcome {
    // Structured, PII-free: never log the API key, the user's message, or a full statement.
    this.logger.log(
      JSON.stringify({
        requestId,
        provider,
        model,
        intent: result.isTransaction ? 'record_transaction' : 'chitchat',
        latencyMs: Date.now() - startedAt,
        fallbackReason: fallbackReasons.length ? fallbackReasons.join('; ') : null,
      }),
    );
    return { result, provider };
  }

  private async tryProvider(
    name: Exclude<LlmProviderName, 'rules'>,
    fallbackReasons: string[],
    call: () => Promise<InterpretResult>,
  ): Promise<InterpretResult | null> {
    for (let attempt = 0; attempt < 2; attempt += 1) {
      try {
        return await call();
      } catch (error) {
        if (attempt === 0 && isTransient(error)) {
          await sleep(RETRY_DELAY_MS);
          continue;
        }
        fallbackReasons.push(`${name}: ${(error as Error).message}`);
        return null;
      }
    }
    return null;
  }

  private async withTimeout(
    call: (signal: AbortSignal) => Promise<InterpretResult>,
  ): Promise<InterpretResult> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.timeoutMs);
    try {
      return await call(controller.signal);
    } finally {
      clearTimeout(timer);
    }
  }
}
