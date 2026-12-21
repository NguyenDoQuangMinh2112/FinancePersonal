import { useState, type FormEvent } from 'react';
import { Save } from 'lucide-react';
import { AlertBanner } from '@/components/ui/alert-banner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { MoneyInput } from '@/components/ui/money-input';
import { Select } from '@/components/ui/select';
import { FieldError } from '@/features/goals/components/FieldError';
import { Modal } from '@/features/goals/components/Modal';
import type { CalendarEvent } from '@/features/calendar/types';
import type { SavingsGoal } from '@/features/goals/types';
import { createPreviewId } from '@/lib/preview-id';
import { isValidDateKey } from '@/features/calendar/date-utils';
import { getApiErrorMessage } from '@/lib/api-client';
import { USE_PREVIEW_STORES } from '@/lib/runtime-mode';
import {
  SHOPPING_PRIORITY_OPTIONS,
  type ShoppingItem,
  type ShoppingPriority,
  type ShoppingStatus,
} from '../types';

export interface ItemFormDialogProps {
  item: ShoppingItem | null;
  events: CalendarEvent[];
  savingsGoals: SavingsGoal[];
  defaultEventId?: string | null;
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
  'w-full rounded-control border border-input bg-card px-3 py-2 text-sm text-text-primary shadow-[0_1px_2px_rgba(23,37,65,0.03)] transition-colors duration-150 placeholder:text-text-tertiary focus-visible:border-primary focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-[rgba(79,125,243,0.22)]';

const MAX_MONEY = 1_000_000_000_000;

/** Create/edit dialog for planned purchases. Purchased items keep their price and event link locked. */
export function ItemFormDialog({
  item,
  events,
  savingsGoals,
  defaultEventId,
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

    if (!trimmedName) nextErrors.name = 'Nhập tên món đồ.';
    if (trimmedUrl && !/^https?:\/\/\S+$/i.test(trimmedUrl)) {
      nextErrors.url = 'Đường dẫn cần bắt đầu bằng http:// hoặc https://.';
    }
    if (!digits || !Number.isFinite(amount) || amount <= 0) {
      nextErrors.price = 'Nhập giá dự kiến lớn hơn 0đ.';
    } else if (amount > MAX_MONEY) {
      nextErrors.price = 'Giá tối đa là 1.000.000.000.000đ.';
    }
    if (plannedDate && !isValidDateKey(plannedDate)) {
      nextErrors.date = 'Chọn ngày dự kiến hợp lệ.';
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
        getApiErrorMessage(error, 'Không thể lưu món đồ. Vui lòng kiểm tra lại và thử lại.'),
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal
      title={item ? 'Sửa món đồ' : 'Thêm món đồ'}
      description="Món đang lên kế hoạch chỉ là dự tính — chưa trừ vào số dư cho tới khi bạn đánh dấu đã mua."
      onClose={onClose}
      size="lg"
    >
      <form noValidate onSubmit={handleSubmit} className="space-y-4">
        <div className="space-y-1.5">
          <Label htmlFor="item-name">
            Tên món đồ{' '}
            <span aria-hidden="true" className="text-danger">
              *
            </span>
          </Label>
          <Input
            id="item-name"
            value={name}
            onChange={(changeEvent) => {
              setName(changeEvent.target.value);
            }}
            placeholder="Ví dụ: Máy lọc không khí"
            autoFocus
            aria-required="true"
            aria-invalid={errors.name ? true : undefined}
            aria-describedby={errors.name ? 'item-name-error' : undefined}
          />
          <FieldError id="item-name-error" message={errors.name} />
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="item-price">
              Giá dự kiến{' '}
              <span aria-hidden="true" className="text-danger">
                *
              </span>
            </Label>
            <MoneyInput
              id="item-price"
              value={digits}
              onValueChange={setDigits}
              placeholder="8.000.000"
              aria-required="true"
              aria-invalid={errors.price ? true : undefined}
              aria-describedby={errors.price ? 'item-price-error' : undefined}
            />
            <FieldError id="item-price-error" message={errors.price} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="item-date">Ngày dự kiến mua</Label>
            <Input
              id="item-date"
              type="date"
              value={plannedDate}
              disabled={apiMode && purchased}
              onChange={(changeEvent) => {
                setPlannedDate(changeEvent.target.value);
              }}
              aria-invalid={errors.date ? true : undefined}
              aria-describedby={errors.date ? 'item-date-error' : undefined}
            />
            <FieldError id="item-date-error" message={errors.date} />
          </div>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="item-priority">Ưu tiên</Label>
            <Select
              id="item-priority"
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
          </div>
          {purchased ? (
            <div className="space-y-1.5">
              <Label htmlFor="item-status">Trạng thái</Label>
              <Input id="item-status" value="Đã mua — hoàn tác để đổi" disabled readOnly />
            </div>
          ) : (
            <div className="space-y-1.5">
              <Label htmlFor="item-status">Trạng thái</Label>
              <Select
                id="item-status"
                value={status}
                onChange={(changeEvent) => {
                  setStatus(changeEvent.target.value as ShoppingStatus);
                }}
              >
                <option value="PLANNED">Đang lên kế hoạch</option>
                <option value="CANCELLED">Đã huỷ</option>
              </Select>
            </div>
          )}
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="item-event">Gắn với sự kiện</Label>
            <Select
              id="item-event"
              value={eventId}
              disabled={purchased}
              onChange={(changeEvent) => {
                setEventId(changeEvent.target.value);
              }}
            >
              <option value="">Không gắn sự kiện</option>
              {events.map((event) => (
                <option key={event.id} value={event.id}>
                  {event.title}
                </option>
              ))}
            </Select>
            {purchased ? (
              <p className="text-[11px] leading-4 text-text-tertiary">
                Hoàn tác mua để đổi sự kiện liên kết.
              </p>
            ) : null}
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="item-goal">Gắn với quỹ tiết kiệm</Label>
            <Select
              id="item-goal"
              value={apiMode ? '' : savingsGoalId}
              disabled={apiMode}
              onChange={(changeEvent) => {
                setSavingsGoalId(changeEvent.target.value);
              }}
            >
              <option value="">Không gắn quỹ</option>
              {savingsGoals.map((goal) => (
                <option key={goal.id} value={goal.id}>
                  {goal.name}
                </option>
              ))}
            </Select>
            {apiMode ? (
              <p className="text-[11px] leading-4 text-text-tertiary">
                Liên kết quỹ tiết kiệm sẽ khả dụng khi mô-đun quỹ tiết kiệm hoàn tất.
              </p>
            ) : null}
          </div>
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="item-url">Đường dẫn sản phẩm</Label>
          <Input
            id="item-url"
            type="url"
            value={url}
            onChange={(changeEvent) => {
              setUrl(changeEvent.target.value);
            }}
            placeholder="https://…"
            aria-invalid={errors.url ? true : undefined}
            aria-describedby={errors.url ? 'item-url-error' : undefined}
          />
          <FieldError id="item-url-error" message={errors.url} />
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="item-notes">Ghi chú</Label>
          <textarea
            id="item-notes"
            rows={2}
            value={notes}
            onChange={(changeEvent) => {
              setNotes(changeEvent.target.value);
            }}
            placeholder="Nơi mua, mẫu mã hoặc lưu ý trước khi chốt"
            className={TEXTAREA_CLASS}
          />
        </div>

        {submitError ? (
          <AlertBanner tone="danger" role="alert">
            {submitError}
          </AlertBanner>
        ) : null}

        <div className="flex flex-col-reverse gap-2 border-t border-border pt-4 sm:flex-row sm:justify-end">
          <Button type="button" variant="secondary" disabled={submitting} onClick={onClose}>
            Huỷ
          </Button>
          <Button type="submit" disabled={submitting} className="sm:min-w-[140px]">
            <Save className="size-4" aria-hidden="true" />
            Lưu món đồ
          </Button>
        </div>
      </form>
    </Modal>
  );
}
