import { z } from 'zod';

/** Per-user category contracts (docs/API_SPECIFICATION.md §3). */

export const CATEGORY_KINDS = ['INCOME', 'EXPENSE'] as const;
export type CategoryKind = (typeof CATEGORY_KINDS)[number];
export const categoryKindSchema = z.enum(CATEGORY_KINDS);

const categoryNameSchema = z.string().trim().min(1).max(40);
const categoryIconSchema = z.string().trim().min(1).max(40);
const categoryColorSchema = z.string().regex(/^#[0-9A-Fa-f]{6}$/, 'Expected a #RRGGBB color');

export const categoryListQuerySchema = z.object({
  kind: z.preprocess(
    (value) => (value === '' ? undefined : value),
    categoryKindSchema.optional(),
  ),
  includeArchived: z
    .enum(['true', 'false'])
    .optional()
    .transform((value) => value === 'true'),
});
export type CategoryListQuery = z.infer<typeof categoryListQuerySchema>;

export const createCategorySchema = z.object({
  kind: categoryKindSchema,
  name: categoryNameSchema,
  icon: categoryIconSchema.nullable().optional(),
  color: categoryColorSchema.nullable().optional(),
});
export type CreateCategoryInput = z.infer<typeof createCategorySchema>;

export const updateCategorySchema = z.object({
  name: categoryNameSchema.optional(),
  icon: categoryIconSchema.nullable().optional(),
  color: categoryColorSchema.nullable().optional(),
  isArchived: z.boolean().optional(),
});
export type UpdateCategoryInput = z.infer<typeof updateCategorySchema>;

export interface CategoryDto {
  id: string;
  kind: CategoryKind;
  name: string;
  icon: string | null;
  color: string | null;
  isSystem: boolean;
  isArchived: boolean;
  sortOrder: number;
  createdAt: string;
  updatedAt: string;
}

/** Minimal category reference embedded in other DTOs. */
export interface CategoryRefDto {
  id: string;
  name: string;
  icon: string | null;
  color: string | null;
}
