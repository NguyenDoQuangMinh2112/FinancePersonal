import { Body, Controller, Get, HttpCode, HttpStatus, Post, Query } from '@nestjs/common';
import {
  holidayCatalogQuerySchema,
  holidayImportSchema,
  type HolidayCatalogResponse,
  type HolidayImportResponse,
} from '@finmate/contracts';
import { parseInput } from '../../common/zod';
import { CurrentUser, type AuthUser } from '../auth/auth.decorators';
import { HolidayCatalogService } from './holiday-catalog.service';

@Controller('calendar/holidays')
export class CalendarHolidaysController {
  constructor(private readonly holidays: HolidayCatalogService) {}

  @Get()
  async list(
    @CurrentUser() user: AuthUser,
    @Query() query: unknown,
  ): Promise<HolidayCatalogResponse> {
    return this.holidays.list(user.userId, parseInput(holidayCatalogQuerySchema, query));
  }

  @Post('import')
  @HttpCode(HttpStatus.CREATED)
  async import(
    @CurrentUser() user: AuthUser,
    @Body() body: unknown,
  ): Promise<HolidayImportResponse> {
    return this.holidays.import(user.userId, parseInput(holidayImportSchema, body));
  }
}
