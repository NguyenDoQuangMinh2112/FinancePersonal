import { createDecipheriv, createECDH, createPublicKey, hkdfSync, verify } from 'node:crypto';
import type { ConfigService } from '@nestjs/config';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { EMAIL_LOGO } from '../../common/email-layout';
import type { AppEnv } from '../../config/env';
import {
  NotificationProviderUnavailableError,
  NotificationProvidersService,
  encryptWebPushPayload,
} from './notification-providers.service';

// RFC 8291 Appendix A (intermediate values for encryption).
const RFC = {
  plaintext: 'V2hlbiBJIGdyb3cgdXAsIEkgd2FudCB0byBiZSBhIHdhdGVybWVsb24',
  asPrivate: 'yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw',
  uaPublic:
    'BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4',
  uaPrivate: 'q1dXpw3UpT5VOmu_cf_v6ih07Aems3njxI-JWgLcM94',
  salt: 'DGv6ra1nlYgDCS1FRnbzlw',
  authSecret: 'BTBZMqHH6r4Tts7J_aSIgg',
  message:
    'DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A_yl95bQpu6cVPTpK4Mqgkf1CXztLVBSt2Ks3oZwbuwXPXLWyouBWLVWGNWQexSgSxsj_Qulcy4a-fN',
};

/** Receiver (user agent) side of RFC 8291, used to prove a browser can decrypt. */
function decryptAsUserAgent(body: Buffer, uaPrivate: string, authSecret: string): string {
  const salt = body.subarray(0, 16);
  const idLength = body[20] ?? 0;
  const asPublic = body.subarray(21, 21 + idLength);
  const record = body.subarray(21 + idLength);
  const ecdh = createECDH('prime256v1');
  ecdh.setPrivateKey(Buffer.from(uaPrivate, 'base64url'));
  const uaPublic = ecdh.getPublicKey();
  const secret = ecdh.computeSecret(asPublic);
  const info = Buffer.concat([Buffer.from('WebPush: info\0'), uaPublic, asPublic]);
  const ikm = Buffer.from(
    hkdfSync('sha256', secret, Buffer.from(authSecret, 'base64url'), info, 32),
  );
  const cek = Buffer.from(
    hkdfSync('sha256', ikm, salt, Buffer.from('Content-Encoding: aes128gcm\0'), 16),
  );
  const nonce = Buffer.from(
    hkdfSync('sha256', ikm, salt, Buffer.from('Content-Encoding: nonce\0'), 12),
  );
  const decipher = createDecipheriv('aes-128-gcm', cek, nonce);
  decipher.setAuthTag(record.subarray(record.length - 16));
  const plain = Buffer.concat([
    decipher.update(record.subarray(0, record.length - 16)),
    decipher.final(),
  ]);
  let end = plain.length - 1;
  while (end >= 0 && plain[end] === 0) end -= 1;
  expect(plain[end]).toBe(2); // last-record padding delimiter
  return plain.subarray(0, end).toString('utf8');
}

function vapidKeys(): { publicKey: string; privateKey: string } {
  const ecdh = createECDH('prime256v1');
  ecdh.generateKeys();
  return {
    publicKey: ecdh.getPublicKey().toString('base64url'),
    privateKey: ecdh.getPrivateKey().toString('base64url'),
  };
}

function providersWith(
  values: Partial<Record<keyof AppEnv, unknown>>,
): NotificationProvidersService {
  const config = { get: (key: keyof AppEnv) => values[key] } as unknown as ConfigService<
    AppEnv,
    true
  >;
  return new NotificationProvidersService(config);
}

