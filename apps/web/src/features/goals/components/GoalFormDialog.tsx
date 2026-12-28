import { tr } from '@/lib/i18n';
import { useEffect, useRef, useState, type FormEvent } from 'react';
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
import { FieldMessage, FormField } from '@/components/ui/form-field';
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
  todayDateKey,
} from '@/features/transactions/format';
import { getApiErrorMessage } from '@/lib/api-client';
import { cn } from '@/lib/utils';
import { ANNUAL_GOAL_CATEGORY_LABELS, ANNUAL_GOAL_STATUS_LABELS } from '../format';
import { annualGoalPreview, formatMonthYear } from '../goal-preview';
import {
  createAnnualGoal,
  fetchSavingsGoals,
  goalKeys,
  invalidateGoalQueries,
  updateAnnualGoal,
} from '../goals-api';
import { Modal, ModalActions } from './Modal';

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
  'w-full rounded-control border border-input bg-card px-3 py-2 text-sm text-text-primary transition-colors duration-150 placeholder:text-text-tertiary focus-visible:border-primary';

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
  const formRef = useRef<HTMLFormElement>(null);

  // DESIGN_SYSTEM §6.2: after a failed submit, focus moves to the first invalid field.
  useEffect(() => {
    formRef.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus();
  }, [errors]);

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

    if (!trimmedTitle) nextErrors.title = tr('Nhập tên mục tiêu.');
    if (!isValidDateKey(startDate)) {
      nextErrors.dates = tr('Chọn ngày bắt đầu hợp lệ.');
    } else if (!isValidDateKey(deadline)) {
      nextErrors.dates = tr('Chọn hạn chót hợp lệ.');
    } else if (startDate > deadline) {
      nextErrors.dates = tr('Hạn chót phải sau hoặc bằng ngày bắt đầu.');
    } else if (!startDate.startsWith(`${planYear}-`) || !deadline.startsWith(`${planYear}-`)) {
      nextErrors.dates = tr('Ngày bắt đầu và hạn chót phải nằm trong năm {0}.', planYear);
    }
    if (metric === 'AMOUNT') {
      if (!isPositiveMoney(targetAmount)) {
        nextErrors.targetAmount = tr('Nhập số tiền mục tiêu lớn hơn 0đ.');
      }
      if (allocation && !isPositiveMoney(allocation)) {
        nextErrors.monthlyAllocation = tr(
          'Nhập phân bổ lớn hơn 0đ, hoặc để trống để FinMate tự chia đều.',
        );
      }
    } else {
      if (targetCountValue === null) {
        nextErrors.targetCount = tr('Số lần mục tiêu phải là số nguyên từ 1 đến 1.000.000.');
      }
      if (goal && currentCountValue === null) {
        nextErrors.currentCount = tr('Số lần đã đạt phải từ 0 đến số lần mục tiêu.');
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
      onSaved(goal ? tr('Đã cập nhật mục tiêu.') : tr('Đã thêm mục tiêu mới.'));
    } catch (error) {
      setSubmitError(getApiErrorMessage(error, tr('Không thể lưu mục tiêu. Vui lòng thử lại.')));
      setSubmitting(false);
    }
  };

  const datesDescribedBy = `goal-dates-hint${errors.dates ? ' goal-dates-error' : ''}`;
  const targetText = formatVndMoney(digitsToMoneyInput(targetDigits));
  // shortcut: uses the saved goal's currentAmount (0 when new or unlinked) although the API recounts
  // linked-fund deposits when links or dates change; upgrade if the API exposes deposits per window.
  const preview = annualGoalPreview({
    target: digitsToMoneyInput(targetDigits),
    allocation: digitsToMoneyInput(allocationDigits),
    current: linkedIds.length > 0 ? (goal?.currentAmount ?? null) : null,
    startDate,
    deadline,
    today: todayDateKey(),
  });

  return (
    <Modal
      title={goal ? tr('Sửa mục tiêu năm') : tr('Thêm mục tiêu năm {0}', planYear)}
      description={tr('Mục tiêu năm giúp bạn nhìn rõ đích đến và phần cần để dành mỗi tháng.')}
      onClose={onClose}
      size="lg"
    >
      <form
        ref={formRef}
        noValidate
        onSubmit={(event) => void handleSubmit(event)}
        className="space-y-4"
      >
        {submitError ? (
          <AlertBanner tone="danger" role="alert">
            {submitError}
          </AlertBanner>
        ) : null}

        <div className="space-y-1.5">
          <span className="text-sm font-medium leading-5 text-navy-950">{tr('Loại mục tiêu')}</span>
          <div
            role="group"
            aria-label={tr('Loại mục tiêu')}
            aria-describedby="goal-metric-hint"
            className="grid grid-cols-2 gap-2"
          >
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
                    'flex min-h-11 items-center gap-2 rounded-control border px-3 py-2.5 text-left text-[12.5px] font-semibold transition-colors disabled:cursor-not-allowed',
                    selected
                      ? 'border-primary/40 bg-info-bg text-navy-950'
                      : 'border-border bg-card text-text-secondary hover:bg-surface-hover disabled:opacity-60',
                  )}
                >
                  <Icon
                    className={cn(
                      'size-4 shrink-0',
                      selected ? 'text-primary' : 'text-text-tertiary',
                    )}
                    aria-hidden="true"
                  />
                  {option === 'AMOUNT' ? tr('Theo số tiền') : tr('Theo số lần')}
                </button>
              );
            })}
          </div>
          <p id="goal-metric-hint" className="text-xs leading-[18px] text-text-secondary">
            {goal
              ? tr('Không thể đổi loại mục tiêu sau khi tạo.')
              : tr(
                  'Theo số tiền: để dành một khoản tiền. Theo số lần: làm một việc đủ số lần, ví dụ đi du lịch 3 lần.',
                )}
          </p>
        </div>

        <FormField
          id="goal-title"
          label={tr('Tên mục tiêu')}
          required
          hint={tr('Tên ngắn gọn cho đích đến; hiện trên thẻ mục tiêu và trong báo cáo năm.')}
          error={errors.title}
        >
          {(field) => (
            <Input
              {...field}
              value={title}
              maxLength={120}
              onChange={(event) => {
                setTitle(event.target.value);
              }}
              placeholder={
                metric === 'AMOUNT'
                  ? tr('Ví dụ: Tiết kiệm 120.000.000đ')
                  : tr('Ví dụ: Đi du lịch 3 lần')
              }
              autoFocus
            />
          )}
        </FormField>

        <div className="grid gap-4 sm:grid-cols-2">
          <FormField
            id="goal-category"
            label={tr('Danh mục')}
            hint={tr('Chỉ để phân loại; không ảnh hưởng đến cách tính tiến độ.')}
          >
            {(field) => (
              <Select
                {...field}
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
            )}
          </FormField>
          <FormField
            id="goal-status"
            label={tr('Trạng thái')}
            hint={tr(
              'Mục tiêu “Đã huỷ” hoặc “Không đạt” không được cộng vào mục tiêu tiết kiệm năm.',
            )}
          >
            {(field) => (
              <Select
                {...field}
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
            )}
          </FormField>
        </div>

        <div className="space-y-1.5">
          <div className="grid grid-cols-2 gap-3 sm:gap-4">
            <div className="space-y-1.5">
              <Label htmlFor="goal-start-date">{tr('Ngày bắt đầu')}</Label>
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
                aria-describedby={datesDescribedBy}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="goal-deadline">{tr('Hạn chót')}</Label>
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
                aria-describedby={datesDescribedBy}
              />
            </div>
          </div>
          <p id="goal-dates-hint" className="text-xs leading-[18px] text-text-secondary">
            {tr(
              'Cả hai ngày nằm trong năm {0}.{1}',
              planYear,
              metric === 'AMOUNT'
                ? tr(' Chỉ tiền nạp vào quỹ liên kết trong khoảng này mới được tính vào tiến độ.')
                : '',
            )}
          </p>
          <FieldMessage id="goal-dates-error" message={errors.dates} />
        </div>

        {metric === 'AMOUNT' ? (
          <>
            <div className="grid gap-4 sm:grid-cols-2">
              <FormField
                id="goal-target-amount"
                label={tr('Số tiền mục tiêu')}
                required
                hint={tr(
                  'Tổng số tiền bạn muốn để dành trong khoảng thời gian trên, tính bằng đồng (VNĐ).',
                )}
                error={errors.targetAmount}
              >
                {(field) => (
                  <MoneyInput
                    {...field}
                    value={targetDigits}
                    onValueChange={setTargetDigits}
                    placeholder="120.000.000"
                  />
                )}
              </FormField>

              <FormField
                id="goal-monthly-allocation"
                label={tr('Phân bổ mỗi tháng (tuỳ chọn)')}
                hint={tr(
                  'Số tiền bạn định để dành mỗi tháng, dùng làm “Tiết kiệm kế hoạch” trong Báo cáo. Để trống để tự chia đều.',
                )}
                error={errors.monthlyAllocation}
              >
                {(field) => (
                  <MoneyInput
                    {...field}
                    value={allocationDigits}
                    onValueChange={setAllocationDigits}
                    placeholder={tr('Tự động: mục tiêu ÷ số tháng')}
                  />
                )}
              </FormField>
            </div>

            <fieldset aria-describedby="goal-linked-hint">
              <legend className="text-sm font-medium leading-5 text-navy-950">
                {tr('Quỹ tiết kiệm liên kết')}
              </legend>
              <p
                id="goal-linked-hint"
                className="mt-0.5 text-xs leading-[18px] text-text-secondary"
              >
                {tr(
                  'Tiến độ mục tiêu = tiền nạp (trừ tiền rút) vào các quỹ được chọn, trong khoảng thời gian của mục tiêu. Chỉ quỹ đang tích luỹ và chưa gắn mục tiêu khác mới liên kết được.',
                )}
              </p>
              {savingsQuery.isLoading ? (
                <p className="mt-2 text-[12.5px] text-text-secondary">
                  {tr('Đang tải quỹ tiết kiệm…')}
                </p>
              ) : savingsQuery.isError ? (
                <p className="mt-2 text-[12.5px] text-danger-text">
                  {getApiErrorMessage(savingsQuery.error, tr('Không thể tải danh sách quỹ.'))}
                </p>
              ) : linkableSavingsGoals.length === 0 ? (
                <p className="mt-2 rounded-inner border border-dashed border-border-strong bg-surface-subtle px-3 py-2.5 text-[12.5px] leading-5 text-text-secondary">
                  {tr(
                    'Chưa có quỹ tiết kiệm nào để liên kết. Bạn có thể tạo quỹ ở mục “Tiết kiệm” rồi quay lại liên kết.',
                  )}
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
                            ? 'border-primary/40 bg-info-bg text-navy-950'
                            : 'border-border bg-card text-text-secondary hover:bg-surface-hover',
                        )}
                      >
                        <input
                          id={`goal-linked-${savingsGoal.id}`}
                          type="checkbox"
                          checked={checked}
                          onChange={() => {
                            toggleLinked(savingsGoal.id);
                          }}
                          className="mt-0.5 size-4 shrink-0 accent-primary"
                        />
                        <span className="min-w-0">
                          <span className="block truncate font-medium">{savingsGoal.name}</span>
                          <span className="block text-[11px] text-text-secondary">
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
            <FormField
              id="goal-target-count"
              label={tr('Số lần mục tiêu')}
              required
              hint={tr(
                'Số lần bạn muốn hoàn thành. Mỗi lần xong, bấm “+1” trên thẻ mục tiêu; tiến độ = đã đạt ÷ số lần này.',
              )}
              error={errors.targetCount}
            >
              {(field) => (
                <Input
                  {...field}
                  type="number"
                  inputMode="numeric"
                  min={1}
                  value={targetCount}
                  onChange={(event) => {
                    setTargetCount(event.target.value);
                  }}
                  placeholder={tr('Ví dụ: 3')}
                />
              )}
            </FormField>
            {goal ? (
              <FormField
                id="goal-current-count"
                label={tr('Đã đạt')}
                hint={tr('Số lần bạn đã hoàn thành đến nay.')}
                error={errors.currentCount}
              >
                {(field) => (
                  <Input
                    {...field}
                    type="number"
                    inputMode="numeric"
                    min={0}
                    value={currentCount}
                    onChange={(event) => {
                      setCurrentCount(event.target.value);
                    }}
                  />
                )}
              </FormField>
            ) : null}
          </div>
        )}

        <FormField
          id="goal-description"
          label={tr('Mô tả')}
          hint={tr('Tuỳ chọn: ghi lại lý do hoặc cách bạn sẽ đạt mục tiêu.')}
        >
          {(field) => (
            <textarea
              {...field}
              value={description}
              maxLength={2000}
              onChange={(event) => {
                setDescription(event.target.value);
              }}
              rows={3}
              placeholder={tr('Ví dụ: ưu tiên hoàn thành trước tháng 10.')}
              className={TEXTAREA_CLASS}
            />
          )}
        </FormField>

        {metric === 'AMOUNT' && preview ? (
          <AlertBanner tone="info" title={tr('Xem trước')}>
            {preview.required === null ? (
              <p>{tr('Hạn chót đã qua nên FinMate không tính số tiền cần mỗi tháng nữa.')}</p>
            ) : isPositiveMoney(preview.required) ? (
              <>
                <p>
                  {tr(
                    'Để đạt mục tiêu {0} trước tháng {1}, bạn cần tiết kiệm trung bình khoảng ',
                    targetText,
                    formatMonthYear(deadline),
                  )}
                  <span className="font-semibold">{formatVndMoney(preview.required)}</span>
                  {tr(' mỗi tháng.')}
                </p>
                <p>
                  {tr(
                    'Cách tính: {0} còn thiếu ÷ {1} tháng (tháng {2} – {3}).',
                    formatVndMoney(preview.remaining),
                    preview.monthsLeft,
                    formatMonthYear(preview.fromDate),
                    formatMonthYear(deadline),
                  )}
                </p>
              </>
            ) : (
              <p>{tr('Bạn đã tích luỹ đủ {0} cho mục tiêu này.', targetText)}</p>
            )}
            <p className="mt-1">
              {tr(
                'Phân bổ hằng tháng: {0} ({1}). {2}',
                formatVndMoney(preview.allocation),
                allocationDigits
                  ? tr('theo số bạn nhập')
                  : tr('mục tiêu ÷ {0} tháng', preview.periodMonths),
                linkedIds.length === 0
                  ? tr(
                      'Chưa chọn quỹ liên kết nên tiến độ sẽ ở 0%, hãy liên kết quỹ để tiền nạp được tính.',
                    )
                  : tr('Sau khi lưu, tiến độ cập nhật mỗi khi bạn nạp tiền vào quỹ liên kết.'),
              )}
            </p>
          </AlertBanner>
        ) : null}

        <ModalActions>
          <Button type="button" variant="secondary" onClick={onClose}>
            {tr('Huỷ')}
          </Button>
          <Button type="submit" className="sm:min-w-[140px]" disabled={submitting}>
            <Save className="size-4" aria-hidden="true" />
            {submitting ? tr('Đang lưu…') : tr('Lưu mục tiêu')}
          </Button>
        </ModalActions>
      </form>
    </Modal>
  );
}
