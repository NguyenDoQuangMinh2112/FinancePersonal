import { tr } from '@/lib/i18n';
import { useState, type FormEvent } from 'react';
import { Save } from 'lucide-react';
import { AlertBanner } from '@/components/ui/alert-banner';
import { Button } from '@/components/ui/button';
import { FormField } from '@/components/ui/form-field';
import { Input } from '@/components/ui/input';
import { MoneyInput } from '@/components/ui/money-input';
import { Select } from '@/components/ui/select';
import { formatVnd } from '@/features/dashboard/format';
import { Modal } from '@/features/goals/components/Modal';
import type { CalendarEvent } from '@/features/calendar/types';
import { createPreviewId } from '@/lib/preview-id';
import { isValidDateKey } from '@/features/calendar/date-utils';
import { getApiErrorMessage } from '@/lib/api-client';
import { USE_PREVIEW_STORES } from '@/lib/runtime-mode';
import { plannedTotalAfterSave } from '../shopping-calculations';
import {
  SHOPPING_PRIORITY_OPTIONS,
  type ShoppingItem,
  type ShoppingPriority,
  type ShoppingStatus,
} from '../types';

export interface ItemFormDialogProps {
  item: ShoppingItem | null;
  events: CalendarEvent[];
  savingsGoals: ReadonlyArray<{ id: string; name: string }>;
  defaultEventId?: string | null;
  /** Current "Tổng dự kiến" (estimates of all PLANNED items), for the after-save preview. */
  plannedTotal: number;
  onClose: () => void;
  onSubmit: (item: ShoppingItem) => void | Promise<void>;
}

interface FormErrors {
  name?: string;
  url?: string;
  price?: string;
  date?: string;
}

const TEXTAREA_CLASS =
  'w-full rounded-control border border-input bg-card px-3 py-2 text-sm text-text-primary transition-colors duration-150 placeholder:text-text-tertiary focus-visible:border-primary';

const MAX_MONEY = 1_000_000_000_000;

