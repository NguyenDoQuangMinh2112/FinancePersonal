import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { AppEnv } from '../../../config/env';
import { ProviderCircuitBreaker } from '../llm/circuit-breaker';
import { createCloudflareEmbeddings } from './cloudflare-embeddings.provider';

/** One vector per text, in order; throws when the provider cannot answer. */
export interface EmbeddingsProvider {
  readonly name: string;
  readonly model: string;
  embed(texts: string[], signal: AbortSignal): Promise<number[][]>;
}

/** Recall runs before every answer, so a slow provider must not hold the chat back. */
const TIMEOUT_MS = 3_000;

/** Text embeddings, or `null` whenever they are unavailable: callers fall back to keywords. */
@Injectable()
export class EmbeddingsService {
  private readonly logger = new Logger(EmbeddingsService.name);
  private readonly breaker = new ProviderCircuitBreaker();
  private readonly provider: EmbeddingsProvider | null;

  constructor(config: ConfigService<AppEnv, true>) {
    this.provider = createCloudflareEmbeddings(config);
  }

  /** Vectors are only comparable within one model. */
  get model(): string | null {
    return this.provider?.model ?? null;
  }

  async embed(texts: string[]): Promise<number[][] | null> {
    const provider = this.provider;
    if (!provider || this.breaker.isOpen(provider.name, provider.model)) return null;
    if (texts.length === 0) return [];
    try {
      const vectors = await provider.embed(texts, AbortSignal.timeout(TIMEOUT_MS));
      this.breaker.recordSuccess(provider.name, provider.model);
      return vectors;
    } catch (error) {
      const reason = this.breaker.recordFailure(provider.name, provider.model, error);
      this.logger.warn(
        JSON.stringify({ event: 'embeddings_failed', model: provider.model, reason }),
      );
      return null;
    }
  }
}
