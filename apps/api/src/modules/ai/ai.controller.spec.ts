import { createServer, get, type IncomingMessage } from 'node:http';
import type { AddressInfo } from 'node:net';
import { describe, expect, it } from 'vitest';
import { RateLimitService } from '../auth/rate-limit.service';
import { AiController } from './ai.controller';

/** Serves `chatStream` over real HTTP, where Node decides when 'close' fires. */
async function serve(handleMessage: unknown) {
  const unused = {} as never;
  const controller = new AiController(
    { handleMessage } as never,
    unused,
    unused,
    unused,
    new RateLimitService() as never,
    { get: () => 30 } as never,
  );
  const server = createServer((req, res) => {
    void controller.chatStream(
      { userId: 'user-1' } as never,
      { message: 'xin chào' },
      req as never,
      res as never,
    );
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address() as AddressInfo;
  const request = get({ port, host: '127.0.0.1', agent: false });
  const response = await new Promise<IncomingMessage>((resolve, reject) => {
    request.on('response', resolve).on('error', reject);
  });
  return { request, response, close: () => server.close() };
}

const signalOf = (args: unknown[]) => args[4] as AbortSignal;

describe('AiController.chatStream', () => {
  it('aborts the turn when the client disconnects', async () => {
    let aborted: () => void;
    const seen = new Promise<void>((resolve) => (aborted = resolve));
    const { request, response, close } = await serve(async function* (...args: unknown[]) {
      yield { event: 'status', data: { message: 'Đang đọc...' } };
      const signal = signalOf(args);
      await new Promise<void>((resolve) => signal.addEventListener('abort', () => resolve()));
      aborted();
    });
    response.on('error', () => undefined);
    await new Promise((resolve) => response.once('data', resolve));

    request.on('error', () => undefined).destroy();

    await seen;
    close();
  });

  it('leaves a turn alone while the client waits for it', async () => {
    let wasAborted: boolean | undefined;
    const { response, close } = await serve(async function* (...args: unknown[]) {
      // Long enough for the request itself to be read and closed.
      await new Promise((resolve) => setTimeout(resolve, 30));
      wasAborted = signalOf(args).aborted;
      yield { event: 'done', data: { conversationId: 'c' } };
    });
    let body = '';
    for await (const chunk of response) body += String(chunk);

    expect(wasAborted).toBe(false);
    expect(body).toContain('event: done');
    close();
  });
});