function userAgentKeys(): { p256dh: string; auth: string; privateKey: string } {
  const ecdh = createECDH('prime256v1');
  ecdh.generateKeys();
  return {
    p256dh: ecdh.getPublicKey().toString('base64url'),
    auth: Buffer.from('0123456789abcdef').toString('base64url'),
    privateKey: ecdh.getPrivateKey().toString('base64url'),
  };
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('encryptWebPushPayload', () => {
  it('matches the RFC 8291 Appendix A test vector byte for byte', () => {
    const { body } = encryptWebPushPayload(
      Buffer.from(RFC.plaintext, 'base64url').toString('utf8'),
      RFC.uaPublic,
      RFC.authSecret,
      {
        asPrivateKey: Buffer.from(RFC.asPrivate, 'base64url'),
        salt: Buffer.from(RFC.salt, 'base64url'),
      },
    );
    expect(body.toString('base64url')).toBe(RFC.message);
  });

  it('produces a message the user agent can decrypt with random key and salt', () => {
    const ua = userAgentKeys();
    const { body } = encryptWebPushPayload('{"title":"FinMate"}', ua.p256dh, ua.auth);
    expect(decryptAsUserAgent(body, ua.privateKey, ua.auth)).toBe('{"title":"FinMate"}');
  });
});

describe('NotificationProvidersService.sendWebPush', () => {
  const vapid = vapidKeys();
  const configured = {
    VAPID_PUBLIC_KEY: vapid.publicKey,
    VAPID_PRIVATE_KEY: vapid.privateKey,
    VAPID_SUBJECT: 'mailto:ops@example.com',
  };
  const payload = {
    title: 'FinMate — Ngân sách',
    body: 'Mở ứng dụng.',
    url: 'http://localhost:5173/budgets',
  };

  it('posts an aes128gcm body with a verifiable VAPID ES256 JWT for the endpoint origin', async () => {
    const ua = userAgentKeys();
    const fetchMock = vi.fn(async () => new Response(null, { status: 201 }));
    vi.stubGlobal('fetch', fetchMock);

    const result = await providersWith(configured).sendWebPush(
      { id: 'sub-1', endpoint: 'https://push.example.net/push/abc', ...ua },
      payload,
    );

    expect(result).toEqual({ ok: true });
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('https://push.example.net/push/abc');
    const headers = init.headers as Record<string, string>;
    expect(headers['Content-Encoding']).toBe('aes128gcm');
    expect(headers.TTL).toBeDefined();
    const match = /^vapid t=([^.]+)\.([^.]+)\.([^,]+), k=(.+)$/.exec(headers.Authorization ?? '');
    expect(match).not.toBeNull();
    const [, header, claims, signature, k] = match as unknown as string[];
    expect(k).toBe(vapid.publicKey);
    const decoded = JSON.parse(Buffer.from(claims as string, 'base64url').toString('utf8'));
    expect(decoded).toMatchObject({
      aud: 'https://push.example.net',
      sub: 'mailto:ops@example.com',
    });
    const publicBytes = Buffer.from(vapid.publicKey, 'base64url');
    const key = createPublicKey({
      key: {
        kty: 'EC',
        crv: 'P-256',
        x: publicBytes.subarray(1, 33).toString('base64url'),
        y: publicBytes.subarray(33, 65).toString('base64url'),
      },
      format: 'jwk',
    });
    const valid = verify(
      'sha256',
      Buffer.from(`${header}.${claims}`),
      { key, dsaEncoding: 'ieee-p1363' },
      Buffer.from(signature as string, 'base64url'),
    );
    expect(valid).toBe(true);
    const body = Buffer.from(init.body as Uint8Array);
    expect(JSON.parse(decryptAsUserAgent(body, ua.privateKey, ua.auth))).toEqual(payload);
  });

  it.each([
    [
      410,
      {
        ok: false,
        errorCode: 'SUBSCRIPTION_GONE',
        retryable: false,
        removeSubscriptionId: 'sub-1',
      },
    ],
    [
      404,
      {
        ok: false,
        errorCode: 'SUBSCRIPTION_GONE',
        retryable: false,
        removeSubscriptionId: 'sub-1',
      },
    ],
    [429, { ok: false, errorCode: 'PROVIDER_UNAVAILABLE', retryable: true }],
    [503, { ok: false, errorCode: 'PROVIDER_UNAVAILABLE', retryable: true }],
    [400, { ok: false, errorCode: 'PROVIDER_REJECTED', retryable: false }],
  ])('maps push service status %s', async (status, expected) => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response(null, { status })),
    );
    const ua = userAgentKeys();
    const result = await providersWith(configured).sendWebPush(
      { id: 'sub-1', endpoint: 'https://push.example.net/push/abc', ...ua },
      payload,
    );
    expect(result).toEqual(expected);
  });

  it('reports a timeout as retryable and never fakes success without VAPID keys', async () => {
    const abort = Object.assign(new Error('aborted'), { name: 'AbortError' });
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => Promise.reject(abort)),
    );
    const ua = userAgentKeys();
    const target = { id: 'sub-1', endpoint: 'https://push.example.net/push/abc', ...ua };
    await expect(providersWith(configured).sendWebPush(target, payload)).resolves.toEqual({
      ok: false,
      errorCode: 'PROVIDER_TIMEOUT',
      retryable: true,
    });
    await expect(providersWith({}).sendWebPush(target, payload)).resolves.toEqual({
      ok: false,
      errorCode: 'PROVIDER_UNAVAILABLE',
      retryable: true,
    });
  });
});

