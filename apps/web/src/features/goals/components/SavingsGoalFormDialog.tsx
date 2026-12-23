import { useState, type FormEvent } from 'react';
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
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { MoneyInput } from '@/components/ui/money-input';
import { Select } from '@/components/ui/select';
import {
  digitsToMoneyInput,
  isPositiveMoney,
  isValidDateKey,
  moneyToWholeDigits,
  todayDateKey,
} from '@/features/transactions/format';
import { getApiErrorMessage } from '@/lib/api-client';
import { SAVINGS_GOAL_STATUS_LABELS, SAVINGS_GOAL_TYPE_LABELS } from '../format';
import {
  createSavingsGoal,
  fetchAccounts,
  fetchAnnualGoals,
  goalKeys,
  invalidateGoalQueries,
  updateSavingsGoal,
} from '../goals-api';
import { FieldError } from './FieldError';
import { Modal } from './Modal';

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
  'w-full rounded-control border border-input bg-card px-3 py-2 text-sm text-text-primary shadow-[0_1px_2px_rgba(23,37,65,0.03)] transition-colors duration-150 placeholder:text-text-tertiary focus-visible:border-primary focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-[rgba(79,125,243,0.22)]';

const defaultAccountName = (goalName: string) => `Tiết kiệm - ${goalName}`.slice(0, 60);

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

    if (!trimmedName) nextErrors.name = 'Nhập tên quỹ tiết kiệm.';
    if (!isPositiveMoney(targetAmount)) {
      nextErrors.targetAmount = 'Nhập số tiền mục tiêu lớn hơn 0đ.';
    }
    if (!isValidDateKey(startDate)) {
      nextErrors.dates = 'Chọn ngày bắt đầu hợp lệ.';
    } else if (deadline && !isValidDateKey(deadline)) {
      nextErrors.dates = 'Chọn hạn chót hợp lệ hoặc để trống.';
    } else if (deadline && deadline < startDate) {
      nextErrors.dates = 'Hạn chót phải sau hoặc bằng ngày bắt đầu.';
    }
    if (!goal && accountMode === 'existing' && !accountId) {
      nextErrors.account = 'Chọn tài khoản tiết kiệm.';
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
      onSaved(goal ? 'Đã cập nhật quỹ tiết kiệm.' : 'Đã tạo quỹ tiết kiệm mới.');
    } catch (error) {
      setSubmitError(getApiErrorMessage(error, 'Không thể lưu quỹ tiết kiệm. Vui lòng thử lại.'));
      setSubmitting(false);
    }
  };

  return (
    <Modal
      title={goal ? 'Sửa quỹ tiết kiệm' : 'Tạo quỹ tiết kiệm'}
      description="Mỗi quỹ giữ tiền trong một tài khoản tiết kiệm riêng; tiền nạp vào quỹ không phải chi tiêu."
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
          <Label htmlFor="savings-name">
            Tên quỹ{' '}
            <span aria-hidden="true" className="text-danger">
              *
            </span>
          </Label>
          <Input
            id="savings-name"
            value={name}
            maxLength={120}
            onChange={(event) => {
              setName(event.target.value);
            }}
            placeholder="Ví dụ: Quỹ khẩn cấp"
            autoFocus
            aria-required="true"
            aria-invalid={errors.name ? true : undefined}
            aria-describedby={errors.name ? 'savings-name-error' : undefined}
          />
          <FieldError id="savings-name-error" message={errors.name} />
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="savings-type">Loại quỹ</Label>
            <Select
              id="savings-type"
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
          </div>
          {goal ? (
            <div className="space-y-1.5">
              <Label htmlFor="savings-status">Trạng thái</Label>
              <Select
                id="savings-status"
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
            </div>
          ) : null}
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="savings-target">
            Số tiền mục tiêu{' '}
            <span aria-hidden="true" className="text-danger">
              *
            </span>
          </Label>
          <MoneyInput
            id="savings-target"
            value={targetDigits}
            onValueChange={setTargetDigits}
            placeholder="60.000.000"
            aria-required="true"
            aria-invalid={errors.targetAmount ? true : undefined}
            aria-describedby={errors.targetAmount ? 'savings-target-error' : undefined}
          />
          <FieldError id="savings-target-error" message={errors.targetAmount} />
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="savings-start-date">Ngày bắt đầu</Label>
            <Input
              id="savings-start-date"
              type="date"
              value={startDate}
              onChange={(event) => {
                setStartDate(event.target.value);
              }}
              aria-invalid={errors.dates ? true : undefined}
              aria-describedby={errors.dates ? 'savings-dates-error' : undefined}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="savings-deadline">Hạn chót (tuỳ chọn)</Label>
            <Input
              id="savings-deadline"
              type="date"
              value={deadline}
              onChange={(event) => {
                setDeadline(event.target.value);
              }}
              aria-invalid={errors.dates ? true : undefined}
              aria-describedby={errors.dates ? 'savings-dates-error' : undefined}
            />
          </div>
        </div>
        <FieldError id="savings-dates-error" message={errors.dates} />

        <div className="space-y-1.5">
          <Label htmlFor="savings-linked-goal">Mục tiêu năm liên kết</Label>
          <Select
            id="savings-linked-goal"
            value={annualGoalId}
            onChange={(event) => {
              setAnnualGoalId(event.target.value);
            }}
          >
            <option value="">Không liên kết</option>
            {amountGoals.map((annualGoal) => (
              <option key={annualGoal.id} value={annualGoal.id}>
                {annualGoal.title} · {annualGoal.planYear}
              </option>
            ))}
          </Select>
          <p className="text-xs leading-4 text-text-tertiary">
            Khi liên kết, các khoản nạp ròng vào quỹ sẽ được tính vào tiến độ mục tiêu năm.
          </p>
        </div>

        {goal ? (
          <p className="rounded-inner border border-border bg-surface-subtle px-3 py-2 text-[12px] leading-5 text-text-secondary">
            Tài khoản tiết kiệm: <span className="font-semibold">{goal.account.name}</span>
          </p>
        ) : (
          <fieldset className="space-y-2">
            <legend className="text-sm font-medium leading-5 text-navy-950">
              Tài khoản giữ tiền của quỹ
            </legend>
            <label className="flex items-center gap-2 text-[12.5px] text-text-primary">
              <input
                type="radio"
                name="savings-account-mode"
                checked={accountMode === 'new'}
                onChange={() => {
                  setAccountMode('new');
                }}
                className="size-4 accent-[var(--blue-500)]"
              />
              Tạo tài khoản tiết kiệm mới
            </label>
            {accountMode === 'new' ? (
              <Input
                aria-label="Tên tài khoản tiết kiệm mới"
                value={newAccountName}
                maxLength={60}
                onChange={(event) => {
                  setNewAccountName(event.target.value);
                }}
                placeholder={defaultAccountName(name.trim() || 'tên quỹ')}
              />
            ) : null}
            <label className="flex items-center gap-2 text-[12.5px] text-text-primary">
              <input
                type="radio"
                name="savings-account-mode"
                checked={accountMode === 'existing'}
                disabled={savingsAccounts.length === 0}
                onChange={() => {
                  setAccountMode('existing');
                }}
                className="size-4 accent-[var(--blue-500)]"
              />
              Dùng tài khoản tiết kiệm hiện có
              {savingsAccounts.length === 0 ? (
                <span className="text-text-tertiary">(chưa có tài khoản tiết kiệm)</span>
              ) : null}
            </label>
            {accountMode === 'existing' ? (
              <Select
                aria-label="Tài khoản tiết kiệm hiện có"
                value={accountId}
                onChange={(event) => {
                  setAccountId(event.target.value);
                }}
                aria-invalid={errors.account ? true : undefined}
                aria-describedby={errors.account ? 'savings-account-error' : undefined}
              >
                <option value="">Chọn tài khoản</option>
                {savingsAccounts.map((account) => (
                  <option key={account.id} value={account.id}>
                    {account.name}
                  </option>
                ))}
              </Select>
            ) : null}
            <FieldError id="savings-account-error" message={errors.account} />
          </fieldset>
        )}

        <div className="space-y-1.5">
          <Label htmlFor="savings-notes">Ghi chú</Label>
          <textarea
            id="savings-notes"
            value={notes}
            maxLength={2000}
            onChange={(event) => {
              setNotes(event.target.value);
            }}
            rows={3}
            placeholder="Ví dụ: chỉ dùng cho trường hợp khẩn cấp."
            className={TEXTAREA_CLASS}
          />
        </div>

        <div className="flex flex-col-reverse gap-2 border-t border-border pt-4 sm:flex-row sm:justify-end">
          <Button type="button" variant="secondary" onClick={onClose}>
            Huỷ
          </Button>
          <Button type="submit" className="sm:min-w-[140px]" disabled={submitting}>
            <Save className="size-4" aria-hidden="true" />
            {submitting ? 'Đang lưu…' : 'Lưu quỹ'}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
