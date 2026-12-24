import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { AppEnv } from '../../../config/env';
import { callGemini, GEMINI_DEFAULT_MODEL } from './gemini.provider';
import { callGroq } from './groq.provider';
import { TransientLlmError } from './llm-errors';
import { callOpenRouter, OPENROUTER_DEFAULT_MODEL } from './openrouter.provider';
import type {
  LlmChatProviderName,
  LlmChatRequest,
  LlmGenerateOutcome,
  LlmProviderName,
  LlmTurnResult,
} from './types';

const RETRY_DELAY_MS = 300;

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function isTransient(error: unknown): boolean {
  return error instanceof TransientLlmError || (error as Error)?.name === 'AbortError';
}

/**
 * Free-First LLM chain per turn: Groq (gpt-oss-120b) -> Gemini (Flash-Lite, GEMINI_MODEL) ->
 * OpenRouter (free-tier model, configurable) -> caller runs the deterministic
 * rules fallback. `MILO_LLM_PROVIDER` can force a single provider for
 * demos/tests. A transient failure (429/5xx/timeout) gets one retry before the
 * provider is skipped; non-transient failures (bad shape, 404 model removed)
 * are skipped immediately. Never logs user text, tool args/results, PII, or API keys.
 */
@Injectable()
export class LlmGatewayService {
  private readonly logger = new Logger(LlmGatewayService.name);
  private readonly groqApiKey?: string;
  private readonly geminiApiKey?: string;
  private readonly openRouterApiKey?: string;
  private readonly groqModel: string;
  private readonly geminiModel: string;
  private readonly openRouterModel: string;
  private readonly provider: AppEnv['MILO_LLM_PROVIDER'];
  private readonly timeoutMs: number;

  constructor(config: ConfigService<AppEnv, true>) {
    this.groqApiKey = config.get('GROQ_CLOUD_API_KEY', { infer: true });
    this.geminiApiKey = config.get('GEMINI_API_KEY', { infer: true });
    this.openRouterApiKey =
      config.get('OPENROUTER_API_KEY', { infer: true }) ??
      config.get('OPEN_ROUTER', { infer: true });
    this.groqModel = config.get('GROQ_MODEL', { infer: true });
    this.geminiModel = config.get('GEMINI_MODEL', { infer: true }) ?? GEMINI_DEFAULT_MODEL;
    this.openRouterModel =
      config.get('OPENROUTER_MODEL', { infer: true }) ?? OPENROUTER_DEFAULT_MODEL;
    this.provider = config.get('MILO_LLM_PROVIDER', { infer: true });
    this.timeoutMs = config.get('MILO_LLM_TIMEOUT_MS', { infer: true });
  }

  async generate(request: LlmChatRequest, requestId: string): Promise<LlmGenerateOutcome> {
    const startedAt = Date.now();
    const fallbackReasons: string[] = [];
    const allow = (name: LlmChatProviderName) => this.provider === 'auto' || this.provider === name;

    if (this.groqApiKey && allow('groq')) {
      const turn = await this.tryProvider('groq', this.groqModel, fallbackReasons, (signal) =>
        callGroq(this.groqApiKey as string, this.groqModel, request, signal),
      );
      if (turn) {
        return this.resolved('groq', this.groqModel, turn, requestId, startedAt, fallbackReasons);
      }
    }

    if (this.geminiApiKey && allow('gemini')) {
      const turn = await this.tryProvider('gemini', this.geminiModel, fallbackReasons, (signal) =>
        callGemini(this.geminiApiKey as string, this.geminiModel, request, signal),
      );
      if (turn) {
        return this.resolved(
          'gemini',
          this.geminiModel,
          turn,
          requestId,
          startedAt,
          fallbackReasons,
        );
      }
    }

    if (this.openRouterApiKey && allow('openrouter')) {
      const turn = await this.tryProvider(
        'openrouter',
        this.openRouterModel,
        fallbackReasons,
        (signal) =>
          callOpenRouter(this.openRouterApiKey as string, this.openRouterModel, request, signal),
      );
      if (turn) {
        return this.resolved(
          'openrouter',
          this.openRouterModel,
          turn,
          requestId,
          startedAt,
          fallbackReasons,
        );
      }
    }

    return this.resolved('rules', null, null, requestId, startedAt, fallbackReasons);
  }

  private resolved(
    provider: LlmProviderName,
    model: string | null,
    turn: LlmTurnResult | null,
    requestId: string,
    startedAt: number,
    fallbackReasons: string[],
  ): LlmGenerateOutcome {
    // Structured, PII-free: never log the API key, the user's message, tool args, or tool data.
    this.logger.log(
      JSON.stringify({
        requestId,
        provider,
        model,
        toolCalls: turn ? turn.toolCalls.map((call) => call.name) : [],
        hasFinalText: Boolean(turn?.text.trim()),
        inputTokens: turn?.usage?.inputTokens ?? null,
        outputTokens: turn?.usage?.outputTokens ?? null,
        latencyMs: Date.now() - startedAt,
        fallbackReason: fallbackReasons.length ? fallbackReasons.join('; ') : null,
      }),
    );
    return { provider, model, turn };
  }

  private async tryProvider(
    name: LlmChatProviderName,
    model: string,
    fallbackReasons: string[],
    call: (signal: AbortSignal) => Promise<LlmTurnResult>,
  ): Promise<LlmTurnResult | null> {
    for (let attempt = 0; attempt < 2; attempt += 1) {
      try {
        return await this.withTimeout(call);
      } catch (error) {
        if (attempt === 0 && isTransient(error)) {
          await sleep(RETRY_DELAY_MS);
          continue;
        }
        fallbackReasons.push(`${name}(${model}): ${(error as Error).message}`);
        return null;
      }
    }
    return null;
  }

  private async withTimeout(
    call: (signal: AbortSignal) => Promise<LlmTurnResult>,
  ): Promise<LlmTurnResult> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.timeoutMs);
    try {
      return await call(controller.signal);
    } finally {
      clearTimeout(timer);
    }
  }
}
