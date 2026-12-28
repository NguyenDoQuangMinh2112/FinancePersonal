import { tr } from '@/lib/i18n';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Save } from 'lucide-react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  SAVINGS_GOAL_STATUSES,
  SAVINGS_GOAL_TYPES,
  type SavingsGoalDto,
  type SavingsGoalStatus,
  type SavingsGoalType,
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
import { SAVINGS_GOAL_STATUS_LABELS, SAVINGS_GOAL_TYPE_LABELS, formatPercent } from '../format';
import { formatMonthYear, savingsPlanPreview } from '../goal-preview';
import {
  createSavingsGoal,
  fetchAccounts,
  fetchAnnualGoals,
  goalKeys,
  invalidateGoalQueries,
  updateSavingsGoal,
} from '../goals-api';
import { Modal, ModalActions } from './Modal';

interface SavingsGoalFormDialogProps {
  goal: SavingsGoalDto | null;
  onClose: () => void;
  onSaved: (message: string) => void;
}

interface FormErrors {
  name?: string;
  targetAmount?: string;
  dates?: string;
  account?: string;
}

const TEXTAREA_CLASS =
  'w-full rounded-control border border-input bg-card px-3 py-2 text-sm text-text-primary transition-colors duration-150 placeholder:text-text-tertiary focus-visible:border-primary';

const defaultAccountName = (goalName: string) => tr('Tiết kiệm - {0}', goalName).slice(0, 60);

/**
 * Create/edit dialog for a savings fund (POST/PATCH /savings-goals). Each fund
 * holds its money in a SAVINGS account: a new one is created by default, or an
 * existing one can be chosen when creating.
 */
