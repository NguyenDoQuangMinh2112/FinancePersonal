import {
  createCipheriv,
  createECDH,
  createPrivateKey,
  hkdfSync,
  randomBytes,
  sign,
} from 'node:crypto';
import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { NotificationDeliveryErrorCode } from '@finmate/contracts';
import { EMAIL_LOGO } from '../../common/email-layout';
import type { AppEnv } from '../../config/env';

export interface ProviderResult {
  ok: boolean;
  errorCode?: NotificationDeliveryErrorCode;
  retryable?: boolean;
  /** Set when the push service reported the subscription is gone (404/410). */
  removeSubscriptionId?: string;
}

export interface WebPushTarget {
  id: string;
  endpoint: string;
  p256dh: string;
  auth: string;
}

export interface WebPushPayload {
  title: string;
  body: string;
  url: string;
}

export interface EmailPayload {
  subject: string;
  text: string;
  /** Optional HTML alternative (Email Digest); `text` is always sent too. */
  html?: string;
}

export interface ZaloZnsPayload {
  title: string;
  body: string;
  url: string;
}

export interface ZaloIdentity {
  zaloUserId: string;
  zaloDisplayName: string | null;
}

/** Raised when a provider cannot be reached or rejects the exchange. */
export class NotificationProviderUnavailableError extends Error {
  constructor(message = 'Notification provider unavailable.') {
    super(message);
    this.name = 'NotificationProviderUnavailableError';
  }
}

const PROVIDER_TIMEOUT_MS = 10_000;

async function fetchWithTimeout(url: string, init: RequestInit): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), PROVIDER_TIMEOUT_MS);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

function uint32be(value: number): Buffer {
  const buffer = Buffer.alloc(4);
  buffer.writeUInt32BE(value, 0);
  return buffer;
}

function hkdf(ikm: Buffer, salt: Buffer, info: Buffer, length: number): Buffer {
  return Buffer.from(hkdfSync('sha256', ikm, salt, info, length));
}

/**
 * RFC 8291 aes128gcm payload encryption for a browser PushSubscription.
 * `fixed` pins the ephemeral key/salt and exists only for the RFC test vector.
 */
export function encryptWebPushPayload(
  payload: string,
  p256dh: string,
  auth: string,
  fixed?: { asPrivateKey: Buffer; salt: Buffer },
): { body: Buffer; ephemeralPublicKey: Buffer; salt: Buffer } {
  const uaPublic = Buffer.from(p256dh, 'base64url');
  const authSecret = Buffer.from(auth, 'base64url');
  const ecdh = createECDH('prime256v1');
  if (fixed) ecdh.setPrivateKey(fixed.asPrivateKey);
  else ecdh.generateKeys();
  const asPublic = ecdh.getPublicKey();
  const sharedSecret = ecdh.computeSecret(uaPublic);

  const ikm = hkdf(
    sharedSecret,
    authSecret,
    Buffer.concat([Buffer.from('WebPush: info\0'), uaPublic, asPublic]),
    32,
  );
  const salt = fixed?.salt ?? randomBytes(16);
  const cek = hkdf(ikm, salt, Buffer.from('Content-Encoding: aes128gcm\0'), 16);
  const nonce = hkdf(ikm, salt, Buffer.from('Content-Encoding: nonce\0'), 12);

  const cipher = createCipheriv('aes-128-gcm', cek, nonce);
  // RFC 8188: a single (last) record ends with the 0x02 padding delimiter.
  const plaintext = Buffer.concat([Buffer.from(payload, 'utf8'), Buffer.from([2])]);
  const encrypted = Buffer.concat([cipher.update(plaintext), cipher.final()]);
  const tag = cipher.getAuthTag();
  const recordSize = 4096;
  const body = Buffer.concat([
    salt,
    uint32be(recordSize),
    Buffer.from([asPublic.length]),
    asPublic,
    encrypted,
    tag,
  ]);
  return { body, ephemeralPublicKey: asPublic, salt };
}

/**
 * D21 provider adapters. They only speak generic copy and never log provider
 * bodies, credentials, amounts or user data. Providers without credentials or
 * unsupported transports fail with `PROVIDER_UNAVAILABLE` (never fake success).
 */
@Injectable()
export class NotificationProvidersService {
  constructor(private readonly config: ConfigService<AppEnv, true>) {}

