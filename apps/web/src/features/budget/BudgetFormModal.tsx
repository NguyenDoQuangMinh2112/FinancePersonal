import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Copy, LoaderCircle, Plus, Save, Trash2 } from 'lucide-react';
import { daysInMonth, type CategoryDto } from '@finmate/contracts';
import { AlertBanner } from '@/components/ui/alert-banner';
import { Button } from '@/components/ui/button';
import { FieldMessage, FormField } from '@/components/ui/form-field';
import { InfoTooltip } from '@/components/ui/info-tooltip';
import { MoneyInput } from '@/components/ui/money-input';
import { Select } from '@/components/ui/select';
import { Modal } from '@/features/goals/components/Modal';
import { getApiErrorMessage } from '@/lib/api-client';
import { plannedPerDay } from './budget-preview';
import { digitsToMoneyString, formatMoneyDisplay } from './monthly-budget-format';

export interface BudgetFormInitialItem {
  categoryId: string;
  amountDigits: string;
}

export interface BudgetFormPayload {
  notes: string | null;
  items: Array<{ categoryId: string; plannedAmount: string }>;
}

interface BudgetFormModalProps {
  mode: 'create' | 'edit';
  year: number;
  month: number;
  categories: CategoryDto[];
  initialNotes: string | null;
  initialItems: BudgetFormInitialItem[];
  submitting: boolean;
  serverError: string | null;
  onClose: () => void;
  onSubmit: (payload: BudgetFormPayload) => void;
  /** Create mode only: loads the previous month's lines from the API (no money math here). */
  onCopyPrevious?: () => Promise<BudgetFormInitialItem[]>;
}

interface FormRow {
  key: number;
  categoryId: string;
  amountDigits: string;
}

interface RowErrors {
  categoryId?: string;
  amount?: string;
}

interface FormErrors {
  notes?: string;
  items?: string;
  rows: Record<number, RowErrors>;
}

// Matches the API: actuals are expense − refund per category, status thresholds in
// apps/api/src/modules/budgets/budgets.service.ts, reminders in notifications/notification-engine.service.ts.
const AFTER_SAVE_NOTE =
  'FinMate tự cộng tiền đã chi (trừ hoàn tiền) của từng danh mục để so với kế hoạch: từ 80% là “Gần giới hạn”, trên 100% là “Vượt”, kèm nhắc trong chuông thông báo. Ngân sách tháng hiện tại cũng hiện ở thẻ “Ngân sách còn lại” trên Dashboard. Số dư tài khoản không thay đổi.';

// Row keys only need to be unique within one open form.
let rowKeySequence = 0;
const nextRowKey = () => ++rowKeySequence;

function toInitialRows(initialItems: BudgetFormInitialItem[]): FormRow[] {
  const rows = initialItems.map((item) => ({
    key: nextRowKey(),
    categoryId: item.categoryId,
    amountDigits: item.amountDigits,
  }));
  if (rows.length === 0) {
    rows.push({ key: nextRowKey(), categoryId: '', amountDigits: '' });
  }
  return rows;
}

/**
 * Create/edit dialog for a monthly budget. Money values stay as raw digits in
 * the inputs and are sent as canonical API money strings ("3000000.00").
 */
