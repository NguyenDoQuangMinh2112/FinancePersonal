import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
  Query,
  Req,
} from '@nestjs/common';
import type { Request } from 'express';
import {
  createChecklistItemSchema,
  createEventExpenseSchema,
  createEventSchema,
  createExpenseFromLineSchema,
  createScheduleItemSchema,
  eventListQuerySchema,
  holidayPlanRequestSchema,
  linkTransactionSchema,
  upcomingHolidaysQuerySchema,
  updateChecklistItemSchema,
  updateEventExpenseSchema,
  updateEventSchema,
  updateScheduleItemSchema,
  type EventChecklistItemDto,
  type EventCostLineDto,
  type EventDetailDto,
  type EventListResponse,
  type EventScheduleItemDto,
  type HolidayPlanResponse,
  type TransactionDetailDto,
  type UpcomingHolidaysResponse,
} from '@finmate/contracts';
import { ConfigService } from '@nestjs/config';
import type { AppEnv } from '../../config/env';
import { requestIdFor } from '../../common/error.filter';
import { parseInput, parseUuid } from '../../common/zod';
import { CurrentUser, type AuthUser } from '../auth/auth.decorators';
import { aiRateLimitRules } from '../auth/ai-rate-limit';
import { RateLimitService } from '../auth/rate-limit.service';
import { EventsHolidayService } from './events-holiday.service';
import { EventsService } from './events.service';

@Controller('events')
export class EventsController {
  constructor(
    private readonly events: EventsService,
    private readonly holidays: EventsHolidayService,
    private readonly rateLimits: RateLimitService,
    private readonly config: ConfigService<AppEnv, true>,
  ) {}

  @Get()
  async list(@CurrentUser() user: AuthUser, @Query() query: unknown): Promise<EventListResponse> {
    return this.events.list(user.userId, parseInput(eventListQuerySchema, query));
  }

  @Post()
  @HttpCode(HttpStatus.CREATED)
  async create(@CurrentUser() user: AuthUser, @Body() body: unknown): Promise<EventDetailDto> {
    return this.events.create(user.userId, parseInput(createEventSchema, body));
  }

  @Get('upcoming-holidays')
  async upcomingHolidays(
    @CurrentUser() user: AuthUser,
    @Query() query: unknown,
  ): Promise<UpcomingHolidaysResponse> {
    const parsed = parseInput(upcomingHolidaysQuerySchema, query);
    return this.holidays.listUpcoming(user.userId, parsed.days);
  }

  @Post('ai-plan-holiday')
  @HttpCode(HttpStatus.OK)
  async planHoliday(
    @CurrentUser() user: AuthUser,
    @Body() body: unknown,
    @Req() req: Request,
  ): Promise<HolidayPlanResponse> {
    this.rateLimits.consumeRules(user.userId, aiRateLimitRules(this.config, 'ai:plan-holiday'));
    return this.holidays.planHoliday(
      user.userId,
      parseInput(holidayPlanRequestSchema, body),
      requestIdFor(req),
    );
  }

  @Get(':id')
  async get(@CurrentUser() user: AuthUser, @Param('id') id: string): Promise<EventDetailDto> {
    return this.events.get(user.userId, parseUuid(id, 'id'));
  }

  @Patch(':id')
  async update(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body() body: unknown,
  ): Promise<EventDetailDto> {
    return this.events.update(
      user.userId,
      parseUuid(id, 'id'),
      parseInput(updateEventSchema, body),
    );
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  async remove(@CurrentUser() user: AuthUser, @Param('id') id: string): Promise<void> {
    await this.events.remove(user.userId, parseUuid(id, 'id'));
  }

  @Post(':id/expenses')
  @HttpCode(HttpStatus.CREATED)
  async createExpense(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body() body: unknown,
  ): Promise<EventCostLineDto> {
    return this.events.createExpense(
      user.userId,
      parseUuid(id, 'id'),
      parseInput(createEventExpenseSchema, body),
    );
  }

  @Post(':id/schedule')
  @HttpCode(HttpStatus.CREATED)
  async createScheduleItem(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body() body: unknown,
  ): Promise<EventScheduleItemDto> {
    return this.events.createScheduleItem(
      user.userId,
      parseUuid(id, 'id'),
      parseInput(createScheduleItemSchema, body),
    );
  }

  @Post(':id/checklist')
  @HttpCode(HttpStatus.CREATED)
  async createChecklistItem(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body() body: unknown,
  ): Promise<EventChecklistItemDto> {
    return this.events.createChecklistItem(
      user.userId,
      parseUuid(id, 'id'),
      parseInput(createChecklistItemSchema, body),
    );
  }
}

@Controller('event-expenses')
export class EventExpensesController {
  constructor(private readonly events: EventsService) {}

  @Patch(':id')
  async update(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body() body: unknown,
  ): Promise<EventCostLineDto> {
    return this.events.updateExpense(
      user.userId,
      parseUuid(id, 'id'),
      parseInput(updateEventExpenseSchema, body),
    );
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  async remove(@CurrentUser() user: AuthUser, @Param('id') id: string): Promise<void> {
    await this.events.removeExpense(user.userId, parseUuid(id, 'id'));
  }

  @Post(':id/link-transaction')
  @HttpCode(HttpStatus.OK)
  async linkTransaction(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body() body: unknown,
  ): Promise<EventCostLineDto> {
    const input = parseInput(linkTransactionSchema, body);
    return this.events.linkTransaction(user.userId, parseUuid(id, 'id'), input.transactionId);
  }

  @Delete(':id/link')
  async unlinkTransaction(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
  ): Promise<EventCostLineDto> {
    return this.events.unlinkTransaction(user.userId, parseUuid(id, 'id'));
  }

  @Post(':id/create-transaction')
  @HttpCode(HttpStatus.CREATED)
  async createTransaction(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body() body: unknown,
  ): Promise<{ expenseLine: EventCostLineDto; transaction: TransactionDetailDto }> {
    return this.events.createTransactionForExpense(
      user.userId,
      parseUuid(id, 'id'),
      parseInput(createExpenseFromLineSchema, body),
    );
  }
}

@Controller('event-schedule')
export class EventScheduleController {
  constructor(private readonly events: EventsService) {}

  @Patch(':id')
  async update(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body() body: unknown,
  ): Promise<EventScheduleItemDto> {
    return this.events.updateScheduleItem(
      user.userId,
      parseUuid(id, 'id'),
      parseInput(updateScheduleItemSchema, body),
    );
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  async remove(@CurrentUser() user: AuthUser, @Param('id') id: string): Promise<void> {
    await this.events.removeScheduleItem(user.userId, parseUuid(id, 'id'));
  }
}

@Controller('event-checklist')
export class EventChecklistController {
  constructor(private readonly events: EventsService) {}

  @Patch(':id')
  async update(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body() body: unknown,
  ): Promise<EventChecklistItemDto> {
    return this.events.updateChecklistItem(
      user.userId,
      parseUuid(id, 'id'),
      parseInput(updateChecklistItemSchema, body),
    );
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  async remove(@CurrentUser() user: AuthUser, @Param('id') id: string): Promise<void> {
    await this.events.removeChecklistItem(user.userId, parseUuid(id, 'id'));
  }
}
