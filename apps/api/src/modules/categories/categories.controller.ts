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
  categoryListQuerySchema,
  createCategorySchema,
  updateCategorySchema,
  type CategoryDto,
} from '@finmate/contracts';
import { parseInput, parseUuid } from '../../common/zod';
import { CurrentUser, type AuthUser } from '../auth/auth.decorators';
import { CategoriesService } from './categories.service';

@Controller('categories')
export class CategoriesController {
  constructor(private readonly categories: CategoriesService) {}

  @Get()
  async list(
    @CurrentUser() user: AuthUser,
    @Query() query: unknown,
  ): Promise<{ data: CategoryDto[] }> {
    const parsed = parseInput(categoryListQuerySchema, query);
    return this.categories.list(user.userId, parsed);
  }

  @Post()
  @HttpCode(HttpStatus.CREATED)
  async create(@CurrentUser() user: AuthUser, @Body() body: unknown): Promise<CategoryDto> {
    const input = parseInput(createCategorySchema, body);
    return this.categories.create(user.userId, input);
  }

  @Patch(':id')
  async update(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body() body: unknown,
  ): Promise<CategoryDto> {
    const categoryId = parseUuid(id, 'id');
    const input = parseInput(updateCategorySchema, body);
    return this.categories.update(user.userId, categoryId, input);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  async remove(@CurrentUser() user: AuthUser, @Param('id') id: string): Promise<void> {
    const categoryId = parseUuid(id, 'id');
    await this.categories.remove(user.userId, categoryId);
  }
}
