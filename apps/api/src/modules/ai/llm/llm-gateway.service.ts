import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { AppEnv } from '../../../config/env';
import { ProviderCircuitBreaker } from './circuit-breaker';
import {
  callCloudflare,
  CLOUDFLARE_DEFAULT_CHAT_MODEL,
  estimateNeurons,
} from './cloudflare.provider';
import { callGemini, GEMINI_DEFAULT_MODEL } from './gemini.provider';
import { callGroq } from './groq.provider';
import type { LlmFailureReason } from './llm-errors';
import { callMistral, MISTRAL_DEFAULT_MODEL } from './mistral.provider';
import { callOpenRouter, OPENROUTER_DEFAULT_MODEL } from './openrouter.provider';
import { callRequesty, REQUESTY_DEFAULT_MODEL } from './requesty.provider';
import {
  LLM_PROVIDER_NAMES,
  type LlmChatProviderName,
  type LlmChatRequest,
  type LlmFeature,
  type LlmGenerateOutcome,
  type LlmProviderName,
  type LlmTurnResult,
} from './types';

const RETRY_DELAY_MS = 300;

/** Nice to have, never worth the 429 that would cost the user's next message its provider. */
const OPTIONAL_FEATURES: ReadonlySet<LlmFeature> = new Set([
  'intent_classify',
  'conversation_title',
]);
/** Less than this left in a provider's minute window does not cover a prompt and its completion. */
const LOW_TOKENS = 3_000;
const TOKEN_WINDOW_MS = 60_000;

/** Requesty keeps requests for 30 days, so chat (balances, spending) uses it only when configured. */
const DEFAULT_ORDER: readonly LlmProviderName[] = LLM_PROVIDER_NAMES.filter(
  (name) => name !== 'requesty',
);

interface ConfiguredProvider {
  model: string;
  call: (request: LlmChatRequest, signal: AbortSignal) => Promise<LlmTurnResult>;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Free-first LLM chain per call, in LLM_FALLBACK_ORDER (default Groq -> Cloudflare Workers AI ->
 * Mistral -> Gemini -> OpenRouter) -> caller runs the deterministic rules fallback. Providers
 * without a key are left out; `MILO_LLM_PROVIDER` can force a single one. A 5xx or timeout gets
 * one retry; a 429 never does. Failing providers cool down (`ProviderCircuitBreaker`) and are
 * skipped until then. Never logs user text, tool args/results, PII, or API keys.
 */
@Injectable()
export class LlmGatewayService {
  private readonly logger = new Logger(LlmGatewayService.name);
  private readonly breaker = new ProviderCircuitBreaker();
  /** Until when a provider that reported few tokens left is kept for chat (in memory). */
  private readonly lowUntil = new Map<LlmChatProviderName, number>();
  private readonly providers: Partial<Record<LlmChatProviderName, ConfiguredProvider>> = {};
  private readonly order: readonly LlmProviderName[];
  private readonly timeoutMs: number;

  constructor(config: ConfigService<AppEnv, true>) {
    const groqKey = config.get('GROQ_CLOUD_API_KEY', { infer: true });
    if (groqKey) {
      const model = config.get('GROQ_MODEL', { infer: true });
      this.providers.groq = {
        model,
        call: (request, signal) => callGroq(groqKey, model, request, signal),
      };
    }
    const apiToken = config.get('CLOUDFLARE_API_TOKEN', { infer: true });
    const accountId = config.get('CLOUDFLARE_ACCOUNT_ID', { infer: true });
    if (apiToken && accountId) {
      const model =
        config.get('CLOUDFLARE_CHAT_MODEL', { infer: true }) ?? CLOUDFLARE_DEFAULT_CHAT_MODEL;
      this.providers.cloudflare = {
        model,
        call: (request, signal) => callCloudflare({ apiToken, accountId }, model, request, signal),
      };
    }
    const mistralKey = config.get('MISTRAL_API_KEY', { infer: true });
    if (mistralKey) {
      const model = config.get('MISTRAL_MODEL', { infer: true }) ?? MISTRAL_DEFAULT_MODEL;
      this.providers.mistral = {
        model,
        call: (request, signal) => callMistral(mistralKey, model, request, signal),
      };
    }
    const geminiKey = config.get('GEMINI_API_KEY', { infer: true });
    if (geminiKey) {
      const model = config.get('GEMINI_MODEL', { infer: true }) ?? GEMINI_DEFAULT_MODEL;
      this.providers.gemini = {
        model,
        call: (request, signal) => callGemini(geminiKey, model, request, signal),
      };
    }
    const openRouterKey =
      config.get('OPENROUTER_API_KEY', { infer: true }) ??
      config.get('OPEN_ROUTER', { infer: true });
    if (openRouterKey) {
      const model = config.get('OPENROUTER_MODEL', { infer: true }) ?? OPENROUTER_DEFAULT_MODEL;
      this.providers.openrouter = {
        model,
        call: (request, signal) => callOpenRouter(openRouterKey, model, request, signal),
      };
    }
    const requestyKey = config.get('REQUESTY_API_KEY', { infer: true });
    if (requestyKey) {
      const model = config.get('REQUESTY_MODEL', { infer: true }) ?? REQUESTY_DEFAULT_MODEL;
      this.providers.requesty = {
        model,
        call: (request, signal) => callRequesty(requestyKey, model, request, signal),
      };
    }
    const forced = config.get('MILO_LLM_PROVIDER', { infer: true });
    this.order =
      forced === 'auto'
        ? (config.get('LLM_FALLBACK_ORDER', { infer: true }) ?? DEFAULT_ORDER)
        : [forced];
    this.timeoutMs = config.get('MILO_LLM_TIMEOUT_MS', { infer: true });
  }

