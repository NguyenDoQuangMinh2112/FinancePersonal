import { useState, type FormEvent } from 'react';
import { ListChecks, Save, Wallet } from 'lucide-react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ANNUAL_GOAL_CATEGORIES,
  ANNUAL_GOAL_STATUSES,
  type AnnualGoalCategory,
  type AnnualGoalDto,
  type AnnualGoalMetric,
  type AnnualGoalStatus,
  type UpdateAnnualGoalInput,
} from '@finmate/contracts';
import { AlertBanner } from '@/components/ui/alert-banner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { MoneyInput } from '@/components/ui/money-input';
import { Select } from '@/components/ui/select';
import {
  digitsToMoneyInput,
  formatVndMoney,
  isPositiveMoney,
  isValidDateKey,
  moneyToWholeDigits,
} from '@/features/transactions/format';
import { getApiErrorMessage } from '@/lib/api-client';
import { cn } from '@/lib/utils';
import { ANNUAL_GOAL_CATEGORY_LABELS, ANNUAL_GOAL_STATUS_LABELS } from '../format';
import {
  createAnnualGoal,
  fetchSavingsGoals,
  goalKeys,
  invalidateGoalQueries,
  updateAnnualGoal,
} from '../goals-api';
import { FieldError } from './FieldError';
import { Modal } from './Modal';

interface GoalFormDialogProps {
  year: number;
  goal: AnnualGoalDto | null;
  onClose: () => void;
  onSaved: (message: string) => void;
}

interface FormErrors {
  title?: string;
  dates?: string;
  targetAmount?: string;
  monthlyAllocation?: string;
  targetCount?: string;
  currentCount?: string;
}

const TEXTAREA_CLASS =
  'w-full rounded-control border border-input bg-card px-3 py-2 text-sm text-text-primary shadow-[0_1px_2px_rgba(23,37,65,0.03)] transition-colors duration-150 placeholder:text-text-tertiary focus-visible:border-primary focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-[rgba(79,125,243,0.22)]';

function integerInRange(value: string, min: number, max: number): number | null {
  if (!/^\d+$/.test(value.trim())) return null;
  const parsed = Number(value);
  return parsed >= min && parsed <= max ? parsed : null;
}

/**
 * Create/edit dialog for annual goals (POST/PATCH /annual-goals). The metric is
 * fixed after creation; AMOUNT goals link active savings goals for progress.
 */
