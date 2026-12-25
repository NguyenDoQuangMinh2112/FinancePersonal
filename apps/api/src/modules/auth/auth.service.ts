import { randomUUID } from 'node:crypto';
import { Injectable, Logger } from '@nestjs/common';
import type { Response } from 'express';
import { Prisma, type User } from '@prisma/client';
import { hash, verify } from '@node-rs/argon2';
import {
  API_ERROR_CODES,
  DEFAULT_CATEGORY_SEEDS,
  DEFAULT_TIMEZONE,
  type Appearance,
  type AuthSessionResponse,
  type ChangePasswordInput,
  type LoginInput,
  type MeResponse,
  type RefreshResponse,
  type RegisterInput,
  type UpdateProfileInput,
  type UserDto,
} from '@finmate/contracts';
import { ApiError, conflict, unauthenticated } from '../../common/api-error';
import { dateOnlyToUtc, formatDateOnly } from '../../common/date';
import { PrismaService } from '../../infrastructure/prisma/prisma.service';
import { CalendarSyncService } from '../calendar-sync/calendar-sync.service';
import type { AuthUser } from './auth.decorators';
import { RateLimitService } from './rate-limit.service';
import { TokenService } from './token.service';

/** Static Argon2id hash used to equalize timing for unknown emails on login. */
const DUMMY_PASSWORD_HASH =
  '$argon2id$v=19$m=19456,t=2,p=1$lpGFeAizW1nKTOOqz4jzRA$XNTidJLMl02hJ6sOTa0Getlqxrpebrzm4HpM0171wvw';

const PASSWORD_HASH_OPTIONS = {
  memoryCost: 19456,
  timeCost: 2,
  parallelism: 1,
};