export function SavingsGoalFormDialog({ goal, onClose, onSaved }: SavingsGoalFormDialogProps) {
  const queryClient = useQueryClient();
  const [name, setName] = useState(goal?.name ?? '');
  const [type, setType] = useState<SavingsGoalType>(goal?.type ?? 'OTHER');
  const [status, setStatus] = useState<SavingsGoalStatus>(goal?.status ?? 'ACTIVE');
  const [targetDigits, setTargetDigits] = useState(
    goal ? moneyToWholeDigits(goal.targetAmount) : '',
  );
  const [startDate, setStartDate] = useState(goal?.startDate ?? todayDateKey());
  const [deadline, setDeadline] = useState(goal?.deadline ?? '');
  const [annualGoalId, setAnnualGoalId] = useState(goal?.linkedAnnualGoal?.id ?? '');
  const [accountMode, setAccountMode] = useState<'new' | 'existing'>('new');
  const [newAccountName, setNewAccountName] = useState('');
  const [accountId, setAccountId] = useState('');
  const [notes, setNotes] = useState(goal?.notes ?? '');
  const [errors, setErrors] = useState<FormErrors>({});
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const formRef = useRef<HTMLFormElement>(null);

  // DESIGN_SYSTEM §6.2: after a failed submit, focus moves to the first invalid field.
  useEffect(() => {
    formRef.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus();
  }, [errors]);

  const annualGoalsQuery = useQuery({
    queryKey: goalKeys.annualList(),
    queryFn: () => fetchAnnualGoals(),
  });
  const amountGoals = (annualGoalsQuery.data?.data ?? []).filter(
    (annualGoal) => annualGoal.metric === 'AMOUNT',
  );
  const accountsQuery = useQuery({
    queryKey: goalKeys.accounts,
    queryFn: fetchAccounts,
    enabled: !goal,
  });
  const savingsAccounts = (accountsQuery.data?.data ?? []).filter(
    (account) => account.type === 'SAVINGS' && !account.isArchived,
  );

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const nextErrors: FormErrors = {};
    const trimmedName = name.trim();
    const targetAmount = digitsToMoneyInput(targetDigits);

    if (!trimmedName) nextErrors.name = tr('Nhập tên quỹ tiết kiệm.');
    if (!isPositiveMoney(targetAmount)) {
      nextErrors.targetAmount = tr('Nhập số tiền mục tiêu lớn hơn 0đ.');
    }
    if (!isValidDateKey(startDate)) {
      nextErrors.dates = tr('Chọn ngày bắt đầu hợp lệ.');
    } else if (deadline && !isValidDateKey(deadline)) {
      nextErrors.dates = tr('Chọn hạn chót hợp lệ hoặc để trống.');
    } else if (deadline && deadline < startDate) {
      nextErrors.dates = tr('Hạn chót phải sau hoặc bằng ngày bắt đầu.');
    }
    if (!goal && accountMode === 'existing' && !accountId) {
      nextErrors.account = tr('Chọn một tài khoản tiết kiệm hiện có.');
    }

    setErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) return;

    const common = {
      name: trimmedName,
      type,
      targetAmount,
      startDate,
      deadline: deadline || null,
      annualGoalId: annualGoalId || null,
      notes: notes.trim() || null,
    };

    setSubmitting(true);
    setSubmitError(null);
    try {
      if (goal) {
        await updateSavingsGoal(goal.id, { ...common, status });
      } else {
        await createSavingsGoal({
          ...common,
          ...(accountMode === 'existing'
            ? { accountId }
            : { newAccountName: newAccountName.trim() || defaultAccountName(trimmedName) }),
        });
      }
      await invalidateGoalQueries(queryClient);
      onSaved(goal ? tr('Đã cập nhật quỹ tiết kiệm.') : tr('Đã tạo quỹ tiết kiệm mới.'));
    } catch (error) {
      setSubmitError(
        getApiErrorMessage(error, tr('Không thể lưu quỹ tiết kiệm. Vui lòng thử lại.')),
      );
      setSubmitting(false);
    }
  };

  const datesDescribedBy = `savings-dates-hint${errors.dates ? ' savings-dates-error' : ''}`;
  const targetText = formatVndMoney(digitsToMoneyInput(targetDigits));
  const preview = savingsPlanPreview({
    target: digitsToMoneyInput(targetDigits),
    saved: goal?.currentBalance ?? '0.00',
    deadline,
    today: todayDateKey(),
  });

  return (
    <Modal
      title={goal ? tr('Sửa quỹ tiết kiệm') : tr('Tạo quỹ tiết kiệm')}
      description={tr(
        'Mỗi quỹ giữ tiền trong một tài khoản tiết kiệm riêng; tiền nạp vào quỹ không phải chi tiêu.',
      )}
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

        <FormField
          id="savings-name"
          label={tr('Tên quỹ')}
          required
          hint={tr(
            'Đặt tên cho mục tiêu bạn muốn tiết kiệm tiền để thực hiện; tên hiện trên thẻ quỹ và trong báo cáo năm.',
          )}
          error={errors.name}
        >
          {(field) => (
            <Input
              {...field}
              value={name}
              maxLength={120}
              onChange={(event) => {
                setName(event.target.value);
              }}
              placeholder={tr('Ví dụ: Du lịch Nhật Bản 2027')}
              autoFocus
            />
          )}
        </FormField>

        <div className="grid gap-4 sm:grid-cols-2">
          <FormField
            id="savings-type"
            label={tr('Loại quỹ')}
            hint={tr('Chỉ để phân loại quỹ, không ảnh hưởng đến cách tính tiền.')}
          >
            {(field) => (
              <Select
                {...field}
                value={type}
                onChange={(event) => {
                  setType(event.target.value as SavingsGoalType);
                }}
              >
                {SAVINGS_GOAL_TYPES.map((option) => (
                  <option key={option} value={option}>
                    {SAVINGS_GOAL_TYPE_LABELS[option]}
                  </option>
                ))}
              </Select>
            )}
          </FormField>
          <FormField
            id="savings-target"
            label={tr('Số tiền mục tiêu')}
            required
            hint={tr('Tổng số tiền bạn cần tích luỹ để hoàn thành mục tiêu, tính bằng đồng (VNĐ).')}
            error={errors.targetAmount}
          >
            {(field) => (
              <MoneyInput
                {...field}
                value={targetDigits}
                onValueChange={setTargetDigits}
                placeholder="50.000.000"
              />
            )}
          </FormField>
        </div>

        <div className="space-y-1.5">
          <div className="grid grid-cols-2 gap-3 sm:gap-4">
            <div className="space-y-1.5">
              <Label htmlFor="savings-start-date">{tr('Ngày bắt đầu')}</Label>
              <Input
                id="savings-start-date"
                type="date"
                value={startDate}
                onChange={(event) => {
                  setStartDate(event.target.value);
                }}
                aria-invalid={errors.dates ? true : undefined}
                aria-describedby={datesDescribedBy}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="savings-deadline">{tr('Hạn chót (tuỳ chọn)')}</Label>
              <Input
                id="savings-deadline"
                type="date"
                value={deadline}
                onChange={(event) => {
                  setDeadline(event.target.value);
                }}
                aria-invalid={errors.dates ? true : undefined}
                aria-describedby={datesDescribedBy}
              />
            </div>
          </div>
          <p id="savings-dates-hint" className="text-xs leading-[18px] text-text-secondary">
            {tr(
              'Có hạn chót, FinMate tính số tiền cần để dành mỗi tháng (tính từ tháng này). Không có hạn thì để trống.',
            )}
          </p>
          <FieldMessage id="savings-dates-error" message={errors.dates} />
        </div>

        <div className={cn('grid gap-4', goal && 'sm:grid-cols-2')}>
          <FormField
            id="savings-linked-goal"
            label={tr('Mục tiêu năm liên kết')}
            hint={tr(
              'Tiền nạp (trừ tiền rút) vào quỹ trong thời gian của mục tiêu năm được cộng vào tiến độ mục tiêu đó.',
            )}
          >
            {(field) => (
              <Select
                {...field}
                value={annualGoalId}
                onChange={(event) => {
                  setAnnualGoalId(event.target.value);
                }}
              >
                <option value="">{tr('Không liên kết')}</option>
                {amountGoals.map((annualGoal) => (
                  <option key={annualGoal.id} value={annualGoal.id}>
                    {annualGoal.title} · {annualGoal.planYear}
                  </option>
                ))}
              </Select>
            )}
          </FormField>
          {goal ? (
            <FormField
              id="savings-status"
              label={tr('Trạng thái')}
              hint={tr(
                'Chỉ quỹ “Đang tích luỹ” mới nạp thêm được; đổi trạng thái không xoá số dư hay lịch sử.',
              )}
            >
              {(field) => (
                <Select
                  {...field}
                  value={status}
                  onChange={(event) => {
                    setStatus(event.target.value as SavingsGoalStatus);
                  }}
                >
                  {SAVINGS_GOAL_STATUSES.map((option) => (
                    <option key={option} value={option}>
                      {SAVINGS_GOAL_STATUS_LABELS[option]}
                    </option>
                  ))}
                </Select>
              )}
            </FormField>
          ) : null}
        </div>

        {goal ? (
          <p className="rounded-inner bg-surface-subtle px-3 py-2 text-[12px] leading-5 text-text-secondary">
            {tr('Tài khoản tiết kiệm: ')}
            <span className="font-semibold">{goal.account.name}</span>
          </p>
        ) : (
          <fieldset className="space-y-2" aria-describedby="savings-account-hint">
            <legend className="text-sm font-medium leading-5 text-navy-950">
              {tr('Tài khoản giữ tiền của quỹ')}
            </legend>
            <p id="savings-account-hint" className="text-xs leading-[18px] text-text-secondary">
              {tr(
                'Tiền nạp vào quỹ được chuyển vào tài khoản tiết kiệm này; tài khoản cũng hiện trong trang Tài khoản.',
              )}
            </p>
            <label className="flex min-h-11 items-center gap-2 text-[12.5px] text-text-primary lg:min-h-10">
              <input
                type="radio"
                name="savings-account-mode"
                checked={accountMode === 'new'}
                onChange={() => {
                  setAccountMode('new');
                }}
                className="size-4 accent-primary"
              />
              {tr('Tạo tài khoản tiết kiệm mới')}
            </label>
            {accountMode === 'new' ? (
              <FormField
                id="savings-new-account"
                label={tr('Tên tài khoản tiết kiệm mới')}
                hint={tr('Để trống để dùng tên gợi ý.')}
                className="pl-6"
              >
                {(field) => (
                  <Input
                    {...field}
                    value={newAccountName}
                    maxLength={60}
                    onChange={(event) => {
                      setNewAccountName(event.target.value);
                    }}
                    placeholder={defaultAccountName(name.trim() || tr('tên quỹ'))}
                  />
                )}
              </FormField>
            ) : null}
            <label className="flex min-h-11 items-center gap-2 text-[12.5px] text-text-primary lg:min-h-10">
              <input
                type="radio"
                name="savings-account-mode"
                checked={accountMode === 'existing'}
                disabled={savingsAccounts.length === 0}
                onChange={() => {
                  setAccountMode('existing');
                }}
                className="size-4 accent-primary"
              />
              {tr('Dùng tài khoản tiết kiệm hiện có')}
              {savingsAccounts.length === 0 ? (
                <span className="text-text-secondary">{tr('(chưa có tài khoản tiết kiệm)')}</span>
              ) : null}
            </label>
            {accountMode === 'existing' ? (
              <FormField
                id="savings-existing-account"
                label={tr('Tài khoản tiết kiệm hiện có')}
                required
                hint={tr(
                  'Số dư sẵn có của tài khoản không tính vào tiến độ quỹ; chỉ tiền nạp qua quỹ mới được tính.',
                )}
                error={errors.account}
                className="pl-6"
              >
                {(field) => (
                  <Select
                    {...field}
                    value={accountId}
                    onChange={(event) => {
                      setAccountId(event.target.value);
                    }}
                  >
                    <option value="">{tr('Chọn tài khoản')}</option>
                    {savingsAccounts.map((account) => (
                      <option key={account.id} value={account.id}>
                        {account.name}
                      </option>
                    ))}
                  </Select>
                )}
              </FormField>
            ) : null}
          </fieldset>
        )}

        <FormField
          id="savings-notes"
          label={tr('Ghi chú')}
          hint={tr('Tuỳ chọn; hiện trên trang chi tiết quỹ.')}
        >
          {(field) => (
            <textarea
              {...field}
              value={notes}
              maxLength={2000}
              onChange={(event) => {
                setNotes(event.target.value);
              }}
              rows={3}
              placeholder={tr('Ví dụ: chỉ dùng cho trường hợp khẩn cấp.')}
              className={TEXTAREA_CLASS}
            />
          )}
        </FormField>

        {preview ? (
          <AlertBanner tone="info" title={tr('Xem trước')}>
            {preview.kind === 'monthly' ? (
              <>
                <p>
                  {tr(
                    'Để đạt mục tiêu {0} trước tháng {1}, bạn cần tiết kiệm trung bình khoảng ',
                    targetText,
                    formatMonthYear(deadline),
                  )}
                  <span className="font-semibold">{formatVndMoney(preview.monthly)}</span>
                  {tr(' mỗi tháng.')}
                </p>
                <p>
                  {tr(
                    'Cách tính: {0} còn thiếu ÷ {1} tháng (từ tháng này đến tháng hạn chót), làm tròn lên.',
                    formatVndMoney(preview.remaining),
                    preview.months,
                  )}
                </p>
              </>
            ) : preview.kind === 'reached' ? (
              <p>{tr('Quỹ đã có đủ {0}, không cần nạp thêm.', targetText)}</p>
            ) : preview.kind === 'overdue' ? (
              <p>
                {tr(
                  'Hạn chót đã qua nên FinMate không tính được số tiền cần để dành mỗi tháng. Hãy chọn hạn chót từ hôm nay trở đi.',
                )}
              </p>
            ) : (
              <p>
                {tr(
                  'Không có hạn chót nên FinMate không tính số tiền cần mỗi tháng. Tiến độ (%) = số dư quỹ ÷ {0}{1}.',
                  targetText,
                  goal ? tr(', hiện đạt {0}', formatPercent(preview.progress)) : '',
                )}
              </p>
            )}
            {goal ? null : (
              <p className="mt-1">
                {tr(
                  'Sau khi lưu, quỹ xuất hiện trong danh sách Tiết kiệm{0}; mỗi lần bạn nạp tiền, tiến độ sẽ tăng lên.',
                  accountMode === 'new' ? tr(' cùng một tài khoản tiết kiệm mới') : '',
                )}
              </p>
            )}
          </AlertBanner>
        ) : null}

        <ModalActions>
          <Button type="button" variant="secondary" onClick={onClose}>
            {tr('Huỷ')}
          </Button>
          <Button type="submit" className="sm:min-w-[140px]" disabled={submitting}>
            <Save className="size-4" aria-hidden="true" />
            {submitting ? tr('Đang lưu…') : tr('Lưu quỹ')}
          </Button>
        </ModalActions>
      </form>
    </Modal>
  );
}