  private get webPushPrivateKey(): string | undefined {
    return this.config.get('VAPID_PRIVATE_KEY', { infer: true });
  }

  private get webPushPublicKey(): string | undefined {
    return this.config.get('VAPID_PUBLIC_KEY', { infer: true });
  }

  private get webPushSubject(): string | undefined {
    return this.config.get('VAPID_SUBJECT', { infer: true });
  }

  private buildVapidAuthorization(audience: string, now = new Date()): string | null {
    const publicKey = this.webPushPublicKey;
    const privateKey = this.webPushPrivateKey;
    const subject = this.webPushSubject;
    if (!publicKey || !privateKey || !subject) return null;
    try {
      const publicBytes = Buffer.from(publicKey, 'base64url');
      const privateBytes = Buffer.from(privateKey, 'base64url');
      if (publicBytes.length !== 65 || privateBytes.length !== 32) return null;
      const key = createPrivateKey({
        key: {
          kty: 'EC',
          crv: 'P-256',
          d: privateBytes.toString('base64url'),
          x: publicBytes.subarray(1, 33).toString('base64url'),
          y: publicBytes.subarray(33, 65).toString('base64url'),
        },
        format: 'jwk',
      });
      const header = Buffer.from(JSON.stringify({ typ: 'JWT', alg: 'ES256' })).toString(
        'base64url',
      );
      const payload = Buffer.from(
        JSON.stringify({
          aud: audience,
          exp: Math.floor(now.getTime() / 1000) + 12 * 3600,
          sub: subject,
        }),
      ).toString('base64url');
      const signingInput = `${header}.${payload}`;
      const signature = sign('sha256', Buffer.from(signingInput), {
        key,
        dsaEncoding: 'ieee-p1363',
      }).toString('base64url');
      return `vapid t=${signingInput}.${signature}, k=${publicBytes.toString('base64url')}`;
    } catch {
      return null;
    }
  }

  async sendWebPush(target: WebPushTarget, payload: WebPushPayload): Promise<ProviderResult> {
    let endpoint: URL;
    try {
      endpoint = new URL(target.endpoint);
    } catch {
      return {
        ok: false,
        errorCode: 'SUBSCRIPTION_GONE',
        retryable: false,
        removeSubscriptionId: target.id,
      };
    }
    const authorization = this.buildVapidAuthorization(endpoint.origin);
    if (!authorization) {
      return { ok: false, errorCode: 'PROVIDER_UNAVAILABLE', retryable: true };
    }

    let encrypted: ReturnType<typeof encryptWebPushPayload>;
    try {
      encrypted = encryptWebPushPayload(
        JSON.stringify({ title: payload.title, body: payload.body, url: payload.url }),
        target.p256dh,
        target.auth,
      );
    } catch {
      return {
        ok: false,
        errorCode: 'SUBSCRIPTION_GONE',
        retryable: false,
        removeSubscriptionId: target.id,
      };
    }

    try {
      const response = await fetchWithTimeout(target.endpoint, {
        method: 'POST',
        headers: {
          Authorization: authorization,
          'Content-Encoding': 'aes128gcm',
          'Content-Type': 'application/octet-stream',
          TTL: '86400',
          Urgency: 'normal',
        },
        body: new Uint8Array(encrypted.body),
      });
      if (response.status >= 200 && response.status < 300) return { ok: true };
      if (response.status === 404 || response.status === 410) {
        return {
          ok: false,
          errorCode: 'SUBSCRIPTION_GONE',
          retryable: false,
          removeSubscriptionId: target.id,
        };
      }
      if (response.status === 429 || response.status >= 500) {
        return { ok: false, errorCode: 'PROVIDER_UNAVAILABLE', retryable: true };
      }
      return { ok: false, errorCode: 'PROVIDER_REJECTED', retryable: false };
    } catch (error) {
      if (error instanceof Error && error.name === 'AbortError') {
        return { ok: false, errorCode: 'PROVIDER_TIMEOUT', retryable: true };
      }
      return { ok: false, errorCode: 'PROVIDER_UNAVAILABLE', retryable: true };
    }
  }

