import type { ConfigService } from '@nestjs/config';
import type { AppEnv } from '../../../config/env';
import { cloudflareError, cloudflareUrl } from '../llm/cloudflare.provider';
import type { EmbeddingsProvider } from './embeddings.service';

interface EmbeddingsResponseBody {
  data?: Array<{ index?: number; embedding?: number[] }>;
}

/** Workers AI embeddings; null without credentials or when `rules` forbids AI network calls. */
export function createCloudflareEmbeddings(
  config: ConfigService<AppEnv, true>,
): EmbeddingsProvider | null {
  const apiToken = config.get('CLOUDFLARE_API_TOKEN', { infer: true });
  const accountId = config.get('CLOUDFLARE_ACCOUNT_ID', { infer: true });
  if (!apiToken || !accountId || config.get('MILO_LLM_PROVIDER', { infer: true }) === 'rules') {
    return null;
  }
  const model = config.get('CLOUDFLARE_EMBEDDING_MODEL', { infer: true });
  return {
    name: 'cloudflare',
    model,
    async embed(texts, signal) {
      const response = await fetch(cloudflareUrl(accountId, 'embeddings'), {
        method: 'POST',
        signal,
        headers: { Authorization: `Bearer ${apiToken}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ model, input: texts }),
      });
      if (!response.ok) throw await cloudflareError('Cloudflare embeddings', response);
      const { data = [] } = (await response.json()) as EmbeddingsResponseBody;
      const vectors: number[][] = [];
      data.forEach((item, position) => {
        if (item.embedding?.length) vectors[item.index ?? position] = item.embedding;
      });
      if (vectors.length !== texts.length || vectors.includes(undefined as never)) {
        throw new Error('Cloudflare embeddings response did not cover every text');
      }
      return vectors;
    },
  };
}
