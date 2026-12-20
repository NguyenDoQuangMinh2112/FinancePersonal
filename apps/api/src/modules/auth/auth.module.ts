import { Module } from '@nestjs/common';
import { AuthController, UsersController } from './auth.controller';
import { AuthService } from './auth.service';
import { RateLimitService } from './rate-limit.service';
import { TokenService } from './token.service';

@Module({
  controllers: [AuthController, UsersController],
  providers: [AuthService, TokenService, RateLimitService],
  exports: [TokenService, RateLimitService],
})
export class AuthModule {}
