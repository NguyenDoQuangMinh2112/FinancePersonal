import { CanActivate, ExecutionContext, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { API_ERROR_CODES } from '@finmate/contracts';
import { unauthenticated } from '../../common/api-error';
import { IS_PUBLIC_KEY, type AuthenticatedRequest } from './auth.decorators';
import { TokenService } from './token.service';

@Injectable()
export class AuthGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly tokens: TokenService,
  ) {}

  canActivate(context: ExecutionContext): boolean {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (isPublic) return true;

    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();
    const header = request.headers.authorization;
    if (!header || !/^Bearer\s+\S+$/i.test(header)) {
      throw unauthenticated(API_ERROR_CODES.UNAUTHENTICATED, 'Authentication required.');
    }
    const token = header.replace(/^Bearer\s+/i, '').trim();
    const payload = this.tokens.verifyAccessToken(token);
    request.user = {
      userId: payload.sub,
      email: payload.email,
      familyId: payload.fam,
    };
    return true;
  }
}
