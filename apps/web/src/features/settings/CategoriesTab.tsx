import { useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type {
  CategoryDto,
  CategoryKind,
  CreateCategoryInput,
  UpdateCategoryInput,
} from '@finmate/contracts';
import {
  Archive,
  ArchiveRestore,
  LoaderCircle,
  Pencil,
  Plus,
  Save,
  Tag,
  Trash2,
} from 'lucide-react';
import { DataLoadState } from '@/components/layout/DataLoadState';
import { AlertBanner } from '@/components/ui/alert-banner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select } from '@/components/ui/select';
import { FieldError } from '@/features/goals/components/FieldError';
import { Modal } from '@/features/goals/components/Modal';
import { getApiErrorMessage } from '@/lib/api-client';
import { cn } from '@/lib/utils';
import { categoryKindLabel } from './format';
import {
  createCategory,
  deleteCategory,
  fetchCategories,
  invalidateCategoryConsumers,
  updateCategory,
} from './settings-api';

interface CategoriesTabProps {
  onNotify: (message: string) => void;
}

type KindFilter = 'ALL' | CategoryKind;

interface CategoryFormErrors {
  name?: string;
  icon?: string;
  color?: string;
}

const COLOR_PATTERN = /^#[0-9A-Fa-f]{6}$/;

interface CategoryFormModalProps {
  category: CategoryDto | null;
  onClose: () => void;
  onNotify: (message: string) => void;
}

function CategoryFormModal({ category, onClose, onNotify }: CategoryFormModalProps) {
  const queryClient = useQueryClient();
  const isEdit = category !== null;
  const [kind, setKind] = useState<CategoryKind>(category?.kind ?? 'EXPENSE');
  const [name, setName] = useState(category?.name ?? '');
  const [icon, setIcon] = useState(category?.icon ?? '');
  const [color, setColor] = useState(category?.color ?? '');
  const [errors, setErrors] = useState<CategoryFormErrors>({});
  const [serverError, setServerError] = useState<string | null>(null);

  const saveMutation = useMutation({
    mutationFn: (
      payload:
        | { mode: 'create'; input: CreateCategoryInput }
        | { mode: 'edit'; id: string; input: UpdateCategoryInput },
    ) =>
      payload.mode === 'create'
        ? createCategory(payload.input)
        : updateCategory(payload.id, payload.input),
    onSuccess: (_data, variables) => {
      invalidateCategoryConsumers(queryClient);
      onNotify(variables.mode === 'create' ? 'Đã thêm danh mục.' : 'Đã cập nhật danh mục.');
      onClose();
    },
  });

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const trimmedName = name.trim();
    const trimmedIcon = icon.trim();
    const trimmedColor = color.trim();
    const nextErrors: CategoryFormErrors = {};

    if (!trimmedName) {
      nextErrors.name = 'Vui lòng nhập tên danh mục.';
    } else if (trimmedName.length > 40) {
      nextErrors.name = 'Tên danh mục không được vượt quá 40 ký tự.';
    }
    if (trimmedIcon.length > 40) {
      nextErrors.icon = 'Biểu tượng không được vượt quá 40 ký tự.';
    }
    if (trimmedColor && !COLOR_PATTERN.test(trimmedColor)) {
      nextErrors.color = 'Màu phải có dạng #RRGGBB (ví dụ #4F7DF3).';
    }

    setErrors(nextErrors);
    setServerError(null);
    if (Object.keys(nextErrors).length > 0) return;

    try {
      if (category) {
        await saveMutation.mutateAsync({
          mode: 'edit',
          id: category.id,
          input: {
            name: trimmedName,
            icon: trimmedIcon || null,
            color: trimmedColor || null,
          },
        });
      } else {
        await saveMutation.mutateAsync({
          mode: 'create',
          input: {
            kind,
            name: trimmedName,
            icon: trimmedIcon || null,
            color: trimmedColor || null,
          },
        });
      }
    } catch (error) {
      setServerError(getApiErrorMessage(error, 'Không thể lưu danh mục. Vui lòng thử lại.'));
    }
  };

  const colorPreview = COLOR_PATTERN.test(color.trim()) ? color.trim() : null;

  return (
    <Modal
      title={isEdit ? 'Sửa danh mục' : 'Thêm danh mục'}
      description="Danh mục giúp phân loại giao dịch thu và chi."
      onClose={onClose}
    >
      <form noValidate onSubmit={handleSubmit} className="space-y-4">
        {serverError ? (
          <AlertBanner tone="danger" role="alert">
            {serverError}
          </AlertBanner>
        ) : null}

        <div className="space-y-1.5">
          <Label htmlFor="category-kind">
            Loại danh mục{' '}
            <span aria-hidden="true" className="text-danger">
              *
            </span>
          </Label>
          <Select
            id="category-kind"
            value={kind}
            disabled={isEdit}
            onChange={(event) => {
              setKind(event.target.value as CategoryKind);
            }}
            aria-describedby={isEdit ? 'category-kind-helper' : undefined}
          >
            <option value="EXPENSE">Chi tiêu</option>
            <option value="INCOME">Thu nhập</option>
          </Select>
          {isEdit ? (
            <p id="category-kind-helper" className="text-xs leading-4 text-text-tertiary">
              Không thể đổi loại danh mục sau khi tạo.
            </p>
          ) : null}
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="category-name">
            Tên danh mục{' '}
            <span aria-hidden="true" className="text-danger">
              *
            </span>
          </Label>
          <Input
            id="category-name"
            value={name}
            onChange={(event) => {
              setName(event.target.value);
            }}
            placeholder="Ví dụ: Ăn uống"
            autoFocus
            aria-required="true"
            aria-invalid={errors.name ? true : undefined}
            aria-describedby={errors.name ? 'category-name-error' : undefined}
          />
          <FieldError id="category-name-error" message={errors.name} />
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="category-icon">Biểu tượng (tuỳ chọn)</Label>
            <Input
              id="category-icon"
              value={icon}
              onChange={(event) => {
                setIcon(event.target.value);
              }}
              placeholder="Ví dụ: 🍔 hoặc food"
              aria-invalid={errors.icon ? true : undefined}
              aria-describedby={errors.icon ? 'category-icon-error' : undefined}
            />
            <FieldError id="category-icon-error" message={errors.icon} />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="category-color">Màu (tuỳ chọn)</Label>
            <div className="flex items-center gap-2">
              <span
                aria-hidden="true"
                className="flex size-10 shrink-0 items-center justify-center rounded-control border border-border bg-surface-subtle"
              >
                <span
                  className="size-5 rounded-full border border-border"
                  style={{ backgroundColor: colorPreview ?? 'var(--surface-track)' }}
                />
              </span>
              <Input
                id="category-color"
                value={color}
                onChange={(event) => {
                  setColor(event.target.value);
                }}
                placeholder="#4F7DF3"
                aria-invalid={errors.color ? true : undefined}
                aria-describedby={errors.color ? 'category-color-error' : undefined}
              />
            </div>
            <FieldError id="category-color-error" message={errors.color} />
          </div>
        </div>

        <div className="flex flex-col-reverse gap-2 border-t border-border pt-4 sm:flex-row sm:justify-end">
          <Button
            type="button"
            variant="secondary"
            onClick={onClose}
            disabled={saveMutation.isPending}
          >
            Hủy
          </Button>
          <Button type="submit" disabled={saveMutation.isPending} className="sm:min-w-[140px]">
            {saveMutation.isPending ? (
              <>
                <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
                Đang lưu…
              </>
            ) : (
              <>
                <Save className="size-4" aria-hidden="true" />
                Lưu danh mục
              </>
            )}
          </Button>
        </div>
      </form>
    </Modal>
  );
}

