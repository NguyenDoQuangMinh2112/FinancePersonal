import { randomUUID } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import type { Category, Prisma } from '@prisma/client';
import {
  API_ERROR_CODES,
  type CategoryDto,
  type CategoryListQuery,
  type CreateCategoryInput,
  type UpdateCategoryInput,
} from '@finmate/contracts';
import { ActivityService } from '../../common/activity.service';
import { conflict, notFound, unprocessable } from '../../common/api-error';
import { PrismaService } from '../../infrastructure/prisma/prisma.service';

export function toCategoryDto(category: Category): CategoryDto {
  return {
    id: category.id,
    kind: category.kind,
    name: category.name,
    icon: category.icon,
    color: category.color,
    isSystem: category.isSystem,
    isArchived: category.isArchived,
    sortOrder: category.sortOrder,
    createdAt: category.createdAt.toISOString(),
    updatedAt: category.updatedAt.toISOString(),
  };
}

@Injectable()
export class CategoriesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly activity: ActivityService,
  ) {}

  async list(userId: string, query: CategoryListQuery): Promise<{ data: CategoryDto[] }> {
    const where: Prisma.CategoryWhereInput = { userId };
    if (query.kind) where.kind = query.kind;
    if (!query.includeArchived) where.isArchived = false;

    const categories = await this.prisma.category.findMany({
      where,
      orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
    });
    return { data: categories.map(toCategoryDto) };
  }

  async create(userId: string, input: CreateCategoryInput): Promise<CategoryDto> {
    await this.assertNameAvailable(userId, input.kind, input.name);
    const max = await this.prisma.category.aggregate({
      where: { userId, kind: input.kind },
      _max: { sortOrder: true },
    });
    const created = await this.prisma.category.create({
      data: {
        id: randomUUID(),
        userId,
        kind: input.kind,
        name: input.name,
        icon: input.icon ?? null,
        color: input.color ?? null,
        isSystem: false,
        sortOrder: (max._max.sortOrder ?? -1) + 1,
      },
    });
    await this.activity.logDirect({
      userId,
      action: 'category.created',
      entityType: 'category',
      entityId: created.id,
      summary: `Created category ${created.name}`,
    });
    return toCategoryDto(created);
  }

  async update(userId: string, id: string, input: UpdateCategoryInput): Promise<CategoryDto> {
    const existing = await this.prisma.category.findFirst({ where: { id, userId } });
    if (!existing) throw notFound();

    if (input.isArchived === true && existing.isSystem) {
      throw unprocessable(
        API_ERROR_CODES.CATEGORY_SYSTEM_PROTECTED,
        'System categories cannot be archived.',
      );
    }
    if (input.name !== undefined) {
      await this.assertNameAvailable(userId, existing.kind, input.name, id);
    }

    const data: Prisma.CategoryUpdateInput = {};
    if (input.name !== undefined) data.name = input.name;
    if (input.icon !== undefined) data.icon = input.icon;
    if (input.color !== undefined) data.color = input.color;
    if (input.isArchived !== undefined) {
      data.isArchived = input.isArchived;
      data.archivedAt = input.isArchived ? (existing.archivedAt ?? new Date()) : null;
    }

    const updated = await this.prisma.category.update({ where: { id, userId }, data });
    return toCategoryDto(updated);
  }

  async remove(userId: string, id: string): Promise<void> {
    const existing = await this.prisma.category.findFirst({ where: { id, userId } });
    if (!existing) throw notFound();
    if (existing.isSystem) {
      throw unprocessable(
        API_ERROR_CODES.CATEGORY_SYSTEM_PROTECTED,
        'System categories cannot be deleted.',
      );
    }

    // Every FK to categories is ON DELETE RESTRICT, so any reference must block the delete here.
    const counts = await Promise.all([
      this.prisma.transaction.count({ where: { userId, categoryId: id } }),
      this.prisma.eventExpense.count({ where: { userId, categoryId: id } }),
      this.prisma.budgetItem.count({ where: { userId, categoryId: id } }),
      this.prisma.recurringTransaction.count({ where: { userId, categoryId: id } }),
    ]);
    if (counts.some((count) => count > 0)) {
      throw conflict(
        API_ERROR_CODES.CATEGORY_IN_USE,
        'Category is referenced by existing records; archive it instead.',
      );
    }

    await this.prisma.category.delete({ where: { id, userId } });
    await this.activity.logDirect({
      userId,
      action: 'category.deleted',
      entityType: 'category',
      entityId: id,
      summary: `Deleted category ${existing.name}`,
    });
  }

  private async assertNameAvailable(
    userId: string,
    kind: 'INCOME' | 'EXPENSE',
    name: string,
    excludeId?: string,
  ): Promise<void> {
    const duplicate = await this.prisma.category.findFirst({
      where: {
        userId,
        kind,
        name: { equals: name, mode: 'insensitive' },
        ...(excludeId ? { id: { not: excludeId } } : {}),
      },
      select: { id: true },
    });
    if (duplicate) {
      throw conflict(
        API_ERROR_CODES.CATEGORY_NAME_TAKEN,
        'A category with this name already exists for the same kind.',
      );
    }
  }
}