  async sendEmail(to: string, payload: EmailPayload): Promise<ProviderResult> {
    const provider = this.config.get('EMAIL_PROVIDER', { infer: true });
    const from = this.config.get('EMAIL_FROM', { infer: true });
    const apiKey = this.config.get('RESEND_API_KEY', { infer: true });
    if (!from) return { ok: false, errorCode: 'NO_EMAIL_PROVIDER', retryable: false };
    if (provider === 'none' || !provider) {
      return { ok: false, errorCode: 'NO_EMAIL_PROVIDER', retryable: false };
    }
    if (provider === 'smtp') {
      // SMTP transport is not bundled; keep the failure honest instead of faking success.
      return { ok: false, errorCode: 'PROVIDER_UNAVAILABLE', retryable: true };
    }
    if (!apiKey) return { ok: false, errorCode: 'NO_EMAIL_PROVIDER', retryable: false };

    try {
      const response = await fetchWithTimeout('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${apiKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          from,
          to: [to],
          subject: payload.subject,
          text: payload.text,
          ...(payload.html ? { html: payload.html } : {}),
          // The shared layout's header logo travels as an inline attachment, never a remote URL.
          ...(payload.html?.includes(`cid:${EMAIL_LOGO.contentId}`)
            ? {
                attachments: [
                  {
                    filename: EMAIL_LOGO.filename,
                    content: EMAIL_LOGO.base64,
                    content_id: EMAIL_LOGO.contentId,
                  },
                ],
              }
            : {}),
        }),
      });
      if (response.status >= 200 && response.status < 300) return { ok: true };
      if (response.status === 429 || response.status >= 500) {
        return { ok: false, errorCode: 'PROVIDER_UNAVAILABLE', retryable: true };
      }
      return { ok: false, errorCode: 'PROVIDER_REJECTED', retryable: false };
    } catch (error) {
      if (error instanceof Error && error.name === 'AbortError') {
        return { ok: false, errorCode: 'PROVIDER_TIMEOUT', retryable: true };
      }
      return { ok: false, errorCode: 'PROVIDER_UNAVAILABLE', retryable: true };
    }
  }

  async sendZaloZns(zaloUserId: string, payload: ZaloZnsPayload): Promise<ProviderResult> {
    const appId = this.config.get('ZALO_APP_ID', { infer: true });
    const oaId = this.config.get('ZALO_OA_ID', { infer: true });
    const templateId = this.config.get('ZALO_ZNS_TEMPLATE_ID', { infer: true });
    if (!appId || !oaId || !templateId || !zaloUserId) {
      return { ok: false, errorCode: 'PROVIDER_UNAVAILABLE', retryable: true };
    }
    // Sending ZNS requires an OA access token managed server-side by the Zalo
    // integration; until that transport is provisioned, fail honestly.
    void payload;
    return { ok: false, errorCode: 'PROVIDER_UNAVAILABLE', retryable: true };
  }

  async exchangeZaloCode(code: string): Promise<ZaloIdentity> {
    const appId = this.config.get('ZALO_APP_ID', { infer: true });
    const appSecret = this.config.get('ZALO_APP_SECRET', { infer: true });
    if (!appId || !appSecret) throw new NotificationProviderUnavailableError();

    let response: Response;
    try {
      response = await fetchWithTimeout('https://oauth.zaloapp.com/v4/oa/access_token', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded',
          secret_key: appSecret,
        },
        body: new URLSearchParams({
          app_id: appId,
          code,
          grant_type: 'authorization_code',
        }).toString(),
      });
    } catch {
      throw new NotificationProviderUnavailableError();
    }
    if (!response.ok) throw new NotificationProviderUnavailableError();

    let body: unknown;
    try {
      body = await response.json();
    } catch {
      throw new NotificationProviderUnavailableError();
    }
    if (!body || typeof body !== 'object') throw new NotificationProviderUnavailableError();
    const record = body as Record<string, unknown>;
    const userId =
      typeof record.user_id === 'string'
        ? record.user_id
        : typeof record.follower_id === 'string'
          ? record.follower_id
          : null;
    if (!userId) throw new NotificationProviderUnavailableError();
    const displayName =
      typeof record.display_name === 'string'
        ? record.display_name.slice(0, 120)
        : typeof record.name === 'string'
          ? record.name.slice(0, 120)
          : null;
    return { zaloUserId: userId.slice(0, 191), zaloDisplayName: displayName };
  }
}