  /**
   * `preferred` providers are tried before the cascade. They are ignored when the configuration
   * names a single step (a forced provider, or `rules` for no AI calls at all). `signal` stops the
   * running call and the rest of the cascade.
   */
  async generate(
    request: LlmChatRequest,
    requestId: string,
    preferred: readonly LlmChatProviderName[] = [],
    signal?: AbortSignal,
  ): Promise<LlmGenerateOutcome> {
    const order = this.order.length > 1 ? [...new Set([...preferred, ...this.order])] : this.order;
    const startedAt = Date.now();
    const fallbackChain: LlmProviderName[] = [];
    const skippedProviders: LlmChatProviderName[] = [];
    const reasons: string[] = [];
    let outcome: LlmGenerateOutcome = { provider: 'rules', model: null, turn: null };

    for (const name of order) {
      if (name === 'rules') break;
      const provider = this.providers[name];
      if (!provider) continue;
      if (this.breaker.isOpen(name, provider.model)) {
        skippedProviders.push(name);
        reasons.push('cooldown');
        continue;
      }
      if (OPTIONAL_FEATURES.has(request.feature) && (this.lowUntil.get(name) ?? 0) > startedAt) {
        skippedProviders.push(name);
        reasons.push('near_limit');
        continue;
      }
      fallbackChain.push(name);
      const result = await this.tryProvider(name, provider, request, signal);
      if (typeof result === 'string') {
        reasons.push(result);
        if (result === 'aborted') break;
        continue;
      }
      if ((result.remainingTokens ?? Infinity) < LOW_TOKENS) {
        this.lowUntil.set(name, Date.now() + TOKEN_WINDOW_MS);
      } else {
        this.lowUntil.delete(name);
      }
      outcome = { provider: name, model: provider.model, turn: result };
      if (name === 'cloudflare') {
        const estimatedNeurons = estimateNeurons(provider.model, result.usage);
        if (estimatedNeurons !== undefined) outcome.estimatedNeurons = estimatedNeurons;
      }
      break;
    }
    if (!outcome.turn) fallbackChain.push('rules');
    outcome.routing = {
      fallbackChain,
      skippedProviders,
      fallbackReason: reasons.length > 0 ? [...new Set(reasons)].join(',') : null,
    };

    // Structured, PII-free: never log the API key, the user's message, tool args, or tool data.
    this.logger.log(
      JSON.stringify({
        requestId,
        feature: request.feature,
        provider: outcome.provider,
        model: outcome.model,
        toolCalls: outcome.turn?.toolCalls.map((call) => call.name) ?? [],
        hasFinalText: Boolean(outcome.turn?.text.trim()),
        promptTokens: outcome.turn?.usage?.promptTokens ?? null,
        completionTokens: outcome.turn?.usage?.completionTokens ?? null,
        estimatedNeurons: outcome.estimatedNeurons ?? null,
        latencyMs: Date.now() - startedAt,
        ...outcome.routing,
      }),
    );
    return outcome;
  }

  /** The provider's turn, or the reason it gave none. */
  private async tryProvider(
    name: LlmChatProviderName,
    provider: ConfiguredProvider,
    request: LlmChatRequest,
    signal?: AbortSignal,
  ): Promise<LlmTurnResult | LlmFailureReason> {
    for (let attempt = 0; ; attempt += 1) {
      if (signal?.aborted) return 'aborted';
      try {
        const turn = await this.withTimeout((own) => provider.call(request, own), signal);
        this.breaker.recordSuccess(name, provider.model);
        return turn;
      } catch (error) {
        if (signal?.aborted) return 'aborted';
        const reason = this.breaker.recordFailure(name, provider.model, error);
        // Under a turn deadline a second full timeout would leave the next provider no time.
        const retryable = reason === 'server_error' || (reason === 'timeout' && !signal);
        if (attempt > 0 || !retryable || this.breaker.isOpen(name, provider.model)) return reason;
        await sleep(RETRY_DELAY_MS);
      }
    }
  }

  private async withTimeout(
    call: (signal: AbortSignal) => Promise<LlmTurnResult>,
    outer?: AbortSignal,
  ): Promise<LlmTurnResult> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.timeoutMs);
    try {
      return await call(outer ? AbortSignal.any([outer, controller.signal]) : controller.signal);
    } finally {
      clearTimeout(timer);
    }
  }
}