export function GoalFormDialog({ year, goal, onClose, onSaved }: GoalFormDialogProps) {
  const queryClient = useQueryClient();
  const planYear = goal?.planYear ?? year;
  const initialLinkedIds = goal?.linkedSavingsGoals.map((linked) => linked.id) ?? [];
  const [metric, setMetric] = useState<AnnualGoalMetric>(goal?.metric ?? 'AMOUNT');
  const [title, setTitle] = useState(goal?.title ?? '');
  const [description, setDescription] = useState(goal?.description ?? '');
  const [category, setCategory] = useState<AnnualGoalCategory>(goal?.category ?? 'SAVINGS');
  const [status, setStatus] = useState<AnnualGoalStatus>(goal?.status ?? 'ACTIVE');
  const [startDate, setStartDate] = useState(goal?.startDate ?? `${planYear}-01-01`);
  const [deadline, setDeadline] = useState(goal?.deadline ?? `${planYear}-12-31`);
  const [targetDigits, setTargetDigits] = useState(
    goal?.targetAmount ? moneyToWholeDigits(goal.targetAmount) : '',
  );
  const [allocationDigits, setAllocationDigits] = useState(
    goal?.monthlyAllocationAmount ? moneyToWholeDigits(goal.monthlyAllocationAmount) : '',
  );
  const [linkedIds, setLinkedIds] = useState<string[]>(initialLinkedIds);
  const [targetCount, setTargetCount] = useState(String(goal?.targetCount ?? 1));
  const [currentCount, setCurrentCount] = useState(String(goal?.currentCount ?? 0));
  const [errors, setErrors] = useState<FormErrors>({});
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  const savingsQuery = useQuery({
    queryKey: goalKeys.savingsList(),
    queryFn: () => fetchSavingsGoals(),
    enabled: metric === 'AMOUNT',
  });
  // Linkable = active and not linked to another annual goal (API rule), plus the current links.
  const linkableSavingsGoals = (savingsQuery.data?.data ?? []).filter(
    (savingsGoal) =>
      initialLinkedIds.includes(savingsGoal.id) ||
      (savingsGoal.status === 'ACTIVE' &&
        (!savingsGoal.linkedAnnualGoal || savingsGoal.linkedAnnualGoal.id === goal?.id)),
  );

  const toggleLinked = (id: string) => {
    setLinkedIds((current) =>
      current.includes(id) ? current.filter((entry) => entry !== id) : [...current, id],
    );
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const nextErrors: FormErrors = {};
    const trimmedTitle = title.trim();
    const targetAmount = digitsToMoneyInput(targetDigits);
    const allocation = digitsToMoneyInput(allocationDigits);
    const targetCountValue = integerInRange(targetCount, 1, 1_000_000);
    const currentCountValue = integerInRange(currentCount, 0, targetCountValue ?? 0);

    if (!trimmedTitle) nextErrors.title = 'Nhập tên mục tiêu.';
    if (!isValidDateKey(startDate)) {
      nextErrors.dates = 'Chọn ngày bắt đầu hợp lệ.';
    } else if (!isValidDateKey(deadline)) {
      nextErrors.dates = 'Chọn hạn chót hợp lệ.';
    } else if (startDate > deadline) {
      nextErrors.dates = 'Hạn chót phải sau hoặc bằng ngày bắt đầu.';
    } else if (!startDate.startsWith(`${planYear}-`) || !deadline.startsWith(`${planYear}-`)) {
      nextErrors.dates = `Ngày bắt đầu và hạn chót phải nằm trong năm ${planYear}.`;
    }
    if (metric === 'AMOUNT') {
      if (!isPositiveMoney(targetAmount)) {
        nextErrors.targetAmount = 'Nhập số tiền mục tiêu lớn hơn 0đ.';
      }
      if (allocation && !isPositiveMoney(allocation)) {
        nextErrors.monthlyAllocation = 'Phân bổ tháng phải lớn hơn 0đ.';
      }
    } else {
      if (targetCountValue === null) {
        nextErrors.targetCount = 'Số lần mục tiêu phải là số nguyên từ 1 đến 1.000.000.';
      }
      if (goal && currentCountValue === null) {
        nextErrors.currentCount = 'Số lần đã đạt phải từ 0 đến số lần mục tiêu.';
      }
    }

    setErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) return;

    const common = {
      title: trimmedTitle,
      description: description.trim() || null,
      category,
      status,
      startDate,
      deadline,
    };
    const amountFields = {
      targetAmount,
      monthlyAllocationAmount: allocation || null,
    };

    setSubmitting(true);
    setSubmitError(null);
    try {
      if (goal) {
        const body: UpdateAnnualGoalInput =
          metric === 'AMOUNT'
            ? { ...common, ...amountFields }
            : {
                ...common,
                targetCount: targetCountValue ?? 1,
                currentCount: currentCountValue ?? 0,
              };
        const linksChanged =
          linkedIds.length !== initialLinkedIds.length ||
          linkedIds.some((id) => !initialLinkedIds.includes(id));
        // Only resend links when they changed: the API re-validates every id as ACTIVE.
        if (metric === 'AMOUNT' && linksChanged) body.savingsGoalIds = linkedIds;
        await updateAnnualGoal(goal.id, body);
      } else {
        await createAnnualGoal({
          planYear,
          metric,
          ...common,
          ...(metric === 'AMOUNT'
            ? { ...amountFields, savingsGoalIds: linkedIds }
            : { targetCount: targetCountValue ?? 1 }),
        });
      }
      await invalidateGoalQueries(queryClient);
      onSaved(goal ? 'Đã cập nhật mục tiêu.' : 'Đã thêm mục tiêu mới.');
    } catch (error) {
      setSubmitError(getApiErrorMessage(error, 'Không thể lưu mục tiêu. Vui lòng thử lại.'));
      setSubmitting(false);
    }
  };

  return (
    <Modal
      title={goal ? 'Sửa mục tiêu năm' : `Thêm mục tiêu năm ${planYear}`}
      description="Mục tiêu năm giúp bạn nhìn rõ đích đến và phần cần để dành mỗi tháng."
      onClose={onClose}
      size="lg"
    >
      <form noValidate onSubmit={(event) => void handleSubmit(event)} className="space-y-4">
        {submitError ? (
          <AlertBanner tone="danger" role="alert">
            {submitError}
          </AlertBanner>
        ) : null}

        <div className="space-y-1.5">
          <span className="text-sm font-medium leading-5 text-navy-950">Loại mục tiêu</span>
          <div role="group" aria-label="Loại mục tiêu" className="grid grid-cols-2 gap-2">
            {(['AMOUNT', 'COUNT'] as const).map((option) => {
              const selected = metric === option;
              const Icon = option === 'AMOUNT' ? Wallet : ListChecks;
              return (
                <button
                  key={option}
                  type="button"
                  aria-pressed={selected}
                  disabled={Boolean(goal)}
                  onClick={() => {
                    setMetric(option);
                  }}
                  className={cn(
                    'flex items-center gap-2 rounded-inner border px-3 py-2.5 text-left text-[12.5px] font-semibold transition-colors disabled:cursor-not-allowed',
                    selected
                      ? 'border-primary/40 bg-info-bg text-navy-950'
                      : 'border-border bg-white text-text-secondary hover:bg-surface-hover disabled:opacity-60',
                  )}
                >
                  <Icon
                    className={cn(
                      'size-4 shrink-0',
                      selected ? 'text-primary' : 'text-text-tertiary',
                    )}
                    aria-hidden="true"
                  />
                  {option === 'AMOUNT' ? 'Theo số tiền' : 'Theo số lần'}
                </button>
              );
            })}
          </div>
          {goal ? (
            <p className="text-xs leading-4 text-text-tertiary">
              Không thể đổi loại mục tiêu sau khi tạo.
            </p>
          ) : null}
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="goal-title">
            Tên mục tiêu{' '}
            <span aria-hidden="true" className="text-danger">
              *
            </span>
          </Label>
          <Input
            id="goal-title"
            value={title}
            maxLength={120}
            onChange={(event) => {
              setTitle(event.target.value);
            }}
            placeholder={
              metric === 'AMOUNT' ? 'Ví dụ: Tiết kiệm 120.000.000đ' : 'Ví dụ: Đi du lịch 3 lần'
            }
            autoFocus
            aria-required="true"
            aria-invalid={errors.title ? true : undefined}
            aria-describedby={errors.title ? 'goal-title-error' : undefined}
          />
          <FieldError id="goal-title-error" message={errors.title} />
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="goal-category">Danh mục</Label>
            <Select
              id="goal-category"
              value={category}
              onChange={(event) => {
                setCategory(event.target.value as AnnualGoalCategory);
              }}
            >
              {ANNUAL_GOAL_CATEGORIES.map((option) => (
                <option key={option} value={option}>
                  {ANNUAL_GOAL_CATEGORY_LABELS[option]}
                </option>
              ))}
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="goal-status">Trạng thái</Label>
            <Select
              id="goal-status"
              value={status}
              onChange={(event) => {
                setStatus(event.target.value as AnnualGoalStatus);
              }}
            >
              {ANNUAL_GOAL_STATUSES.map((option) => (
                <option key={option} value={option}>
                  {ANNUAL_GOAL_STATUS_LABELS[option]}
                </option>
              ))}
            </Select>
          </div>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="goal-start-date">Ngày bắt đầu</Label>
            <Input
              id="goal-start-date"
              type="date"
              min={`${planYear}-01-01`}
              max={`${planYear}-12-31`}
              value={startDate}
              onChange={(event) => {
                setStartDate(event.target.value);
              }}
              aria-invalid={errors.dates ? true : undefined}
              aria-describedby={errors.dates ? 'goal-dates-error' : undefined}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="goal-deadline">Hạn chót</Label>
            <Input
              id="goal-deadline"
              type="date"
              min={`${planYear}-01-01`}
              max={`${planYear}-12-31`}
              value={deadline}
              onChange={(event) => {
                setDeadline(event.target.value);
              }}
              aria-invalid={errors.dates ? true : undefined}
              aria-describedby={errors.dates ? 'goal-dates-error' : undefined}
            />
          </div>
        </div>
        <FieldError id="goal-dates-error" message={errors.dates} />

        {metric === 'AMOUNT' ? (
          <>
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="goal-target-amount">
                  Số tiền mục tiêu{' '}
                  <span aria-hidden="true" className="text-danger">
                    *
                  </span>
                </Label>
                <MoneyInput
                  id="goal-target-amount"
                  value={targetDigits}
                  onValueChange={setTargetDigits}
                  placeholder="120.000.000"
                  aria-required="true"
                  aria-invalid={errors.targetAmount ? true : undefined}
                  aria-describedby={errors.targetAmount ? 'goal-target-amount-error' : undefined}
                />
                <FieldError id="goal-target-amount-error" message={errors.targetAmount} />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="goal-monthly-allocation">Phân bổ mỗi tháng (tuỳ chọn)</Label>
                <MoneyInput
                  id="goal-monthly-allocation"
                  value={allocationDigits}
                  onValueChange={setAllocationDigits}
                  placeholder="Tự động: mục tiêu ÷ số tháng"
                  aria-invalid={errors.monthlyAllocation ? true : undefined}
                  aria-describedby={
                    errors.monthlyAllocation ? 'goal-monthly-allocation-error' : undefined
                  }
                />
                <FieldError id="goal-monthly-allocation-error" message={errors.monthlyAllocation} />
              </div>
            </div>

            <fieldset>
              <legend className="text-sm font-medium leading-5 text-navy-950">
                Quỹ tiết kiệm liên kết
              </legend>
              <p className="mt-0.5 text-xs leading-4 text-text-tertiary">
                Tiến độ mục tiêu = các khoản nạp ròng vào quỹ được chọn, trong khoảng thời gian của
                mục tiêu. Chỉ quỹ đang tích luỹ và chưa gắn mục tiêu khác mới liên kết được.
              </p>
              {savingsQuery.isLoading ? (
                <p className="mt-2 text-[12.5px] text-text-secondary">Đang tải quỹ tiết kiệm…</p>
              ) : savingsQuery.isError ? (
                <p className="mt-2 text-[12.5px] text-danger-text">
                  {getApiErrorMessage(savingsQuery.error, 'Không thể tải danh sách quỹ.')}
                </p>
              ) : linkableSavingsGoals.length === 0 ? (
                <p className="mt-2 rounded-inner border border-dashed border-border-strong bg-surface-subtle px-3 py-2.5 text-[12.5px] leading-5 text-text-secondary">
                  Chưa có quỹ tiết kiệm nào để liên kết. Bạn có thể tạo quỹ ở mục “Tiết kiệm” rồi
                  quay lại liên kết.
                </p>
              ) : (
                <div className="mt-2 grid gap-2 sm:grid-cols-2">
                  {linkableSavingsGoals.map((savingsGoal) => {
                    const checked = linkedIds.includes(savingsGoal.id);
                    return (
                      <label
                        key={savingsGoal.id}
                        htmlFor={`goal-linked-${savingsGoal.id}`}
                        className={cn(
                          'flex cursor-pointer items-start gap-2 rounded-inner border px-3 py-2 text-[12.5px] transition-colors',
                          checked
                            ? 'border-primary/40 bg-info-bg/60 text-navy-950'
                            : 'border-border bg-white text-text-secondary hover:bg-surface-hover',
                        )}
                      >
                        <input
                          id={`goal-linked-${savingsGoal.id}`}
                          type="checkbox"
                          checked={checked}
                          onChange={() => {
                            toggleLinked(savingsGoal.id);
                          }}
                          className="mt-0.5 size-4 shrink-0 accent-[var(--blue-500)]"
                        />
                        <span className="min-w-0">
                          <span className="block truncate font-medium">{savingsGoal.name}</span>
                          <span className="block text-[11px] text-text-tertiary">
                            {formatVndMoney(savingsGoal.currentBalance)} /{' '}
                            {formatVndMoney(savingsGoal.targetAmount)}
                          </span>
                        </span>
                      </label>
                    );
                  })}
                </div>
              )}
            </fieldset>
          </>
        ) : (
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="goal-target-count">
                Số lần mục tiêu{' '}
                <span aria-hidden="true" className="text-danger">
                  *
                </span>
              </Label>
              <Input
                id="goal-target-count"
                type="number"
                inputMode="numeric"
                min={1}
                value={targetCount}
                onChange={(event) => {
                  setTargetCount(event.target.value);
                }}
                aria-required="true"
                aria-invalid={errors.targetCount ? true : undefined}
                aria-describedby={errors.targetCount ? 'goal-target-count-error' : undefined}
              />
              <FieldError id="goal-target-count-error" message={errors.targetCount} />
            </div>
            {goal ? (
              <div className="space-y-1.5">
                <Label htmlFor="goal-current-count">Đã đạt</Label>
                <Input
                  id="goal-current-count"
                  type="number"
                  inputMode="numeric"
                  min={0}
                  value={currentCount}
                  onChange={(event) => {
                    setCurrentCount(event.target.value);
                  }}
                  aria-invalid={errors.currentCount ? true : undefined}
                  aria-describedby={errors.currentCount ? 'goal-current-count-error' : undefined}
                />
                <FieldError id="goal-current-count-error" message={errors.currentCount} />
              </div>
            ) : null}
          </div>
        )}

        <div className="space-y-1.5">
          <Label htmlFor="goal-description">Mô tả</Label>
          <textarea
            id="goal-description"
            value={description}
            maxLength={2000}
            onChange={(event) => {
              setDescription(event.target.value);
            }}
            rows={3}
            placeholder="Ví dụ: ưu tiên hoàn thành trước tháng 10."
            className={TEXTAREA_CLASS}
          />
        </div>

        <div className="flex flex-col-reverse gap-2 border-t border-border pt-4 sm:flex-row sm:justify-end">
          <Button type="button" variant="secondary" onClick={onClose}>
            Huỷ
          </Button>
          <Button type="submit" className="sm:min-w-[140px]" disabled={submitting}>
            <Save className="size-4" aria-hidden="true" />
            {submitting ? 'Đang lưu…' : 'Lưu mục tiêu'}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
