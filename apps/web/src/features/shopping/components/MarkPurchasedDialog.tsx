import { tr } from '@/lib/i18n';
import { useState, type FormEvent } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Check } from 'lucide-react';
import { AlertBanner } from '@/components/ui/alert-banner';
import { Button } from '@/components/ui/button';
import { FormField } from '@/components/ui/form-field';
import { Input } from '@/components/ui/input';
import { MoneyInput } from '@/components/ui/money-input';
import { Select } from '@/components/ui/select';
import { formatPercentDisplay } from '@/features/budget/monthly-budget-format';
import { fetchMonthlyBudget } from '@/features/budget/useMonthlyBudget';
import { Modal } from '@/features/goals/components/Modal';
import { formatDateVi, isValidDateKey, todayDateKey } from '@/features/calendar/date-utils';
import { formatVndMoney } from '@/features/transactions/format';
import { apiRequest, getApiErrorMessage } from '@/lib/api-client';
import { USE_PREVIEW_STORES } from '@/lib/runtime-mode';
import { balanceAfterExpense, budgetLineAfterPurchase } from '../purchase-preview';
import type { ShoppingItem } from '../types';
import { usePurchaseOptions } from '../usePurchaseOptions';

const MAX_PRICE = 1_000_000_000_000;

export interface PurchaseDetails {
  actualPrice: number;
  purchasedAt: string;
  fundingAccount: string;
  expenseCategory: string;
}

export interface MarkPurchasedDialogProps {
  item: ShoppingItem;
  eventTitle?: string | null;
  onClose: () => void;
  onSubmit: (details: PurchaseDetails) => void | Promise<void>;
}

/**
 * Mark-purchased flow: requires actual price, purchase date, funding account
 * and expense category. In the API app the choices come from the user's own
 * accounts/categories; validation errors stay inline and server errors are
 * shown above the actions without losing the form values.
 */