describe('NotificationProvidersService.sendEmail', () => {
  const message = {
    subject: 'FinMate — Ngân sách',
    text: 'Mở ứng dụng.\n\nhttp://localhost/budgets',
  };

  it('fails honestly without a usable provider', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    await expect(
      providersWith({ EMAIL_PROVIDER: 'none', EMAIL_FROM: 'a@b.vn' }).sendEmail('u@x.vn', message),
    ).resolves.toMatchObject({ ok: false, errorCode: 'NO_EMAIL_PROVIDER' });
    await expect(
      providersWith({
        EMAIL_PROVIDER: 'smtp',
        EMAIL_FROM: 'a@b.vn',
        SMTP_URL: 'smtp://x',
      }).sendEmail('u@x.vn', message),
    ).resolves.toMatchObject({ ok: false, errorCode: 'PROVIDER_UNAVAILABLE' });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('sends through Resend to the single recipient and maps 5xx as retryable', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(new Response('{}', { status: 200 }))
      .mockResolvedValueOnce(new Response('{}', { status: 502 }));
    vi.stubGlobal('fetch', fetchMock);
    const providers = providersWith({
      EMAIL_PROVIDER: 'resend',
      EMAIL_FROM: 'FinMate <no-reply@finmate.vn>',
      RESEND_API_KEY: 're_test',
    });

    await expect(providers.sendEmail('u@x.vn', message)).resolves.toEqual({ ok: true });
    const [, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(JSON.parse(init.body as string)).toEqual({
      from: 'FinMate <no-reply@finmate.vn>',
      to: ['u@x.vn'],
      subject: message.subject,
      text: message.text,
    });
    await expect(providers.sendEmail('u@x.vn', message)).resolves.toEqual({
      ok: false,
      errorCode: 'PROVIDER_UNAVAILABLE',
      retryable: true,
    });
  });

  it('attaches the layout logo inline when the HTML references it', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response('{}', { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);
    const providers = providersWith({
      EMAIL_PROVIDER: 'resend',
      EMAIL_FROM: 'FinMate <no-reply@finmate.vn>',
      RESEND_API_KEY: 're_test',
    });

    await providers.sendEmail('u@x.vn', { ...message, html: '<img src="cid:finmate-logo">' });
    const [, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(JSON.parse(init.body as string).attachments).toEqual([
      { filename: 'finmate-logo.png', content: EMAIL_LOGO.base64, content_id: 'finmate-logo' },
    ]);
  });
});

describe('NotificationProvidersService Zalo', () => {
  it('never fakes a ZNS send and rejects a code exchange without credentials', async () => {
    const providers = providersWith({});
    await expect(
      providers.sendZaloZns('zalo-1', { title: 't', body: 'b', url: 'u' }),
    ).resolves.toMatchObject({ ok: false, errorCode: 'PROVIDER_UNAVAILABLE' });
    await expect(providers.exchangeZaloCode('code')).rejects.toBeInstanceOf(
      NotificationProviderUnavailableError,
    );
  });
});
