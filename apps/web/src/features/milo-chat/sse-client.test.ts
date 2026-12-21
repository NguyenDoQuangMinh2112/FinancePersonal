import { afterEach, describe, expect, it, vi } from 'vitest';
import { setAccessToken } from '@/lib/api-client';
import { streamChat } from './sse-client';

function sseStreamResponse(frames: string[]): Response {
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      const encoder = new TextEncoder();
      for (const frame of frames) controller.enqueue(encoder.encode(frame));
      controller.close();
    },
  });
  return new Response(stream, { status: 200 });
}

const fetchMock = vi.fn<typeof fetch>();

afterEach(() => {
  vi.unstubAllGlobals();
  setAccessToken(null);
});

describe('streamChat', () => {
  it('parses events split across multiple stream chunks', async () => {
    vi.stubGlobal('fetch', fetchMock);
    setAccessToken('jwt-1');
    fetchMock.mockResolvedValueOnce(
      sseStreamResponse([
        'event: milo_mood\ndata: {"mood":"saving"}\n\n',
        'event: text_delta\ndata: {"delta":"Đã ghi nhận."}\n\nevent: done\ndata: {"conversationId":"11111111-1111-4111-8111-111111111111"}\n\n',
      ]),
    );

    const events: unknown[] = [];
    await streamChat({
      message: 'hôm qua ăn lẩu hết 450k',
      onEvent: (event) => events.push(event),
    });

    expect(events).toEqual([
      { event: 'milo_mood', data: { mood: 'saving' } },
      { event: 'text_delta', data: { delta: 'Đã ghi nhận.' } },
      { event: 'done', data: { conversationId: '11111111-1111-4111-8111-111111111111' } },
    ]);
    const [, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect((init.headers as Record<string, string>).Authorization).toBe('Bearer jwt-1');
  });

  it('throws when the response is not ok', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response(null, { status: 401 })),
    );
    await expect(streamChat({ message: 'hi', onEvent: () => {} })).rejects.toThrow();
  });

  it('ignores malformed frames instead of throwing', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => sseStreamResponse(['event: proposal\ndata: not-json\n\n'])),
    );
    const events: unknown[] = [];
    await streamChat({ message: 'hi', onEvent: (event) => events.push(event) });
    expect(events).toEqual([]);
  });
});