export function toUserDto(user: User): UserDto {
  return {
    id: user.id,
    email: user.email,
    displayName: user.displayName,
    timezone: user.timezone,
    locale: user.locale,
    birthDate: formatDateOnly(user.birthDate),
    // Only updateProfileSchema writes these columns, so the stored values are always known ids.
    appearance: { mode: user.themeMode, accent: user.accentColor } as Appearance,
    createdAt: user.createdAt.toISOString(),
    updatedAt: user.updatedAt.toISOString(),
  };
}

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly tokens: TokenService,
    private readonly rateLimit: RateLimitService,
    private readonly calendarSync: CalendarSyncService,
  ) {}

  async register(input: RegisterInput, ip: string, res: Response): Promise<AuthSessionResponse> {
    this.rateLimit.consumeRegistration(ip);

    const existing = await this.prisma.user.findUnique({ where: { email: input.email } });
    if (existing) {
      throw conflict(API_ERROR_CODES.EMAIL_TAKEN, 'An account with this email already exists.');
    }

    const passwordHash = await hash(input.password, PASSWORD_HASH_OPTIONS);
    const userId = randomUUID();
    const now = new Date();
    const refresh = this.tokens.generateOpaqueRefreshToken();
    const familyId = randomUUID();
    const refreshTokenId = randomUUID();
    const expiresAt = new Date(now.getTime() + this.tokens.refreshTtlSeconds * 1000);

    const sortCounters: Record<string, number> = { INCOME: 0, EXPENSE: 0 };
    const categories = DEFAULT_CATEGORY_SEEDS.map((seed) => {
      const sortOrder = sortCounters[seed.kind] ?? 0;
      sortCounters[seed.kind] = sortOrder + 1;
      return {
        id: randomUUID(),
        userId,
        kind: seed.kind,
        name: seed.name,
        icon: seed.icon,
        color: seed.color,
        isSystem: true,
        sortOrder,
      };
    });

    let user: User;
    try {
      user = await this.prisma.$transaction(async (tx) => {
        const created = await tx.user.create({
          data: {
            id: userId,
            email: input.email,
            passwordHash,
            displayName: input.displayName,
            timezone: input.timezone ?? DEFAULT_TIMEZONE,
            locale: 'vi',
          },
        });
        await tx.category.createMany({ data: categories });
        await tx.refreshToken.create({
          data: {
            id: refreshTokenId,
            userId,
            tokenHash: refresh.hash,
            familyId,
            expiresAt,
          },
        });
        return created;
      });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw conflict(API_ERROR_CODES.EMAIL_TAKEN, 'An account with this email already exists.');
      }
      throw error;
    }

    // Milo fills the new calendar with the upcoming holidays right away.
    this.calendarSync.syncUserInBackground(user.id);
    this.setRefreshCookie(res, refresh.token, this.tokens.refreshTtlSeconds);
    const accessToken = this.tokens.signAccessToken(
      { sub: user.id, email: user.email, fam: familyId },
      now,
    );
    return { user: toUserDto(user), accessToken, expiresIn: this.tokens.accessTtlSeconds };
  }

  async login(input: LoginInput, res: Response): Promise<AuthSessionResponse> {
    this.rateLimit.assertLoginAllowed(input.email);
    const user = await this.prisma.user.findUnique({ where: { email: input.email } });

    if (!user) {
      await this.safeVerify(DUMMY_PASSWORD_HASH, input.password);
      this.rateLimit.recordLoginFailure(input.email);
      throw unauthenticated(API_ERROR_CODES.INVALID_CREDENTIALS, 'Invalid email or password.');
    }

    const valid = await this.safeVerify(user.passwordHash, input.password);
    if (!valid) {
      this.rateLimit.recordLoginFailure(input.email);
      throw unauthenticated(API_ERROR_CODES.INVALID_CREDENTIALS, 'Invalid email or password.');
    }
    this.rateLimit.clearLoginFailures(input.email);

    const now = new Date();
    const refresh = this.tokens.generateOpaqueRefreshToken();
    const familyId = randomUUID();
    const expiresAt = new Date(now.getTime() + this.tokens.refreshTtlSeconds * 1000);
    await this.prisma.refreshToken.create({
      data: {
        id: randomUUID(),
        userId: user.id,
        tokenHash: refresh.hash,
        familyId,
        expiresAt,
      },
    });

    this.setRefreshCookie(res, refresh.token, this.tokens.refreshTtlSeconds);
    const accessToken = this.tokens.signAccessToken(
      { sub: user.id, email: user.email, fam: familyId },
      now,
    );
    return { user: toUserDto(user), accessToken, expiresIn: this.tokens.accessTtlSeconds };
  }

  async refresh(refreshCookie: string | undefined, res: Response): Promise<RefreshResponse> {
    if (!refreshCookie) {
      throw unauthenticated(
        API_ERROR_CODES.REFRESH_TOKEN_INVALID,
        'Refresh token is missing or invalid.',
      );
    }
    const tokenHash = this.tokens.hashRefreshToken(refreshCookie);
    const existing = await this.prisma.refreshToken.findUnique({ where: { tokenHash } });
    const now = new Date();

    if (!existing) {
      this.clearRefreshCookie(res);
      throw unauthenticated(API_ERROR_CODES.REFRESH_TOKEN_INVALID, 'Refresh token is invalid.');
    }

    if (existing.revokedAt) {
      await this.revokeFamily(existing.familyId, now);
      this.clearRefreshCookie(res);
      throw unauthenticated(
        API_ERROR_CODES.REFRESH_TOKEN_INVALID,
        'Refresh token has been reused; the session family was revoked.',
      );
    }

    if (existing.expiresAt.getTime() <= now.getTime()) {
      this.clearRefreshCookie(res);
      throw unauthenticated(API_ERROR_CODES.REFRESH_TOKEN_INVALID, 'Refresh token has expired.');
    }

    const user = await this.prisma.user.findFirst({
      where: { id: existing.userId, deletedAt: null },
    });
    if (!user) {
      await this.revokeFamily(existing.familyId, now);
      this.clearRefreshCookie(res);
      throw unauthenticated(API_ERROR_CODES.REFRESH_TOKEN_INVALID, 'Refresh token is invalid.');
    }

    const nextToken = this.tokens.generateOpaqueRefreshToken();
    const nextId = randomUUID();
    const rotated = await this.prisma.refreshToken.updateMany({
      where: { id: existing.id, revokedAt: null },
      data: { revokedAt: now, replacedByTokenId: nextId },
    });
    if (rotated.count !== 1) {
      await this.revokeFamily(existing.familyId, now);
      this.clearRefreshCookie(res);
      throw unauthenticated(
        API_ERROR_CODES.REFRESH_TOKEN_INVALID,
        'Refresh token has been reused; the session family was revoked.',
      );
    }

    await this.prisma.refreshToken.create({
      data: {
        id: nextId,
        userId: user.id,
        tokenHash: nextToken.hash,
        familyId: existing.familyId,
        expiresAt: existing.expiresAt,
      },
    });

    const remainingSeconds = Math.max(
      0,
      Math.floor((existing.expiresAt.getTime() - now.getTime()) / 1000),
    );
    this.setRefreshCookie(res, nextToken.token, remainingSeconds);
    const accessToken = this.tokens.signAccessToken(
      { sub: user.id, email: user.email, fam: existing.familyId },
      now,
    );
    return { accessToken, expiresIn: this.tokens.accessTtlSeconds };
  }

  async logout(auth: AuthUser, res: Response): Promise<void> {
    await this.revokeFamily(auth.familyId, new Date());
    this.clearRefreshCookie(res);
  }

  async logoutAll(auth: AuthUser, res: Response): Promise<void> {
    await this.prisma.refreshToken.updateMany({
      where: { userId: auth.userId, revokedAt: null },
      data: { revokedAt: new Date() },
    });
    this.clearRefreshCookie(res);
  }

  async me(userId: string): Promise<MeResponse> {
    const user = await this.prisma.user.findFirst({ where: { id: userId, deletedAt: null } });
    if (!user) {
      throw unauthenticated(API_ERROR_CODES.UNAUTHENTICATED, 'Account is no longer active.');
    }
    return { user: toUserDto(user) };
  }

  async updateProfile(userId: string, input: UpdateProfileInput): Promise<MeResponse> {
    const data: Prisma.UserUpdateInput = {};
    if (input.displayName !== undefined) data.displayName = input.displayName;
    if (input.timezone !== undefined) data.timezone = input.timezone;
    if (input.locale !== undefined) data.locale = input.locale;
    if (input.birthDate !== undefined) {
      data.birthDate = input.birthDate === null ? null : dateOnlyToUtc(input.birthDate);
    }
    if (input.appearance !== undefined) {
      data.themeMode = input.appearance.mode;
      data.accentColor = input.appearance.accent;
    }

    if (Object.keys(data).length === 0) {
      return this.me(userId);
    }
    const now = new Date();
    const { updated, birthDateChanged } = await this.prisma.$transaction(async (tx) => {
      const before = await tx.user.findUniqueOrThrow({
        where: { id: userId },
        select: { birthDate: true },
      });
      const after = await tx.user.update({ where: { id: userId }, data });
      const changed = formatDateOnly(before.birthDate) !== formatDateOnly(after.birthDate);
      if (changed) await this.calendarSync.removeUpcomingBirthdays(tx, userId, now);
      return { updated: after, birthDateChanged: changed };
    });
    if (birthDateChanged) {
      // Best effort: a failure here only delays the new birthday until the daily sync.
      await this.calendarSync.syncBirthdays(userId, now).catch((error: unknown) => {
        Logger.warn(
          `Birthday sync failed: ${error instanceof Error ? error.message : 'unknown error'}`,
          AuthService.name,
        );
      });
    }
    return { user: toUserDto(updated) };
  }

  async changePassword(auth: AuthUser, input: ChangePasswordInput): Promise<void> {
    const user = await this.prisma.user.findFirst({
      where: { id: auth.userId, deletedAt: null },
    });
    if (!user) {
      throw unauthenticated(API_ERROR_CODES.UNAUTHENTICATED, 'Account is no longer active.');
    }
    const valid = await this.safeVerify(user.passwordHash, input.currentPassword);
    if (!valid) {
      throw new ApiError(
        401,
        API_ERROR_CODES.INVALID_CREDENTIALS,
        'Current password is incorrect.',
      );
    }
    if (input.currentPassword === input.newPassword) {
      throw new ApiError(422, API_ERROR_CODES.VALIDATION_ERROR, 'Request validation failed.', {
        issues: [
          {
            path: 'newPassword',
            message: 'New password must be different from the current password',
            code: 'custom',
          },
        ],
      });
    }
    const passwordHash = await hash(input.newPassword, PASSWORD_HASH_OPTIONS);
    await this.prisma.$transaction([
      this.prisma.user.update({ where: { id: auth.userId }, data: { passwordHash } }),
      this.prisma.refreshToken.updateMany({
        where: { userId: auth.userId, familyId: { not: auth.familyId }, revokedAt: null },
        data: { revokedAt: new Date() },
      }),
    ]);
  }

  private async revokeFamily(familyId: string, at: Date): Promise<void> {
    await this.prisma.refreshToken.updateMany({
      where: { familyId, revokedAt: null },
      data: { revokedAt: at },
    });
  }

  private async safeVerify(storedHash: string, password: string): Promise<boolean> {
    try {
      return await verify(storedHash, password);
    } catch {
      return false;
    }
  }

  private setRefreshCookie(res: Response, token: string, maxAgeSeconds: number): void {
    res.setHeader('Set-Cookie', this.tokens.serializeRefreshCookie(token, maxAgeSeconds));
  }

  private clearRefreshCookie(res: Response): void {
    res.setHeader('Set-Cookie', this.tokens.clearRefreshCookie());
  }
}
