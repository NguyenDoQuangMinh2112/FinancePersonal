import { Body, Controller, HttpCode, HttpStatus, Post } from '@nestjs/common';
import {
  forecastSimulateSchema,
  type ForecastResponseDto,
} from '@finmate/contracts';
import { parseInput } from '../../common/zod';
import { CurrentUser, type AuthUser } from '../auth/auth.decorators';
import { ForecastService } from './forecast.service';

@Controller('forecast')
export class ForecastController {
  constructor(private readonly forecast: ForecastService) {}

  @Post('simulate')
  @HttpCode(HttpStatus.OK)
  simulate(
    @CurrentUser() user: AuthUser,
    @Body() body: unknown,
  ): Promise<ForecastResponseDto> {
    return this.forecast.simulate(user.userId, parseInput(forecastSimulateSchema, body));
  }
}