export function MarkPurchasedDialog({
  item,
  eventTitle,
  onClose,
  onSubmit,
}: MarkPurchasedDialogProps) {
  const queryClient = useQueryClient();
  const {
    accounts,
    categories,
    isLoading: optionsLoading,
    error: optionsError,
  } = usePurchaseOptions();

  const [digits, setDigits] = useState('');
  const [purchasedAt, setPurchasedAt] = useState(todayDateKey());
  const [accountChoice, setAccountChoice] = useState('');
  const [categoryChoice, setCategoryChoice] = useState('');
  const [errors, setErrors] = useState<{
    price?: string;
    date?: string;
    account?: string;
    category?: string;
  }>({});
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [creatingAccount, setCreatingAccount] = useState(false);

  // Default to the first server option until the user picks one; derived in
  // render so options arriving asynchronously need no syncing effect.
  const account = accountChoice || accounts[0]?.value || '';
  const category = categoryChoice || categories[0]?.value || '';

  // "Xem trước" inputs: the expense lands in the budget month of the purchase date.
  const amount = Number(digits);
  const amountValid = digits !== '' && Number.isSafeInteger(amount) && amount > 0;
  const dateValid = isValidDateKey(purchasedAt);
  const [budgetYear, budgetMonth] = purchasedAt.split('-').map(Number);
  const budgetQuery = useQuery({
    queryKey: ['budgets', budgetYear, budgetMonth],
    queryFn: () => fetchMonthlyBudget(budgetYear ?? 0, budgetMonth ?? 0),
    enabled: !USE_PREVIEW_STORES && dateValid,
    staleTime: 30_000,
  });
  const selectedAccount = accounts.find((option) => option.value === account);
  const selectedCategory = categories.find((option) => option.value === category);
  const balanceAfter =
    selectedAccount?.balance !== undefined
      ? balanceAfterExpense(selectedAccount.balance, amount)
      : null;
  const budgetItem = budgetQuery.data?.data[0]?.items.find(
    (entry) => entry.category.id === category,
  );
  const budgetAfter = budgetItem ? budgetLineAfterPurchase(budgetItem, amount) : null;
  // Preview stores never write a ledger expense, so there is nothing to preview there.
  const showPreview = !USE_PREVIEW_STORES && amountValid && amount <= MAX_PRICE && dateValid;

  const handleQuickCreateAccount = async () => {
    setCreatingAccount(true);
    setSubmitError(null);
    try {
      await apiRequest('/accounts', {
        method: 'POST',
        body: { name: tr('Tiền mặt'), type: 'CASH', openingBalance: '0' },
      });
      await queryClient.invalidateQueries({ queryKey: ['accounts'] });
    } catch (error) {
      setSubmitError(
        getApiErrorMessage(error, tr('Không thể tạo tài khoản mặc định. Vui lòng thử lại.')),
      );
    } finally {
      setCreatingAccount(false);
    }
  };

  const handleSubmit = async (submitEvent: FormEvent<HTMLFormElement>) => {
    submitEvent.preventDefault();
    const nextErrors: typeof errors = {};
    if (!digits || !Number.isFinite(amount) || amount <= 0) {
      nextErrors.price = tr('Nhập giá thực tế lớn hơn 0đ.');
    } else if (amount > MAX_PRICE) {
      nextErrors.price = tr('Giá tối đa là 1.000.000.000.000đ.');
    }
    if (!isValidDateKey(purchasedAt)) {
      nextErrors.date = tr('Chọn ngày mua hợp lệ.');
    }
    if (!account) nextErrors.account = tr('Chọn tài khoản chi.');
    if (!category) nextErrors.category = tr('Chọn danh mục chi.');
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) return;

    setSubmitError(null);
    setSubmitting(true);
    try {
      await onSubmit({
        actualPrice: Math.round(amount),
        purchasedAt,
        fundingAccount: account,
        expenseCategory: category,
      });
    } catch (error) {
      setSubmitError(getApiErrorMessage(error, tr('Không thể đánh dấu đã mua. Vui lòng thử lại.')));
    } finally {
      setSubmitting(false);
    }
  };

  const optionsReady = !optionsLoading && accounts.length > 0 && categories.length > 0;
  const canQuickCreate =
    !USE_PREVIEW_STORES && !optionsLoading && !optionsError && accounts.length === 0;

  return (
    <Modal
      title={tr('Đánh dấu đã mua')}
      description={tr('Nhập giá thực tế cho “{0}”.', item.name)}
      onClose={onClose}
    >
      <form noValidate onSubmit={handleSubmit} className="space-y-4">
        <div className="rounded-inner border border-border bg-surface-subtle px-3.5 py-3 text-[12px] leading-5 text-text-secondary">
          <p>
            {tr('Giá dự kiến: ')}
            <span className="font-semibold text-navy-950 tabular-nums">
              {tr(
                '{0}đ',
                new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 0 }).format(
                  item.estimatedPrice,
                ),
              )}
            </span>
          </p>
          <p className="mt-0.5">
            {USE_PREVIEW_STORES ? (
              <>
                {tr(
                  'Bản xem trước ghi nhận món đã mua nhưng chưa tạo giao dịch trong sổ. Khi nối API, thao tác này tạo đúng một khoản chi thực tế{0}.',
                  eventTitle ? tr(' và thêm chi phí vào sự kiện “{0}”', eventTitle) : '',
                )}
              </>
            ) : (
              <>
                {tr(
                  'Thao tác này tạo đúng một khoản chi thực tế{0}.',
                  eventTitle ? tr(' và thêm chi phí vào sự kiện “{0}”', eventTitle) : '',
                )}
              </>
            )}
          </p>
        </div>

        {optionsError ? (
          <AlertBanner tone="danger" title={tr('Không thể tải danh sách tài khoản/danh mục')}>
            {optionsError}
          </AlertBanner>
        ) : null}

        {canQuickCreate ? (
          <AlertBanner tone="warning" title={tr('Chưa có tài khoản chi')}>
            <p>
              {tr(
                'Bạn cần một tài khoản hoạt động để ghi khoản chi. Tạo nhanh tài khoản “Tiền mặt” rồi tiếp tục, hoặc thêm tài khoản khác ở trang Tài khoản.',
              )}
            </p>
            <Button
              type="button"
              size="sm"
              variant="secondary"
              className="mt-2"
              disabled={creatingAccount}
              onClick={() => {
                void handleQuickCreateAccount();
              }}
            >
              {creatingAccount ? tr('Đang tạo…') : tr('Tạo tài khoản Tiền mặt')}
            </Button>
          </AlertBanner>
        ) : null}

        <div className="grid gap-4 sm:grid-cols-2">
          <FormField
            id="purchase-price"
            label={tr('Giá thực tế')}
            required
            hint={tr('Số tiền bạn đã thực trả, kể cả khi khác giá dự kiến.')}
            error={errors.price}
          >
            {(field) => (
              <MoneyInput
                {...field}
                value={digits}
                onValueChange={setDigits}
                placeholder="7.900.000"
                autoFocus
              />
            )}
          </FormField>
          <FormField
            id="purchase-date"
            label={tr('Ngày mua')}
            hint={tr('Khoản chi được tính vào ngân sách và báo cáo của tháng có ngày này.')}
            error={errors.date}
          >
            {(field) => (
              <Input
                {...field}
                type="date"
                value={purchasedAt}
                onChange={(changeEvent) => {
                  setPurchasedAt(changeEvent.target.value);
                }}
              />
            )}
          </FormField>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <FormField
            id="purchase-account"
            label={tr('Tài khoản chi')}
            hint={tr('Tài khoản bạn đã dùng để trả tiền cho món này.')}
            error={errors.account}
          >
            {(field) => (
              <Select
                {...field}
                value={account}
                disabled={optionsLoading || accounts.length === 0}
                onChange={(changeEvent) => {
                  setAccountChoice(changeEvent.target.value);
                }}
              >
                {accounts.length === 0 ? <option value="">{tr('Đang tải…')}</option> : null}
                {accounts.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </Select>
            )}
          </FormField>
          <FormField
            id="purchase-category"
            label={tr('Danh mục chi')}
            hint={tr('Nhóm chi tiêu dùng cho ngân sách và báo cáo theo danh mục.')}
            error={errors.category}
          >
            {(field) => (
              <Select
                {...field}
                value={category}
                disabled={optionsLoading || categories.length === 0}
                onChange={(changeEvent) => {
                  setCategoryChoice(changeEvent.target.value);
                }}
              >
                {categories.length === 0 ? <option value="">{tr('Đang tải…')}</option> : null}
                {categories.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </Select>
            )}
          </FormField>
        </div>

        {showPreview && selectedAccount && selectedCategory ? (
          <AlertBanner tone="info" title={tr('Xem trước')}>
            <ul className="space-y-0.5">
              <li>
                {tr(
                  'Ghi 1 khoản chi {0} từ “{1}”, danh mục “{2}”, ngày {3}.',
                  formatVndMoney(String(amount)),
                  selectedAccount.label,
                  selectedCategory.label,
                  formatDateVi(purchasedAt),
                )}
              </li>
              {selectedAccount.balance !== undefined && balanceAfter !== null ? (
                <li>
                  {tr(
                    'Số dư “{0}”: {1} → ',
                    selectedAccount.label,
                    formatVndMoney(selectedAccount.balance),
                  )}
                  <span className="font-semibold">{formatVndMoney(balanceAfter)}</span>
                  {balanceAfter.startsWith('-') ? tr(' (số dư sẽ âm)') : ''}.
                </li>
              ) : null}
              {budgetQuery.isSuccess ? (
                budgetAfter ? (
                  <li>
                    {tr('Ngân sách “{0}” tháng ', selectedCategory.label)}
                    {budgetMonth}/{budgetYear}
                    {tr(
                      ': đã chi {0} / {1}{2}{3}',
                      formatVndMoney(budgetAfter.actual),
                      formatVndMoney(budgetAfter.planned),
                      budgetAfter.utilizationPercent !== null
                        ? ` (${formatPercentDisplay(budgetAfter.utilizationPercent)})`
                        : '',
                      budgetAfter.remaining.startsWith('-')
                        ? tr(', vượt {0}.', formatVndMoney(budgetAfter.remaining.slice(1)))
                        : tr(', còn {0}.', formatVndMoney(budgetAfter.remaining)),
                    )}
                  </li>
                ) : (
                  <li>
                    {tr('Tháng ')}
                    {budgetMonth}/{budgetYear}
                    {tr(' chưa có ngân sách cho danh mục “{0}”.', selectedCategory.label)}
                  </li>
                )
              ) : null}
            </ul>
          </AlertBanner>
        ) : null}

        {submitError ? (
          <AlertBanner tone="danger" role="alert">
            {submitError}
          </AlertBanner>
        ) : null}

        <div className="flex flex-col-reverse gap-2 border-t border-border pt-4 sm:flex-row sm:justify-end">
          <Button type="button" variant="secondary" onClick={onClose}>
            {tr('Huỷ')}
          </Button>
          <Button type="submit" disabled={submitting || !optionsReady}>
            <Check className="size-4" aria-hidden="true" />
            {tr('Xác nhận đã mua')}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