/** Create/edit dialog for planned purchases. Purchased items keep their price and event link locked. */
export function ItemFormDialog({
  item,
  events,
  savingsGoals,
  defaultEventId,
  plannedTotal,
  onClose,
  onSubmit,
}: ItemFormDialogProps) {
  const purchased = item?.status === 'PURCHASED';
  const apiMode = !USE_PREVIEW_STORES;
  const [name, setName] = useState(item?.name ?? '');
  const [url, setUrl] = useState(item?.url ?? '');
  const [digits, setDigits] = useState(item ? String(item.estimatedPrice) : '');
  const [plannedDate, setPlannedDate] = useState(item?.plannedDate ?? '');
  const [priority, setPriority] = useState<ShoppingPriority>(item?.priority ?? 'MEDIUM');
  const [eventId, setEventId] = useState(item?.eventId ?? defaultEventId ?? '');
  const [savingsGoalId, setSavingsGoalId] = useState(item?.savingsGoalId ?? '');
  const [status, setStatus] = useState<ShoppingStatus>(
    item?.status === 'CANCELLED' ? 'CANCELLED' : 'PLANNED',
  );
  const [notes, setNotes] = useState(item?.notes ?? '');
  const [errors, setErrors] = useState<FormErrors>({});
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  const handleSubmit = async (submitEvent: FormEvent<HTMLFormElement>) => {
    submitEvent.preventDefault();
    const nextErrors: FormErrors = {};
    const trimmedName = name.trim();
    const trimmedUrl = url.trim();
    const amount = Number(digits);

    if (!trimmedName) nextErrors.name = tr('Nhập tên món đồ.');
    if (trimmedUrl && !/^https?:\/\/\S+$/i.test(trimmedUrl)) {
      nextErrors.url = tr('Đường dẫn cần bắt đầu bằng http:// hoặc https://.');
    }
    if (!digits || !Number.isFinite(amount) || amount <= 0) {
      nextErrors.price = tr('Nhập giá dự kiến lớn hơn 0đ.');
    } else if (amount > MAX_MONEY) {
      nextErrors.price = tr('Giá tối đa là 1.000.000.000.000đ.');
    }
    if (plannedDate && !isValidDateKey(plannedDate)) {
      nextErrors.date = tr('Chọn ngày dự kiến hợp lệ.');
    }

    setErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) return;

    const next: ShoppingItem = {
      id: item?.id ?? createPreviewId('shop'),
      name: trimmedName,
      ...(trimmedUrl ? { url: trimmedUrl } : {}),
      estimatedPrice: Math.round(amount),
      actualPrice: purchased ? (item?.actualPrice ?? Math.round(amount)) : null,
      plannedDate: plannedDate || null,
      priority,
      eventId: purchased ? (item?.eventId ?? null) : eventId || null,
      savingsGoalId: apiMode ? null : savingsGoalId || null,
      ...(notes.trim() ? { notes: notes.trim() } : {}),
      status: purchased ? 'PURCHASED' : status,
      purchasedAt: purchased ? (item?.purchasedAt ?? null) : null,
      ...(item?.eventCostLineId ? { eventCostLineId: item.eventCostLineId } : {}),
      createdAt: item?.createdAt ?? new Date().toISOString(),
    };
    setSubmitError(null);
    setSubmitting(true);
    try {
      await onSubmit(next);
    } catch (error) {
      setSubmitError(
        getApiErrorMessage(error, tr('Không thể lưu món đồ. Vui lòng kiểm tra lại và thử lại.')),
      );
    } finally {
      setSubmitting(false);
    }
  };

  const price = Number(digits);
  const priceValid =
    digits !== '' && Number.isSafeInteger(price) && price > 0 && price <= MAX_MONEY;
  const totalAfter = priceValid
    ? plannedTotalAfterSave(plannedTotal, item, purchased ? 'PURCHASED' : status, price)
    : null;

  return (
    <Modal
      title={item ? tr('Sửa món đồ') : tr('Thêm món đồ')}
      description={tr(
        'Món đang lên kế hoạch chỉ là dự tính, chưa trừ vào số dư cho tới khi bạn đánh dấu đã mua.',
      )}
      onClose={onClose}
      size="lg"
    >
      <form noValidate onSubmit={handleSubmit} className="space-y-4">
        <FormField
          id="item-name"
          label={tr('Tên món đồ')}
          required
          hint={tr('Tên dễ nhận ra; khi bạn đánh dấu đã mua, tên này cũng là mô tả của khoản chi.')}
          error={errors.name}
        >
          {(field) => (
            <Input
              {...field}
              value={name}
              onChange={(changeEvent) => {
                setName(changeEvent.target.value);
              }}
              placeholder={tr('Ví dụ: Máy lọc không khí')}
              autoFocus
            />
          )}
        </FormField>

        <div className="grid gap-4 sm:grid-cols-2">
          <FormField
            id="item-price"
            label={tr('Giá dự kiến')}
            required
            hint={tr('Số tiền bạn dự tính chi, dùng để tính “Tổng dự kiến”.')}
            error={errors.price}
          >
            {(field) => (
              <MoneyInput
                {...field}
                value={digits}
                onValueChange={setDigits}
                placeholder="8.000.000"
              />
            )}
          </FormField>
          <FormField
            id="item-date"
            label={tr('Ngày dự kiến mua')}
            hint={
              apiMode && purchased
                ? tr('Đã mua nên không đổi được ngày dự kiến.')
                : tr(
                    'Không bắt buộc. Đến ngày này bạn sẽ được nhắc; quá ngày mà chưa mua, món hiện “Quá hạn”.',
                  )
            }
            error={errors.date}
          >
            {(field) => (
              <Input
                {...field}
                type="date"
                value={plannedDate}
                disabled={apiMode && purchased}
                onChange={(changeEvent) => {
                  setPlannedDate(changeEvent.target.value);
                }}
              />
            )}
          </FormField>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <FormField
            id="item-priority"
            label={tr('Ưu tiên')}
            hint={tr('Giúp bạn sắp xếp, lọc và thấy món nào cần mua trước.')}
          >
            {(field) => (
              <Select
                {...field}
                value={priority}
                disabled={apiMode && purchased}
                onChange={(changeEvent) => {
                  setPriority(changeEvent.target.value as ShoppingPriority);
                }}
              >
                {SHOPPING_PRIORITY_OPTIONS.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </Select>
            )}
          </FormField>
          {purchased ? (
            <FormField
              id="item-status"
              label={tr('Trạng thái')}
              hint={tr('Dùng “Hoàn tác mua” trong danh sách để đổi trạng thái.')}
            >
              {(field) => (
                <Input {...field} value={tr('Đã mua (hoàn tác để đổi)')} disabled readOnly />
              )}
            </FormField>
          ) : (
            <FormField
              id="item-status"
              label={tr('Trạng thái')}
              hint={tr('Món “Đã huỷ” không tính vào “Tổng dự kiến”; bạn có thể khôi phục sau.')}
            >
              {(field) => (
                <Select
                  {...field}
                  value={status}
                  onChange={(changeEvent) => {
                    setStatus(changeEvent.target.value as ShoppingStatus);
                  }}
                >
                  <option value="PLANNED">{tr('Đang lên kế hoạch')}</option>
                  <option value="CANCELLED">{tr('Đã huỷ')}</option>
                </Select>
              )}
            </FormField>
          )}
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <FormField
            id="item-event"
            label={tr('Gắn với sự kiện')}
            hint={
              purchased
                ? tr('Hoàn tác mua để đổi sự kiện liên kết.')
                : tr(
                    'Món hiện trong trang sự kiện; khi đã mua, khoản chi được cộng vào chi phí thực tế của sự kiện.',
                  )
            }
          >
            {(field) => (
              <Select
                {...field}
                value={eventId}
                disabled={purchased}
                onChange={(changeEvent) => {
                  setEventId(changeEvent.target.value);
                }}
              >
                <option value="">{tr('Không gắn sự kiện')}</option>
                {events.map((event) => (
                  <option key={event.id} value={event.id}>
                    {event.title}
                  </option>
                ))}
              </Select>
            )}
          </FormField>
          <FormField
            id="item-goal"
            label={tr('Gắn với quỹ tiết kiệm')}
            hint={apiMode ? tr('Gắn món đồ với quỹ tiết kiệm sẽ sớm khả dụng.') : undefined}
          >
            {(field) => (
              <Select
                {...field}
                value={apiMode ? '' : savingsGoalId}
                disabled={apiMode}
                onChange={(changeEvent) => {
                  setSavingsGoalId(changeEvent.target.value);
                }}
              >
                <option value="">{tr('Không gắn quỹ')}</option>
                {savingsGoals.map((goal) => (
                  <option key={goal.id} value={goal.id}>
                    {goal.name}
                  </option>
                ))}
              </Select>
            )}
          </FormField>
        </div>

        <FormField
          id="item-url"
          label={tr('Đường dẫn sản phẩm')}
          hint={tr(
            'Không bắt buộc. Bắt đầu bằng http:// hoặc https://; mở nhanh bằng nút “Xem sản phẩm”.',
          )}
          error={errors.url}
        >
          {(field) => (
            <Input
              {...field}
              type="url"
              value={url}
              onChange={(changeEvent) => {
                setUrl(changeEvent.target.value);
              }}
              placeholder={tr('Ví dụ: https://cuahang.vn/may-loc-khong-khi')}
            />
          )}
        </FormField>

        <FormField
          id="item-notes"
          label={tr('Ghi chú')}
          hint={tr('Không bắt buộc. Hiện dưới món đồ trong danh sách và tìm kiếm được.')}
        >
          {(field) => (
            <textarea
              {...field}
              rows={2}
              value={notes}
              onChange={(changeEvent) => {
                setNotes(changeEvent.target.value);
              }}
              placeholder={tr('Ví dụ: Chờ đợt giảm giá cuối năm, chọn màu trắng')}
              className={TEXTAREA_CLASS}
            />
          )}
        </FormField>

        {purchased ? (
          <AlertBanner tone="info" title={tr('Sau khi lưu')}>
            {tr('Chỉ thông tin món đồ được cập nhật; khoản chi đã ghi khi mua giữ nguyên.')}
          </AlertBanner>
        ) : totalAfter !== null ? (
          <AlertBanner tone="info" title={tr('Sau khi lưu')}>
            {tr('“Tổng dự kiến” của danh sách: {0} → ', formatVnd(plannedTotal))}
            <span className="font-semibold">{formatVnd(totalAfter)}</span>.
          </AlertBanner>
        ) : null}

        {submitError ? (
          <AlertBanner tone="danger" role="alert">
            {submitError}
          </AlertBanner>
        ) : null}

        <div className="flex flex-col-reverse gap-2 border-t border-border pt-4 sm:flex-row sm:justify-end">
          <Button type="button" variant="secondary" disabled={submitting} onClick={onClose}>
            {tr('Huỷ')}
          </Button>
          <Button type="submit" disabled={submitting} className="sm:min-w-[140px]">
            <Save className="size-4" aria-hidden="true" />
            {tr('Lưu món đồ')}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
