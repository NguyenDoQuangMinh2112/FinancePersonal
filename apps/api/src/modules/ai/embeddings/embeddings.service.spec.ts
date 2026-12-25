import type { ConfigService } from '@nestjs/config';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { AppEnv } from '../../../config/env';
import { EmbeddingsService } from './embeddings.service';

function service(overrides: Partial<AppEnv> = {}) {
  const values: Partial<AppEnv> = {
    CLOUDFLARE_API_TOKEN: 'cf-token',
    CLOUDFLARE_ACCOUNT_ID: 'acc1',
    CLOUDFLARE_EMBEDDING_MODEL: '@cf/baai/bge-m3',
    MILO_LLM_PROVIDER: 'auto',
    ...overrides,
  };
  return new EmbeddingsService({
    get: (key: keyof AppEnv) => values[key],
  } as unknown as ConfigService<AppEnv, true>);
}

function stubFetch(body: unknown, status = 200) {
  const fetchMock = vi.fn(async () => new Response(JSON.stringify(body), { status }));
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

describe('EmbeddingsService', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('returns one vector per text, in the order of the texts', async () => {
    const fetchMock = stubFetch({
      data: [
        { index: 1, embedding: [0, 1] },
        { index: 0, embedding: [1, 0] },
      ],
    });
    expect(await service().embed(['a', 'b'])).toEqual([
      [1, 0],
      [0, 1],
    ]);
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('https://api.cloudflare.com/client/v4/accounts/acc1/ai/v1/embeddings');
    expect(JSON.parse(String(init.body))).toEqual({ model: '@cf/baai/bge-m3', input: ['a', 'b'] });
  });

  it.each([
    ['no token', { CLOUDFLARE_API_TOKEN: undefined }],
    ['no account id', { CLOUDFLARE_ACCOUNT_ID: undefined }],
    ['the rules-only mode', { MILO_LLM_PROVIDER: 'rules' as const }],
  ])('gives null without any network call with %s', async (_name, overrides) => {
    const fetchMock = stubFetch({});
    expect(await service(overrides).embed(['a'])).toBeNull();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('gives null when a text got no vector', async () => {
    stubFetch({ data: [{ index: 1, embedding: [0, 1] }] });
    expect(await service().embed(['a', 'b'])).toBeNull();
  });

  it('gives null on a 429, then stops calling while it cools down', async () => {
    const fetchMock = stubFetch({ errors: [{ code: 3036 }] }, 429);
    const embeddings = service();
    expect(await embeddings.embed(['a'])).toBeNull();
    expect(await embeddings.embed(['a'])).toBeNull();
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});
