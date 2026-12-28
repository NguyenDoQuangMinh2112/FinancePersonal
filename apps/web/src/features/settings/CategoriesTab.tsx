import { tr } from '@/lib/i18n';
import { useEffect, useRef, useState, type CSSProperties, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type {
  CategoryDto,
  CategoryKind,
  CreateCategoryInput,
  UpdateCategoryInput,
} from '@finmate/contracts';
import { Archive, ArchiveRestore, LoaderCircle, Pencil, Plus, Save, Trash2 } from 'lucide-react';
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

/** Icon-only on phones and in the narrow two-column range; aria-label and title name the button. */
const SECONDARY_LABEL = 'hidden sm:inline xl:hidden 2xl:inline';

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
        color && 'data-tint',
        className,
      )}
      style={color ? ({ '--tint': color } as CSSProperties) : undefined}
    >
      {glyph ? (
        <CategoryIcon icon={glyph} />
      ) : (
        <span
          className="size-3 rounded-full"
          style={{ backgroundColor: color ?? 'var(--category-other)' }}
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
      onNotify(variables.mode === 'create' ? tr('Đã thêm danh mục.') : tr('Đã cập nhật danh mục.'));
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
      nextErrors.name = tr('Vui lòng nhập tên danh mục.');
    } else if (trimmedName.length > 40) {
      nextErrors.name = tr('Tên danh mục không được vượt quá 40 ký tự.');
    }
    if (trimmedIcon.length > 40) {
      nextErrors.icon = tr('Biểu tượng không được vượt quá 40 ký tự.');
    }
    if (trimmedColor && !COLOR_PATTERN.test(trimmedColor)) {
      nextErrors.color = tr('Màu phải có dạng #RRGGBB (ví dụ #4F7DF3).');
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
      setServerError(getApiErrorMessage(error, tr('Không thể lưu danh mục. Vui lòng thử lại.')));
    }
  };

  const colorPreview = COLOR_PATTERN.test(color.trim()) ? color.trim() : null;

  return (
    <Modal
      title={isEdit ? tr('Sửa danh mục') : tr('Thêm danh mục')}
      description={tr('Danh mục giúp phân loại giao dịch thu và chi.')}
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
          label={tr('Loại danh mục')}
          required
          hint={
            isEdit
              ? tr('Không thể đổi loại danh mục sau khi tạo.')
              : tr(
                  'Chi tiêu cho khoản tiền ra (dùng được khi lập ngân sách), Thu nhập cho khoản tiền vào.',
                )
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
              <option value="EXPENSE">{tr('Chi tiêu')}</option>
              <option value="INCOME">{tr('Thu nhập')}</option>
            </Select>
          )}
        </FormField>

        <FormField
          id="category-name"
          label={tr('Tên danh mục')}
          required
          hint={tr(
            'Hiện khi bạn chọn danh mục cho giao dịch và trong báo cáo; không trùng tên danh mục cùng loại.',
          )}
          error={errors.name}
        >
          {(field) => (
            <Input
              {...field}
              value={name}
              onChange={(event) => {
                setName(event.target.value);
              }}
              placeholder={tr('Ví dụ: Ăn uống')}
              autoFocus
            />
          )}
        </FormField>

        <div className="grid gap-4 sm:grid-cols-2">
          <FormField
            id="category-icon"
            label={tr('Biểu tượng (tuỳ chọn)')}
            hint={tr(
              'Một emoji hiện cạnh tên danh mục; ô bên trái là bản xem trước. Danh mục mặc định dùng biểu tượng có sẵn như “utensils”.',
            )}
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
                  placeholder={tr('Ví dụ: 🍔')}
                />
              </div>
            )}
          </FormField>

          <FormField
            id="category-color"
            label={tr('Màu (tuỳ chọn)')}
            hint={tr('Mã màu dạng #RRGGBB, tô chấm màu của danh mục trong Ngân sách và Báo cáo.')}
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
            {tr('Hủy')}
          </Button>
          <Button type="submit" disabled={saveMutation.isPending} className="sm:min-w-[140px]">
            {saveMutation.isPending ? (
              <>
                <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
                {tr('Đang lưu…')}
              </>
            ) : (
              <>
                <Save className="size-4" aria-hidden="true" />
                {tr('Lưu danh mục')}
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
      onNotify(variables.isArchived ? tr('Đã lưu trữ danh mục.') : tr('Đã khôi phục danh mục.'));
    },
    onError: (error) => {
      onNotify(getApiErrorMessage(error, tr('Không thể cập nhật danh mục. Vui lòng thử lại.')));
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => deleteCategory(id),
    onSuccess: () => {
      invalidateCategoryConsumers(queryClient);
      setDeleteTarget(null);
      setDeleteError(null);
      onNotify(tr('Đã xoá danh mục.'));
    },
    onError: (error) => {
      setDeleteError(getApiErrorMessage(error, tr('Không thể xoá danh mục. Vui lòng thử lại.')));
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
  const groups = (['EXPENSE', 'INCOME'] as const)
    .map((kind) => ({ kind, items: visibleCategories.filter((item) => item.kind === kind) }))
    .filter((group) => group.items.length > 0);

  const loading = categoriesQuery.isLoading;
  const loadError = categoriesQuery.isError
    ? getApiErrorMessage(categoriesQuery.error, tr('Không thể tải danh mục. Vui lòng thử lại.'))
    : null;

  return (
    <div className="space-y-5">
      {/* Heading and filter sit on the page; only the list below is a card. */}
      <section aria-labelledby="settings-categories-heading">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <div className="flex items-center gap-1">
              <h2
                id="settings-categories-heading"
                className="font-display text-[17px] font-bold leading-6 tracking-[-0.015em] text-navy-950"
              >
                {tr('Danh mục')}
              </h2>
              <InfoTooltip label={tr('Giải thích: Mặc định, lưu trữ và xoá danh mục')}>
                {tr(
                  'Danh mục “Mặc định” có sẵn từ đầu: đổi được tên, biểu tượng, màu nhưng không lưu trữ hay xoá được. “Lưu trữ” để ngừng dùng danh mục cho giao dịch mới mà vẫn giữ lịch sử. Chỉ xoá được danh mục chưa được dùng ở đâu.',
                )}
              </InfoTooltip>
            </div>
            <p className="text-[12.5px] leading-5 text-text-secondary">
              {tr('Quản lý danh mục thu nhập và chi tiêu dùng để phân loại giao dịch.')}
            </p>
          </div>
          <Button type="button" onClick={() => setFormCategory(null)} className="w-full sm:w-auto">
            <Plus className="size-4" aria-hidden="true" />
            {tr('Thêm danh mục')}
          </Button>
        </div>

        <div className="mt-3 flex flex-wrap items-center gap-x-6 gap-y-1">
          <div className="flex items-center gap-2">
            <Label htmlFor="categories-kind-filter" className="shrink-0">
              {tr('Loại danh mục')}
            </Label>
            <Select
              id="categories-kind-filter"
              wrapperClassName="w-36"
              value={kindFilter}
              onChange={(event) => {
                setKindFilter(event.target.value as KindFilter);
              }}
            >
              <option value="ALL">{tr('Tất cả')}</option>
              <option value="INCOME">{tr('Thu nhập')}</option>
              <option value="EXPENSE">{tr('Chi tiêu')}</option>
            </Select>
          </div>
          <label className="flex min-h-11 cursor-pointer items-center gap-2 text-sm text-text-secondary lg:min-h-10">
            <input
              type="checkbox"
              checked={showArchived}
              onChange={(event) => {
                setShowArchived(event.target.checked);
              }}
              className="size-4 shrink-0 accent-primary"
            />
            {tr('Hiện danh mục đã lưu trữ')}
          </label>
        </div>
      </section>

      {loadError ? (
        <DataLoadState error={loadError} onRetry={() => void categoriesQuery.refetch()} />
      ) : loading ? (
        <DataLoadState loading label={tr('Đang tải danh mục…')} />
      ) : (
        <section
          aria-label={tr('Danh sách danh mục')}
          className="grid items-start gap-5 xl:grid-cols-2"
        >
          {visibleCategories.length === 0 ? (
            <div className="rounded-card border border-border bg-card px-5 py-10 text-center xl:col-span-2">
              <p className="text-sm font-semibold text-navy-950">{tr('Không có danh mục nào')}</p>
              <p className="mx-auto mt-1 max-w-md text-[12.5px] leading-5 text-text-secondary">
                {tr('Thử đổi bộ lọc hoặc thêm danh mục mới để bắt đầu phân loại giao dịch.')}
              </p>
            </div>
          ) : (
            groups.map((group) => (
              <div key={group.kind} className="rounded-card border border-border bg-card">
                <h3 className="px-4 py-3 font-display text-[15px] font-bold text-navy-950 sm:px-5">
                  {categoryKindLabel(group.kind)}
                </h3>
                <ul className="divide-y divide-border border-t border-border">
                  {group.items.map((category) => {
                    const archivePending =
                      archiveMutation.isPending && archiveMutation.variables?.id === category.id;
                    return (
                      <li
                        key={category.id}
                        className="flex items-center justify-between gap-2 px-4 py-2 sm:px-5"
                      >
                        <div className="flex min-w-0 items-center gap-3">
                          <CategoryTile
                            icon={category.icon}
                            color={category.color}
                            className="size-9"
                          />
                          <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-0.5">
                            <span className="min-w-0 break-words text-sm font-semibold text-navy-950">
                              {category.name}
                            </span>
                            {category.isSystem ? (
                              <span
                                title={tr('Danh mục hệ thống')}
                                className="rounded-control border border-border px-2 py-0.5 text-[11px] font-medium text-text-secondary"
                              >
                                {tr('Mặc định')}
                              </span>
                            ) : null}
                            {category.isArchived ? (
                              <span className="rounded-control bg-warning-bg px-2 py-0.5 text-[11px] font-medium text-warning-text">
                                {tr('Đã lưu trữ')}
                              </span>
                            ) : null}
                          </div>
                        </div>

                        <div className="flex shrink-0 items-center lg:gap-1">
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            aria-label={tr('Sửa danh mục {0}', category.name)}
                            title={tr('Sửa')}
                            onClick={() => setFormCategory(category)}
                          >
                            <Pencil className="size-4" aria-hidden="true" />
                            <span className="hidden sm:inline">{tr('Sửa')}</span>
                          </Button>
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            aria-label={
                              category.isArchived
                                ? tr('Khôi phục danh mục {0}', category.name)
                                : tr('Lưu trữ danh mục {0}', category.name)
                            }
                            title={
                              category.isSystem
                                ? tr('Không thể lưu trữ danh mục mặc định của hệ thống.')
                                : category.isArchived
                                  ? tr('Khôi phục')
                                  : tr('Lưu trữ')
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
                            <span className={SECONDARY_LABEL}>
                              {category.isArchived ? tr('Khôi phục') : tr('Lưu trữ')}
                            </span>
                          </Button>
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            className="text-danger-text hover:bg-danger-bg"
                            aria-label={tr('Xoá danh mục {0}', category.name)}
                            title={
                              category.isSystem
                                ? tr('Không thể xoá danh mục mặc định của hệ thống.')
                                : tr('Xoá')
                            }
                            disabled={category.isSystem || deleteMutation.isPending}
                            onClick={() => {
                              setDeleteError(null);
                              setDeleteTarget(category);
                            }}
                          >
                            <Trash2 className="size-4" aria-hidden="true" />
                            <span className={SECONDARY_LABEL}>{tr('Xoá')}</span>
                          </Button>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              </div>
            ))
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
        <Modal title={tr('Xoá danh mục?')} onClose={closeDeleteModal}>
          <p className="text-sm leading-6 text-text-secondary">
            {tr('Bạn có chắc muốn xoá ')}
            <span className="font-semibold text-navy-950">“{deleteTarget.name}”</span>
            {tr(
              '? Thao tác này không thể hoàn tác. Nếu danh mục đã được dùng, bạn có thể lưu trữ thay vì xoá.',
            )}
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
              {tr('Giữ lại')}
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
              {tr('Xoá danh mục')}
            </Button>
          </div>
        </Modal>
      ) : null}
    </div>
  );
}