export function BudgetFormModal({
  mode,
  year,
  month,
  categories,
  initialNotes,
  initialItems,
  submitting,
  serverError,
  onClose,
  onSubmit,
  onCopyPrevious,
}: BudgetFormModalProps) {
  const [notes, setNotes] = useState(initialNotes ?? '');
  // Archived categories are rejected by the API, so their lines start unselected.
  const isActiveCategory = (id: string) => categories.some((category) => category.id === id);
  const [rows, setRows] = useState<FormRow[]>(() =>
    toInitialRows(
      initialItems.map((item) =>
        isActiveCategory(item.categoryId) ? item : { ...item, categoryId: '' },
      ),
    ),
  );
  const [errors, setErrors] = useState<FormErrors>({ rows: {} });
  const [copying, setCopying] = useState(false);
  const [copyNote, setCopyNote] = useState<string | null>(() =>
    initialItems.some((item) => !isActiveCategory(item.categoryId))
      ? 'Một số danh mục trong ngân sách đã được lưu trữ — hãy chọn danh mục khác hoặc xoá dòng đó.'
      : null,
  );
  const formRef = useRef<HTMLFormElement>(null);
  const [failedSubmits, setFailedSubmits] = useState(0);

  // After a rejected submit, move focus to the first field with an error (DESIGN_SYSTEM §6.2).
  useEffect(() => {
    if (failedSubmits > 0) {
      formRef.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus();
    }
  }, [failedSubmits]);

  const previewLines = rows.flatMap((row) => {
    const category = categories.find((item) => item.id === row.categoryId);
    const perDay = plannedPerDay(row.amountDigits, year, month);
    return category && perDay ? [{ key: row.key, name: category.name, perDay }] : [];
  });

  const copyPrevious = async () => {
    if (!onCopyPrevious || copying) return;
    setCopying(true);
    setCopyNote(null);
    try {
      const items = await onCopyPrevious();
      // Archived categories would be rejected by the API, so only active ones are copied.
      const usable = items.filter((item) => isActiveCategory(item.categoryId));
      if (usable.length === 0) {
        setCopyNote(
          items.length === 0
            ? 'Tháng trước chưa có ngân sách để sao chép.'
            : 'Các danh mục của tháng trước không còn hoạt động.',
        );
        return;
      }
      setRows(toInitialRows(usable));
      setErrors((current) => ({ notes: current.notes, rows: {} }));
      setCopyNote(`Đã sao chép ${usable.length} danh mục từ tháng trước.`);
    } catch (error) {
      setCopyNote(getApiErrorMessage(error, 'Không thể tải ngân sách tháng trước.'));
    } finally {
      setCopying(false);
    }
  };

  const title =
    mode === 'create'
      ? `Tạo ngân sách tháng ${month} năm ${year}`
      : `Chỉnh sửa ngân sách tháng ${month} năm ${year}`;

  const addRow = () => {
    if (rows.length >= 100 || rows.length >= categories.length) return;
    setRows((current) => [...current, { key: nextRowKey(), categoryId: '', amountDigits: '' }]);
    setErrors((current) => ({ ...current, items: undefined, rows: {} }));
  };

  const removeRow = (key: number) => {
    setRows((current) =>
      current.length <= 1 ? current : current.filter((row) => row.key !== key),
    );
    setErrors((current) => ({ ...current, items: undefined, rows: {} }));
  };

  const updateRow = (key: number, patch: Partial<Pick<FormRow, 'categoryId' | 'amountDigits'>>) => {
    setRows((current) => current.map((row) => (row.key === key ? { ...row, ...patch } : row)));
    setErrors((current) =>
      Object.keys(current.rows).length > 0 || current.items
        ? { notes: current.notes, rows: {} }
        : current,
    );
  };

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (submitting) return;

    const nextErrors: FormErrors = { rows: {} };
    if (notes.length > 500) {
      nextErrors.notes = 'Ghi chú tối đa 500 ký tự.';
    }

    if (rows.length === 0) {
      nextErrors.items = 'Thêm ít nhất một khoản chi trong tháng.';
    }

    const counts = new Map<string, number>();
    for (const row of rows) {
      if (!row.categoryId) continue;
      counts.set(row.categoryId, (counts.get(row.categoryId) ?? 0) + 1);
    }

    for (const row of rows) {
      const rowErrors: RowErrors = {};
      if (!row.categoryId) {
        rowErrors.categoryId = 'Chọn danh mục chi tiêu.';
      } else if ((counts.get(row.categoryId) ?? 0) > 1) {
        rowErrors.categoryId = 'Danh mục này đã được chọn ở khoản khác.';
      }

      if (!row.amountDigits || /^0+$/.test(row.amountDigits)) {
        rowErrors.amount = 'Nhập số tiền kế hoạch lớn hơn 0đ.';
      } else if (row.amountDigits.length > 16) {
        rowErrors.amount = 'Số tiền kế hoạch quá lớn.';
      }

      if (rowErrors.categoryId || rowErrors.amount) {
        nextErrors.rows[row.key] = rowErrors;
      }
    }

    if (Object.keys(nextErrors.rows).length > 0) {
      nextErrors.items = 'Vui lòng kiểm tra lại các khoản chi trong tháng.';
    }

    setErrors(nextErrors);
    if (nextErrors.notes || nextErrors.items) {
      setFailedSubmits((count) => count + 1);
      return;
    }

    const trimmedNotes = notes.trim();
    onSubmit({
      notes: trimmedNotes ? trimmedNotes : null,
      items: rows.map((row) => ({
        categoryId: row.categoryId,
        plannedAmount: digitsToMoneyString(row.amountDigits),
      })),
    });
  };

  const canAddRow = rows.length < 100 && rows.length < categories.length;

  return (
    <Modal
      title={title}
      description="Đặt số tiền kế hoạch cho từng danh mục chi tiêu trong tháng."
      onClose={onClose}
      size="lg"
    >
      <form ref={formRef} noValidate onSubmit={handleSubmit} className="space-y-5">
        {serverError ? (
          <AlertBanner tone="danger" role="alert">
            {serverError}
          </AlertBanner>
        ) : null}

        {categories.length === 0 ? (
          <AlertBanner tone="warning">
            Chưa có danh mục chi tiêu nào đang hoạt động. Hãy tạo danh mục trước khi lập ngân sách
            tháng.
          </AlertBanner>
        ) : null}

        <FormField
          id="budget-notes"
          label="Ghi chú"
          hint={
            <>
              Không bắt buộc. Hiện trong thẻ ngân sách để bạn nhớ kế hoạch của tháng.{' '}
              <span className="tabular-nums">{notes.length}/500 ký tự.</span>
            </>
          }
          error={errors.notes}
        >
          {(field) => (
            <textarea
              {...field}
              value={notes}
              onChange={(event) => {
                setNotes(event.target.value);
                setErrors((current) => ({ ...current, notes: undefined }));
              }}
              rows={3}
              maxLength={500}
              placeholder="Ví dụ: Tháng có sinh nhật mẹ, hạn chế ăn ngoài"
              className="flex min-h-[88px] w-full rounded-control border border-input bg-card px-3 py-2 text-sm text-text-primary shadow-[0_1px_2px_rgba(23,37,65,0.03)] transition-colors duration-150 placeholder:text-text-tertiary focus-visible:border-primary focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-[rgba(79,125,243,0.22)] aria-invalid:border-danger aria-invalid:focus-visible:ring-[rgba(241,107,120,0.24)]"
            />
          )}
        </FormField>

        <div
          role="group"
          aria-labelledby="budget-items-heading"
          aria-describedby={
            errors.items ? 'budget-items-help budget-items-error' : 'budget-items-help'
          }
          className="space-y-3"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1">
              <h3 id="budget-items-heading" className="text-sm font-semibold text-navy-950">
                Các khoản chi trong tháng
              </h3>
              <InfoTooltip label="Giải thích: Các khoản chi trong tháng">
                Mỗi danh mục chỉ chọn một lần. Khoản chi ở danh mục không có trong danh sách vẫn
                được ghi nhận và hiện riêng ở dòng “Chi tiêu chưa có trong ngân sách”.
              </InfoTooltip>
            </div>
            <div className="flex items-center gap-2">
              <span className="text-xs tabular-nums text-text-secondary">
                {rows.length} danh mục
              </span>
              {onCopyPrevious ? (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => void copyPrevious()}
                  disabled={copying || submitting}
                >
                  {copying ? (
                    <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
                  ) : (
                    <Copy className="size-4" aria-hidden="true" />
                  )}
                  Sao chép từ tháng trước
                </Button>
              ) : null}
            </div>
          </div>

          <p id="budget-items-help" className="text-xs leading-[18px] text-text-secondary">
            Mỗi dòng: chọn một danh mục chi tiêu và nhập số tiền tối đa bạn định chi cho nó trong
            tháng.
          </p>

          {copyNote ? (
            <p aria-live="polite" className="text-xs leading-4 text-text-secondary">
              {copyNote}
            </p>
          ) : null}

          <FieldMessage id="budget-items-error" message={errors.items} />

          <div className="space-y-3">
            {rows.map((row, index) => {
              const rowErrors = errors.rows[row.key];
              const position = index + 1;

              return (
                <div
                  key={row.key}
                  className="rounded-inner border border-border bg-surface-subtle/60 p-3"
                >
                  <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,190px)_auto] sm:items-start">
                    <FormField
                      id={`budget-item-category-${row.key}`}
                      label="Danh mục"
                      required
                      error={rowErrors?.categoryId}
                    >
                      {(field) => (
                        <Select
                          {...field}
                          aria-label={`Danh mục khoản ${position}`}
                          value={row.categoryId}
                          onChange={(event) => {
                            updateRow(row.key, { categoryId: event.target.value });
                          }}
                          disabled={submitting}
                        >
                          <option value="">Chọn danh mục</option>
                          {categories.map((category) => {
                            const selectedElsewhere = rows.some(
                              (other) => other.key !== row.key && other.categoryId === category.id,
                            );
                            return (
                              <option
                                key={category.id}
                                value={category.id}
                                disabled={selectedElsewhere}
                              >
                                {category.name}
                              </option>
                            );
                          })}
                        </Select>
                      )}
                    </FormField>

                    <FormField
                      id={`budget-item-amount-${row.key}`}
                      label="Số tiền kế hoạch"
                      required
                      error={rowErrors?.amount}
                    >
                      {(field) => (
                        <MoneyInput
                          {...field}
                          aria-label={`Số tiền kế hoạch khoản ${position}`}
                          value={row.amountDigits}
                          onValueChange={(digits) => {
                            updateRow(row.key, { amountDigits: digits });
                          }}
                          placeholder="3.000.000"
                          disabled={submitting}
                        />
                      )}
                    </FormField>

                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      aria-label={`Xoá khoản ${position}`}
                      onClick={() => {
                        removeRow(row.key);
                      }}
                      disabled={rows.length <= 1 || submitting}
                      className="self-end text-text-secondary hover:bg-danger-bg hover:text-danger-text sm:mt-[26px]"
                    >
                      <Trash2 className="size-4" aria-hidden="true" />
                    </Button>
                  </div>
                </div>
              );
            })}
          </div>

          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={addRow}
            disabled={!canAddRow || submitting}
            className="w-full sm:w-auto"
          >
            <Plus className="size-4" aria-hidden="true" />
            Thêm khoản chi
          </Button>
        </div>

        <AlertBanner tone="info" title={previewLines.length > 0 ? 'Xem trước' : 'Sau khi lưu'}>
          {previewLines.length > 0 ? (
            <>
              <p>
                Tháng {month}/{year} có {daysInMonth(year, month)} ngày. Chia đều, mỗi ngày bạn chi
                được khoảng:
              </p>
              <ul className="mt-1 space-y-0.5">
                {previewLines.map((line) => (
                  <li key={line.key}>
                    {line.name}:{' '}
                    <span className="font-semibold tabular-nums">
                      {formatMoneyDisplay(line.perDay)}/ngày
                    </span>
                  </li>
                ))}
              </ul>
              <p className="mt-1.5">
                <span className="font-semibold">Sau khi lưu:</span> {AFTER_SAVE_NOTE}
              </p>
            </>
          ) : (
            AFTER_SAVE_NOTE
          )}
        </AlertBanner>

        <div className="flex flex-col-reverse gap-2 border-t border-border pt-4 sm:flex-row sm:justify-end">
          <Button type="button" variant="secondary" onClick={onClose} disabled={submitting}>
            Hủy
          </Button>
          <Button type="submit" disabled={submitting} className="sm:min-w-[150px]">
            {submitting ? (
              <>
                <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
                Đang lưu…
              </>
            ) : (
              <>
                <Save className="size-4" aria-hidden="true" />
                {mode === 'create' ? 'Tạo ngân sách' : 'Lưu thay đổi'}
              </>
            )}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