export function CategoriesTab({ onNotify }: CategoriesTabProps) {
  const queryClient = useQueryClient();
  const [kindFilter, setKindFilter] = useState<KindFilter>('ALL');
  const [showArchived, setShowArchived] = useState(false);
  const [formCategory, setFormCategory] = useState<CategoryDto | null | undefined>(undefined);
  const [deleteTarget, setDeleteTarget] = useState<CategoryDto | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const categoriesQuery = useQuery({
    queryKey: ['categories'],
    queryFn: fetchCategories,
    staleTime: 30_000,
  });

  const archiveMutation = useMutation({
    mutationFn: ({ id, isArchived }: { id: string; isArchived: boolean }) =>
      updateCategory(id, { isArchived }),
    onSuccess: (_data, variables) => {
      invalidateCategoryConsumers(queryClient);
      onNotify(variables.isArchived ? 'Đã lưu trữ danh mục.' : 'Đã khôi phục danh mục.');
    },
    onError: (error) => {
      onNotify(getApiErrorMessage(error, 'Không thể cập nhật danh mục. Vui lòng thử lại.'));
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => deleteCategory(id),
    onSuccess: () => {
      invalidateCategoryConsumers(queryClient);
      setDeleteTarget(null);
      setDeleteError(null);
      onNotify('Đã xoá danh mục.');
    },
    onError: (error) => {
      setDeleteError(getApiErrorMessage(error, 'Không thể xoá danh mục. Vui lòng thử lại.'));
    },
  });

  const closeDeleteModal = () => {
    if (deleteMutation.isPending) return;
    setDeleteTarget(null);
    setDeleteError(null);
  };

  const categories = categoriesQuery.data?.data ?? [];
  const visibleCategories = categories.filter((category) => {
    if (kindFilter !== 'ALL' && category.kind !== kindFilter) return false;
    if (!showArchived && category.isArchived) return false;
    return true;
  });

  const loading = categoriesQuery.isLoading;
  const loadError = categoriesQuery.isError
    ? getApiErrorMessage(categoriesQuery.error, 'Không thể tải danh mục. Vui lòng thử lại.')
    : null;

  return (
    <div className="space-y-5">
      <section
        aria-labelledby="settings-categories-heading"
        className="rounded-card border border-border bg-card p-4 shadow-card sm:p-6"
      >
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-2.5">
            <span
              className="flex size-9 shrink-0 items-center justify-center rounded-inner bg-info-bg text-primary"
              aria-hidden="true"
            >
              <Tag className="size-[18px]" strokeWidth={2} />
            </span>
            <div>
              <h2
                id="settings-categories-heading"
                className="font-display text-[17px] font-bold leading-6 tracking-[-0.015em] text-navy-950"
              >
                Danh mục
              </h2>
              <p className="text-[12px] leading-4 text-text-secondary">
                Quản lý danh mục thu nhập và chi tiêu dùng để phân loại giao dịch.
              </p>
            </div>
          </div>
          <Button type="button" onClick={() => setFormCategory(null)} className="w-full sm:w-auto">
            <Plus className="size-4" aria-hidden="true" />
            Thêm danh mục
          </Button>
        </div>

        <div className="mt-4 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <div className="space-y-1.5 sm:w-56">
            <Label htmlFor="categories-kind-filter">Loại danh mục</Label>
            <Select
              id="categories-kind-filter"
              value={kindFilter}
              onChange={(event) => {
                setKindFilter(event.target.value as KindFilter);
              }}
            >
              <option value="ALL">Tất cả</option>
              <option value="INCOME">Thu nhập</option>
              <option value="EXPENSE">Chi tiêu</option>
            </Select>
          </div>
          <label className="flex cursor-pointer items-center gap-2 pb-2.5 text-sm text-text-secondary">
            <input
              type="checkbox"
              checked={showArchived}
              onChange={(event) => {
                setShowArchived(event.target.checked);
              }}
              className="size-4 shrink-0 accent-[var(--blue-500)]"
            />
            Hiện danh mục đã lưu trữ
          </label>
        </div>
      </section>

      {loadError ? (
        <DataLoadState error={loadError} onRetry={() => void categoriesQuery.refetch()} />
      ) : loading ? (
        <DataLoadState loading label="Đang tải danh mục…" />
      ) : (
        <section
          aria-label="Danh sách danh mục"
          className="rounded-card border border-border bg-card shadow-card"
        >
          {visibleCategories.length === 0 ? (
            <div className="px-5 py-10 text-center">
              <p className="text-sm font-semibold text-navy-950">Không có danh mục nào</p>
              <p className="mx-auto mt-1 max-w-md text-[12.5px] leading-5 text-text-secondary">
                Thử đổi bộ lọc hoặc thêm danh mục mới để bắt đầu phân loại giao dịch.
              </p>
            </div>
          ) : (
            <ul className="divide-y divide-border">
              {visibleCategories.map((category) => {
                const archivePending =
                  archiveMutation.isPending && archiveMutation.variables?.id === category.id;
                return (
                  <li
                    key={category.id}
                    className="flex flex-col gap-3 px-4 py-3.5 sm:flex-row sm:items-center sm:justify-between sm:px-6"
                  >
                    <div className="flex min-w-0 items-start gap-3">
                      <span
                        aria-hidden={category.icon ? undefined : true}
                        className="mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-inner border border-border text-base"
                        style={{
                          backgroundColor: category.color ? `${category.color}1f` : undefined,
                        }}
                      >
                        {category.icon ? (
                          category.icon
                        ) : (
                          <span
                            className="size-3 rounded-full"
                            style={{ backgroundColor: category.color ?? 'var(--blue-500)' }}
                          />
                        )}
                      </span>
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="break-words text-sm font-semibold text-navy-950">
                            {category.name}
                          </span>
                          <span
                            className={cn(
                              'rounded-pill px-2 py-0.5 text-[11px] font-semibold',
                              category.kind === 'INCOME'
                                ? 'bg-success-bg text-success-text'
                                : 'bg-warning-bg text-warning-text',
                            )}
                          >
                            {categoryKindLabel(category.kind)}
                          </span>
                          {category.isSystem ? (
                            <span
                              title="Danh mục hệ thống"
                              className="rounded-pill bg-surface-subtle px-2 py-0.5 text-[11px] font-medium text-text-secondary"
                            >
                              Mặc định
                            </span>
                          ) : null}
                          {category.isArchived ? (
                            <span className="rounded-pill bg-warning-bg px-2 py-0.5 text-[11px] font-medium text-warning-text">
                              Đã lưu trữ
                            </span>
                          ) : null}
                        </div>
                        <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-[12px] text-text-tertiary">
                          <span className="inline-flex items-center gap-1.5">
                            <span
                              aria-hidden="true"
                              className="size-3 rounded-full border border-border"
                              style={{
                                backgroundColor: category.color ?? 'var(--surface-track)',
                              }}
                            />
                            {category.color ?? 'Chưa chọn màu'}
                          </span>
                          {category.icon ? <span>Biểu tượng: {category.icon}</span> : null}
                        </div>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        aria-label={`Sửa danh mục ${category.name}`}
                        onClick={() => setFormCategory(category)}
                      >
                        <Pencil className="size-4" aria-hidden="true" />
                        Sửa
                      </Button>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        aria-label={
                          category.isArchived
                            ? `Khôi phục danh mục ${category.name}`
                            : `Lưu trữ danh mục ${category.name}`
                        }
                        title={
                          category.isSystem
                            ? 'Không thể lưu trữ danh mục mặc định của hệ thống.'
                            : undefined
                        }
                        disabled={category.isSystem || archivePending}
                        onClick={() => {
                          archiveMutation.mutate({
                            id: category.id,
                            isArchived: !category.isArchived,
                          });
                        }}
                      >
                        {archivePending ? (
                          <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
                        ) : category.isArchived ? (
                          <ArchiveRestore className="size-4" aria-hidden="true" />
                        ) : (
                          <Archive className="size-4" aria-hidden="true" />
                        )}
                        {category.isArchived ? 'Khôi phục' : 'Lưu trữ'}
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        className="text-danger-text hover:bg-danger-bg"
                        aria-label={`Xoá danh mục ${category.name}`}
                        title={
                          category.isSystem
                            ? 'Không thể xoá danh mục mặc định của hệ thống.'
                            : undefined
                        }
                        disabled={category.isSystem || deleteMutation.isPending}
                        onClick={() => {
                          setDeleteError(null);
                          setDeleteTarget(category);
                        }}
                      >
                        <Trash2 className="size-4" aria-hidden="true" />
                        Xoá
                      </Button>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      )}

      {formCategory !== undefined ? (
        <CategoryFormModal
          category={formCategory}
          onClose={() => setFormCategory(undefined)}
          onNotify={onNotify}
        />
      ) : null}

      {deleteTarget ? (
        <Modal title="Xoá danh mục?" onClose={closeDeleteModal}>
          <p className="text-sm leading-6 text-text-secondary">
            Bạn có chắc muốn xoá{' '}
            <span className="font-semibold text-navy-950">“{deleteTarget.name}”</span>? Thao tác này
            không thể hoàn tác. Nếu danh mục đã được dùng, bạn có thể lưu trữ thay vì xoá.
          </p>
          {deleteError ? (
            <div className="mt-3">
              <AlertBanner tone="danger" role="alert">
                {deleteError}
              </AlertBanner>
            </div>
          ) : null}
          <div className="mt-5 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <Button
              type="button"
              variant="secondary"
              onClick={closeDeleteModal}
              disabled={deleteMutation.isPending}
            >
              Giữ lại
            </Button>
            <Button
              type="button"
              variant="destructive"
              disabled={deleteMutation.isPending}
              onClick={() => {
                setDeleteError(null);
                deleteMutation.mutate(deleteTarget.id);
              }}
            >
              {deleteMutation.isPending ? (
                <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
              ) : (
                <Trash2 className="size-4" aria-hidden="true" />
              )}
              Xoá danh mục
            </Button>
          </div>
        </Modal>
      ) : null}
    </div>
  );
}
