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
} from '@nestjs/common';
import {
  createEventDraftSchema,
  eventDraftListQuerySchema,
  updateEventDraftSchema,
  type AgentEventDraftDto,
  type AgentEventDraftListResponse,
  type ConfirmEventDraftResponse,
} from '@finmate/contracts';
import { parseInput, parseUuid } from '../../common/zod';
import { CurrentUser, type AuthUser } from '../auth/auth.decorators';
import { EventDraftsService } from './event-drafts.service';

@Controller('assistant/event-drafts')
export class EventDraftsController {
  constructor(private readonly drafts: EventDraftsService) {}

  @Post()
  @HttpCode(HttpStatus.CREATED)
  async create(@CurrentUser() user: AuthUser, @Body() body: unknown): Promise<AgentEventDraftDto> {
    return this.drafts.create(user.userId, parseInput(createEventDraftSchema, body));
  }

  @Get()
  async list(
    @CurrentUser() user: AuthUser,
    @Query() query: unknown,
  ): Promise<AgentEventDraftListResponse> {
    return this.drafts.list(user.userId, parseInput(eventDraftListQuerySchema, query));
  }

  @Get(':id')
  async get(@CurrentUser() user: AuthUser, @Param('id') id: string): Promise<AgentEventDraftDto> {
    return this.drafts.get(user.userId, parseUuid(id));
  }

  @Patch(':id')
  async update(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body() body: unknown,
  ): Promise<AgentEventDraftDto> {
    return this.drafts.update(user.userId, parseUuid(id), parseInput(updateEventDraftSchema, body));
  }

  @Post(':id/confirm')
  @HttpCode(HttpStatus.OK)
  async confirm(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
  ): Promise<ConfirmEventDraftResponse> {
    return this.drafts.confirm(user.userId, parseUuid(id));
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  async discard(@CurrentUser() user: AuthUser, @Param('id') id: string): Promise<void> {
    await this.drafts.discard(user.userId, parseUuid(id));
  }
}
