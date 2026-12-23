import { useEffect, useRef, useState, type FormEvent } from 'react';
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
import { CategoryIcon } from '@/components/ui/category-icon';
import { FormField } from '@/components/ui/form-field';
import { InfoTooltip } from '@/components/ui/info-tooltip';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select } from '@/components/ui/select';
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

/** The colored icon tile of a category row; the form reuses it as a live preview. */
function CategoryTile({
  icon,
  color,
  className,
}: {
  icon: string | null;
  color: string | null;
  className: string;
}) {
  const glyph = icon?.trim();
  return (
    <span
      aria-hidden="true"
      className={cn(
        'flex shrink-0 items-center justify-center rounded-inner border border-border text-base',
        className,
      )}
      style={{ backgroundColor: color ? `${color}1f` : undefined, color: color ?? undefined }}
    >
      {glyph ? (
        <CategoryIcon icon={glyph} />
      ) : (
        <span
          className="size-3 rounded-full"
          style={{ backgroundColor: color ?? 'var(--blue-500)' }}
        />
      )}
    </span>
  );
}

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
  const formRef = useRef<HTMLFormElement>(null);

  // Errors only change on submit: move focus to the first invalid field (DESIGN_SYSTEM §6.2).
  useEffect(() => {
    formRef.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus();
  }, [errors]);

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
      <form ref={formRef} noValidate onSubmit={handleSubmit} className="space-y-4">
        {serverError ? (
          <AlertBanner tone="danger" role="alert">
            {serverError}
          </AlertBanner>
        ) : null}

        <FormField
          id="category-kind"
          label="Loại danh mục"
          required
          hint={
            isEdit
              ? 'Không thể đổi loại danh mục sau khi tạo.'
              : 'Chi tiêu cho khoản tiền ra (dùng được khi lập ngân sách), Thu nhập cho khoản tiền vào.'
          }
        >
          {(field) => (
            <Select
              {...field}
              value={kind}
              disabled={isEdit}
              onChange={(event) => {
                setKind(event.target.value as CategoryKind);
              }}
            >
              <option value="EXPENSE">Chi tiêu</option>
              <option value="INCOME">Thu nhập</option>
            </Select>
          )}
        </FormField>

        <FormField
          id="category-name"
          label="Tên danh mục"
          required
          hint="Hiện khi bạn chọn danh mục cho giao dịch và trong báo cáo; không trùng tên danh mục cùng loại."
          error={errors.name}
        >
          {(field) => (
            <Input
              {...field}
              value={name}
              onChange={(event) => {
                setName(event.target.value);
              }}
              placeholder="Ví dụ: Ăn uống"
              autoFocus
            />
          )}
        </FormField>

        <div className="grid gap-4 sm:grid-cols-2">
          <FormField
            id="category-icon"
            label="Biểu tượng (tuỳ chọn)"
            hint="Một emoji hiện cạnh tên danh mục; ô bên trái là bản xem trước. Danh mục mặc định dùng biểu tượng có sẵn như “utensils”."
            error={errors.icon}
          >
            {(field) => (
              <div className="flex items-center gap-2">
                <CategoryTile icon={icon} color={colorPreview} className="size-10" />
                <Input
                  {...field}
                  value={icon}
                  onChange={(event) => {
                    setIcon(event.target.value);
                  }}
                  placeholder="Ví dụ: 🍔"
                />
              </div>
            )}
          </FormField>

          <FormField
            id="category-color"
            label="Màu (tuỳ chọn)"
            hint="Mã màu dạng #RRGGBB, tô chấm màu của danh mục trong Ngân sách và Báo cáo."
            error={errors.color}
          >
            {(field) => (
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
                  {...field}
                  value={color}
                  onChange={(event) => {
                    setColor(event.target.value);
                  }}
                  placeholder="#4F7DF3"
                />
              </div>
            )}
          </FormField>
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
              <div className="flex items-center gap-1">
                <h2
                  id="settings-categories-heading"
                  className="font-display text-[17px] font-bold leading-6 tracking-[-0.015em] text-navy-950"
                >
                  Danh mục
                </h2>
                <InfoTooltip label="Giải thích: Mặc định, lưu trữ và xoá danh mục">
                  Danh mục “Mặc định” có sẵn từ đầu: đổi được tên, biểu tượng, màu nhưng không lưu
                  trữ hay xoá được. “Lưu trữ” để ngừng dùng danh mục cho giao dịch mới mà vẫn giữ
                  lịch sử. Chỉ xoá được danh mục chưa được dùng ở đâu.
                </InfoTooltip>
              </div>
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
                      <CategoryTile
                        icon={category.icon}
                        color={category.color}
                        className="mt-0.5 size-9"
                      />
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
