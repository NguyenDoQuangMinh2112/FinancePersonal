import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { API_ERROR_CODES } from '@finmate/contracts';
import type { AppEnv } from '../../config/env';
import { ApiError, unauthenticated } from '../../common/api-error';

export interface AccessTokenPayload {
  sub: string;
  email: string;
  fam: string;
}

interface RawJwtPayload extends AccessTokenPayload {
  iat: number;
  exp: number;
}

function base64UrlEncode(input: Buffer | string): string {
  return Buffer.from(input).toString('base64url');
}

function base64UrlDecode(input: string): Buffer {
  return Buffer.from(input, 'base64url');
}

export function parseDurationSeconds(value: string): number {
  const match = /^(\d+)([smhd])$/.exec(value);
  if (!match) return 900;
  const amount = Number(match[1]);
  const unit = match[2];
  const multiplier = unit === 's' ? 1 : unit === 'm' ? 60 : unit === 'h' ? 3600 : 86400;
  return amount * multiplier;
}

@Injectable()
export class TokenService {
  private readonly secret: string;
  private readonly accessTokenTtlSeconds: number;
  readonly refreshTokenTtlDays: number;
  readonly refreshCookieName: string;
  readonly cookieSecure: boolean;

  constructor(config: ConfigService<AppEnv, true>) {
    this.secret = config.get('JWT_ACCESS_SECRET', { infer: true });
    this.accessTokenTtlSeconds = parseDurationSeconds(
      config.get('ACCESS_TOKEN_TTL', { infer: true }),
    );
    this.refreshTokenTtlDays = config.get('REFRESH_TOKEN_TTL_DAYS', { infer: true });
    this.refreshCookieName = config.get('REFRESH_COOKIE_NAME', { infer: true });
    this.cookieSecure = config.get('COOKIE_SECURE', { infer: true });
  }

  get accessTtlSeconds(): number {
    return this.accessTokenTtlSeconds;
  }

  get refreshTtlSeconds(): number {
    return this.refreshTokenTtlDays * 86400;
  }

  signAccessToken(payload: AccessTokenPayload, now = new Date()): string {
    const issuedAt = Math.floor(now.getTime() / 1000);
    const fullPayload: RawJwtPayload = {
      ...payload,
      iat: issuedAt,
      exp: issuedAt + this.accessTokenTtlSeconds,
    };
    const header = base64UrlEncode(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
    const body = base64UrlEncode(JSON.stringify(fullPayload));
    const signature = this.sign(`${header}.${body}`);
    return `${header}.${body}.${signature}`;
  }

  verifyAccessToken(token: string): RawJwtPayload {
    const parts = token.split('.');
    if (parts.length !== 3) {
      throw unauthenticated(API_ERROR_CODES.UNAUTHENTICATED, 'Invalid access token.');
    }
    const [header, body, signature] = parts as [string, string, string];
    const expected = this.sign(`${header}.${body}`);
    const providedBuffer = Buffer.from(signature);
    const expectedBuffer = Buffer.from(expected);
    if (
      providedBuffer.length !== expectedBuffer.length ||
      !timingSafeEqual(providedBuffer, expectedBuffer)
    ) {
      throw unauthenticated(API_ERROR_CODES.UNAUTHENTICATED, 'Invalid access token.');
    }
    let parsed: unknown;
    try {
      parsed = JSON.parse(base64UrlDecode(body).toString('utf8'));
    } catch {
      throw unauthenticated(API_ERROR_CODES.UNAUTHENTICATED, 'Invalid access token.');
    }
    if (!parsed || typeof parsed !== 'object') {
      throw unauthenticated(API_ERROR_CODES.UNAUTHENTICATED, 'Invalid access token.');
    }
    const payload = parsed as Partial<RawJwtPayload>;
    if (
      typeof payload.sub !== 'string' ||
      typeof payload.email !== 'string' ||
      typeof payload.fam !== 'string' ||
      typeof payload.exp !== 'number'
    ) {
      throw unauthenticated(API_ERROR_CODES.UNAUTHENTICATED, 'Invalid access token.');
    }
    if (Math.floor(Date.now() / 1000) >= payload.exp) {
      throw unauthenticated(API_ERROR_CODES.TOKEN_EXPIRED, 'Access token has expired.');
    }
    return {
      sub: payload.sub,
      email: payload.email,
      fam: payload.fam,
      iat: typeof payload.iat === 'number' ? payload.iat : 0,
      exp: payload.exp,
    };
  }

  generateOpaqueRefreshToken(): { token: string; hash: string } {
    const token = randomBytes(32).toString('base64url');
    return { token, hash: this.hashRefreshToken(token) };
  }

  hashRefreshToken(token: string): string {
    return createHash('sha256').update(token).digest('hex');
  }

  serializeRefreshCookie(token: string, maxAgeSeconds: number): string {
    return this.buildCookie(token, maxAgeSeconds);
  }

  clearRefreshCookie(): string {
    return this.buildCookie('', 0);
  }

  private buildCookie(value: string, maxAgeSeconds: number): string {
    const parts = [
      `${this.refreshCookieName}=${value}`,
      'HttpOnly',
      'SameSite=Lax',
      'Path=/api/v1/auth',
      `Max-Age=${Math.max(0, Math.floor(maxAgeSeconds))}`,
    ];
    if (this.cookieSecure) parts.push('Secure');
    return parts.join('; ');
  }

  private sign(input: string): string {
    return createHmac('sha256', this.secret).update(input).digest('base64url');
  }
}

export function parseCookieHeader(header: string | undefined): Record<string, string> {
  const cookies: Record<string, string> = {};
  if (!header) return cookies;
  for (const part of header.split(';')) {
    const index = part.indexOf('=');
    if (index === -1) continue;
    const name = part.slice(0, index).trim();
    const value = part.slice(index + 1).trim();
    if (!name) continue;
    try {
      cookies[name] = decodeURIComponent(value);
    } catch {
      cookies[name] = value;
    }
  }
  return cookies;
}

export function isApiError(error: unknown): error is ApiError {
  return error instanceof ApiError;
}
