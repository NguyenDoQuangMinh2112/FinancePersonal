import { tr } from '@/lib/i18n';
import { useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useNavigate, useParams } from 'react-router';
import { ArrowLeft, LoaderCircle, Pencil, Trash2, Undo2 } from 'lucide-react';
import { DEFAULT_TIMEZONE, type TransactionDetailDto } from '@finmate/contracts';
import { AppShell } from '@/components/layout/AppShell';
import { DataLoadState } from '@/components/layout/DataLoadState';
import { AlertBanner } from '@/components/ui/alert-banner';
import { Button } from '@/components/ui/button';
import { CategoryIcon } from '@/components/ui/category-icon';
import { FormField } from '@/components/ui/form-field';
import { Input } from '@/components/ui/input';
import { MoneyInput } from '@/components/ui/money-input';
import { AttachmentsSection } from '@/features/attachments/AttachmentsSection';
import { useAuth } from '@/features/auth/auth-context';
import { dateKeyInZone } from '@/features/dashboard/dashboard-api';
import { shellData } from '@/features/dashboard/shell-data';
import { Modal } from '@/features/goals/components/Modal';
import { Toast } from '@/features/goals/components/Toast';
import { apiRequest, getApiErrorMessage } from '@/lib/api-client';
import { cn } from '@/lib/utils';
import {
  fetchTransactionDetail,
  invalidateTransactionQueries,
  isNotFoundError,
  shouldRetryTransactionQuery,
  transactionKeys,
} from './api';
import {
  AMOUNT_TONE,
  TRANSACTION_TYPE_LABELS,
  digitsToMoneyInput,
  formatDateDisplay,
  formatDateTimeDisplay,
  formatSignedTransactionAmount,
  formatVndMoney,
  isPositiveMoney,
  isValidDateKey,
  moneyToWholeDigits,
  parseMoneyToCents,
} from './format';
import { UUID_PATTERN } from './transaction-filters';
import { TransactionFormDialog } from './TransactionFormDialog';

interface ToastState {
  id: number;
  message: string;
}

type DialogKind = 'edit' | 'refund' | 'delete';

interface RefundDialogProps {
  transaction: TransactionDetailDto;
  today: string;
  onClose: () => void;
  onSaved: (message: string) => void;
}

/** “Thêm hoàn tiền”: the remaining refundable amount comes from the loaded record, never recomputed. */
function RefundDialog({ transaction, today, onClose, onSaved }: RefundDialogProps) {
  const queryClient = useQueryClient();
  const remaining = transaction.remainingRefundable ?? '0.00';
  const [amountDigits, setAmountDigits] = useState('');
  const [date, setDate] = useState(today);
  const [description, setDescription] = useState(
    tr('Hoàn tiền: {0}', transaction.description).slice(0, 200),
  );
  const [errors, setErrors] = useState<{ amount?: string; date?: string }>({});
  const [serverError, setServerError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (submitting) return;
    const amount = digitsToMoneyInput(amountDigits);
    const nextErrors: typeof errors = {};
    if (/^0*$/.test(amountDigits)) {
      nextErrors.amount = tr('Nhập số tiền hoàn lớn hơn 0đ.');
    } else if ((parseMoneyToCents(amount) ?? 0n) > (parseMoneyToCents(remaining) ?? 0n)) {
      nextErrors.amount = tr('Số tiền hoàn tối đa {0}.', formatVndMoney(remaining));
    }
    if (!isValidDateKey(date)) nextErrors.date = tr('Chọn ngày hoàn tiền.');
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) return;

    setSubmitting(true);
    setServerError(null);
    try {
      await apiRequest(`/transactions/${transaction.id}/refunds`, {
        method: 'POST',
        body: { amount, transactionDate: date, description: description.trim() || null },
      });
      void invalidateTransactionQueries(queryClient);
      onSaved(tr('Đã thêm khoản hoàn tiền.'));
    } catch (error) {
      setServerError(getApiErrorMessage(error, tr('Không thể thêm hoàn tiền. Vui lòng thử lại.')));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal
      title={tr('Thêm hoàn tiền')}
      description={tr('Khoản hoàn tiền làm giảm chi tiêu và không được tính là thu nhập.')}
      onClose={onClose}
    >
      <form noValidate onSubmit={handleSubmit} className="space-y-4">
        {serverError ? (
          <AlertBanner tone="danger" role="alert">
            {serverError}
          </AlertBanner>
        ) : null}

        <div className="space-y-1">
          <FormField
            id="refund-amount"
            label={tr('Số tiền hoàn')}
            required
            hint={tr(
              'Còn có thể hoàn {0}. Tiền hoàn được cộng lại vào {1}.',
              formatVndMoney(remaining),
              transaction.account.name,
            )}
            error={errors.amount}
          >
            {(field) => (
              <MoneyInput
                {...field}
                value={amountDigits}
                onValueChange={(digits) => {
                  setAmountDigits(digits);
                  setErrors((current) => ({ ...current, amount: undefined }));
                }}
                placeholder="50.000"
                disabled={submitting}
              />
            )}
          </FormField>
          <Button
            type="button"
            variant="link"
            size="sm"
            className="px-0"
            disabled={submitting}
            onClick={() => {
              setAmountDigits(moneyToWholeDigits(remaining));
              setErrors((current) => ({ ...current, amount: undefined }));
            }}
          >
            {tr('Dùng số còn lại {0}', formatVndMoney(remaining))}
          </Button>
        </div>

        <FormField
          id="refund-date"
          label={tr('Ngày hoàn')}
          required
          hint={tr('Khoản hoàn làm giảm chi tiêu của tháng chứa ngày này.')}
          error={errors.date}
        >
          {(field) => (
            <Input
              {...field}
              type="date"
              value={date}
              onChange={(event) => {
                setDate(event.target.value);
                setErrors((current) => ({ ...current, date: undefined }));
              }}
              disabled={submitting}
            />
          )}
        </FormField>

        <FormField
          id="refund-description"
          label={tr('Mô tả (tuỳ chọn)')}
          hint={tr('Điền sẵn theo khoản chi gốc; sửa nếu muốn ghi rõ lý do hoàn.')}
        >
          {(field) => (
            <Input
              {...field}
              value={description}
              onChange={(event) => setDescription(event.target.value)}
              maxLength={200}
              placeholder={tr('Ví dụ: Hoàn tiền voucher')}
              disabled={submitting}
            />
          )}
        </FormField>

        <div className="flex flex-col-reverse gap-2 border-t border-border pt-4 sm:flex-row sm:justify-end">
          <Button type="button" variant="secondary" onClick={onClose} disabled={submitting}>
            {tr('Hủy')}
          </Button>
          <Button type="submit" disabled={submitting} className="sm:min-w-[140px]">
            {submitting ? (
              <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
            ) : (
              <Undo2 className="size-4" aria-hidden="true" />
            )}
            {tr('Lưu hoàn tiền')}
          </Button>
        </div>
      </form>
    </Modal>
  );
}

function LinkCard({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="rounded-card border border-border bg-card p-4 sm:p-5">
      <h2 className="font-display text-[16px] font-bold text-navy-950">{title}</h2>
      <div className="mt-2 text-[12.5px] leading-5 text-text-secondary">{children}</div>
    </section>
  );
}

/** Why the API would refuse a delete (409), shown before the user tries. */
function deleteBlocker(transaction: TransactionDetailDto): ReactNode {
  if (transaction.type === 'EXPENSE' && transaction.refunds.length > 0) {
    return tr('Khoản chi này đã có hoàn tiền. Hãy xoá các khoản hoàn tiền trước.');
  }
  if (transaction.links.event) {
    return (
      <>
        {tr(
          'Giao dịch đang liên kết với sự kiện “{0}”. Hãy bỏ liên kết trong ',
          transaction.links.event.title,
        )}
        <Link to={`/events/${transaction.links.event.id}`} className="font-semibold underline">
          {tr('sự kiện')}
        </Link>
        {tr(' trước.')}
      </>
    );
  }
  if (transaction.links.shoppingItem) {
    return (
      <>
        {tr(
          'Giao dịch được tạo từ món mua sắm “{0}”. Hãy hoàn tác việc mua trong ',
          transaction.links.shoppingItem.name,
        )}
        <Link to="/shopping" className="font-semibold underline">
          {tr('Mua sắm')}
        </Link>
        .
      </>
    );
  }
  return null;
}

/**
 * `/transactions/:id`: one ledger entry with its refunds and links (DESIGN_SYSTEM §9.4).
 * Edit/refund/delete go through the API; balances and refund totals come from the server.
 */
export function TransactionDetailPage() {
  const { id = '' } = useParams();
  const { user } = useAuth();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const validId = UUID_PATTERN.test(id);
  const query = useQuery({
    queryKey: transactionKeys.detail(id),
    queryFn: () => fetchTransactionDetail(id),
    enabled: validId,
    retry: shouldRetryTransactionQuery,
  });
  const [dialog, setDialog] = useState<DialogKind | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [toast, setToast] = useState<ToastState | null>(null);
  const today = dateKeyInZone(new Date(), user?.timezone ?? DEFAULT_TIMEZONE);
  const transaction = query.data;

  useEffect(() => {
    document.title = tr('Chi tiết giao dịch · FinMate');
  }, []);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), 4200);
    return () => window.clearTimeout(timer);
  }, [toast]);

  const notify = (message: string) => {
    setToast((current) => ({ id: (current?.id ?? 0) + 1, message }));
  };

  const closeDialog = () => {
    if (deleting) return;
    setDialog(null);
    setDeleteError(null);
  };

  const handleDelete = async () => {
    if (!transaction) return;
    setDeleting(true);
    setDeleteError(null);
    try {
      await apiRequest(`/transactions/${transaction.id}`, { method: 'DELETE' });
      // Mark stale without refetching: this page is leaving and the record is gone.
      void invalidateTransactionQueries(queryClient, 'none');
      navigate('/transactions', { replace: true, state: { flashToast: tr('Đã xoá giao dịch.') } });
    } catch (error) {
      setDeleteError(getApiErrorMessage(error, tr('Không thể xoá giao dịch. Vui lòng thử lại.')));
      setDeleting(false);
    }
  };

  let content: ReactNode;
  if (!validId || isNotFoundError(query.error)) {
    content = (
      <section className="rounded-card border border-border bg-card px-5 py-10 text-center">
        <h1 className="font-display text-[20px] font-bold text-navy-950">
          {tr('Không tìm thấy giao dịch')}
        </h1>
        <p className="mx-auto mt-1 max-w-md text-[12.5px] leading-5 text-text-secondary">
          {tr('Giao dịch có thể đã bị xoá hoặc không tồn tại.')}
        </p>
        <Button asChild variant="secondary" size="sm" className="mt-4">
          <Link to="/transactions">{tr('Về danh sách giao dịch')}</Link>
        </Button>
      </section>
    );
  } else if (query.isLoading) {
    content = <DataLoadState loading label={tr('Đang tải giao dịch…')} />;
  } else if (query.isError || !transaction) {
    content = (
      <DataLoadState
        error={getApiErrorMessage(query.error, tr('Không thể tải giao dịch.'))}
        onRetry={() => void query.refetch()}
      />
    );
  } else {
    const canRefund =
      transaction.type === 'EXPENSE' && isPositiveMoney(transaction.remainingRefundable);
    const blocker = deleteBlocker(transaction);
    content = (
      <>
        <section className="ledger-rule">
          <div className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
            <div className="min-w-0">
              <h1 className="break-words font-display text-[26px] font-bold leading-9 tracking-[-0.02em] text-navy-950 sm:text-[28px]">
                {transaction.description}
              </h1>
              <p className="mt-1 flex flex-wrap items-center gap-x-1.5 text-sm leading-5 text-text-secondary">
                {TRANSACTION_TYPE_LABELS[transaction.type]}
                <span aria-hidden="true">·</span>
                {transaction.category.icon ? (
                  <CategoryIcon icon={transaction.category.icon} className="size-4" />
                ) : null}
                {transaction.category.name}
              </p>
            </div>
            <div className="flex flex-wrap gap-2 md:shrink-0">
              <Button type="button" variant="outline" onClick={() => setDialog('edit')}>
                <Pencil className="size-4" aria-hidden="true" />
                {tr('Sửa')}
              </Button>
              <Button
                type="button"
                variant="ghost"
                className="text-danger-text hover:bg-danger-bg"
                onClick={() => setDialog('delete')}
              >
                <Trash2 className="size-4" aria-hidden="true" />
                {tr('Xoá')}
              </Button>
              {canRefund ? (
                <Button type="button" onClick={() => setDialog('refund')}>
                  <Undo2 className="size-4" aria-hidden="true" />
                  {tr('Thêm hoàn tiền')}
                </Button>
              ) : null}
            </div>
          </div>
        </section>

        <div className="grid items-start gap-5 lg:grid-cols-12">
          <div className="min-w-0 space-y-5 lg:col-span-7">
            <section
              aria-label={tr('Thông tin giao dịch')}
              className="rounded-card border border-border bg-card p-4 sm:p-5"
            >
              <p
                className={cn(
                  'break-words font-display text-[30px] font-bold leading-10 tracking-[-0.02em] tabular-nums sm:text-[34px]',
                  AMOUNT_TONE[transaction.type],
                )}
              >
                {formatSignedTransactionAmount(transaction.type, transaction.amount)}
              </p>
              <dl className="mt-3 grid grid-cols-2 gap-x-6 gap-y-3 border-t border-border pt-4 text-[12.5px] sm:grid-cols-4 lg:grid-cols-2 xl:grid-cols-4">
                <div>
                  <dt className="text-text-tertiary">{tr('Ngày')}</dt>
                  <dd className="font-medium text-navy-950">
                    {formatDateDisplay(transaction.transactionDate)}
                  </dd>
                </div>
                <div>
                  <dt className="text-text-tertiary">{tr('Tài khoản')}</dt>
                  <dd className="font-medium">
                    <Link
                      to={`/accounts/${transaction.account.id}`}
                      className="relative text-primary after:absolute after:-inset-x-2 after:-inset-y-3 hover:underline"
                    >
                      {transaction.account.name}
                    </Link>
                    {transaction.account.isArchived ? (
                      <span className="text-text-tertiary">{tr(' (đã lưu trữ)')}</span>
                    ) : null}
                  </dd>
                </div>
                <div>
                  <dt className="text-text-tertiary">{tr('Tạo lúc')}</dt>
                  <dd className="font-medium text-navy-950">
                    {formatDateTimeDisplay(transaction.createdAt)}
                  </dd>
                </div>
                <div>
                  <dt className="text-text-tertiary">{tr('Cập nhật lúc')}</dt>
                  <dd className="font-medium text-navy-950">
                    {formatDateTimeDisplay(transaction.updatedAt)}
                  </dd>
                </div>
              </dl>

              {transaction.notes ? (
                <p className="mt-4 whitespace-pre-line break-words border-t border-border pt-4 text-[13px] leading-5 text-text-secondary">
                  {transaction.notes}
                </p>
              ) : null}
            </section>

            {transaction.type === 'EXPENSE' && transaction.refunds.length > 0 ? (
              <section
                aria-labelledby="transaction-refunds-heading"
                className="rounded-card border border-border bg-card p-4 sm:p-5"
              >
                <h2
                  id="transaction-refunds-heading"
                  className="font-display text-[16px] font-bold text-navy-950"
                >
                  {tr('Hoàn tiền')}
                </h2>
                <dl className="mt-2 grid grid-cols-2 divide-x divide-border text-[12.5px]">
                  <div className="pr-4">
                    <dt className="text-text-secondary">{tr('Đã hoàn')}</dt>
                    <dd className="text-[15px] font-semibold leading-6 tabular-nums text-navy-950">
                      {formatVndMoney(transaction.refundedAmount)}
                    </dd>
                  </div>
                  <div className="pl-4">
                    <dt className="text-text-secondary">{tr('Còn có thể hoàn')}</dt>
                    <dd className="text-[15px] font-semibold leading-6 tabular-nums text-navy-950">
                      {formatVndMoney(transaction.remainingRefundable)}
                    </dd>
                  </div>
                </dl>
                <ul className="mt-3 divide-y divide-border border-y border-border">
                  {transaction.refunds.map((refund) => (
                    <li key={refund.id}>
                      <Link
                        to={`/transactions/${refund.id}`}
                        className="flex items-center justify-between gap-3 py-2.5 hover:bg-surface-hover"
                      >
                        <span className="min-w-0">
                          <span className="block truncate text-[13px] font-medium text-navy-950">
                            {refund.description}
                          </span>
                          <span className="text-[11.5px] text-text-tertiary">
                            {formatDateDisplay(refund.transactionDate)}
                          </span>
                        </span>
                        <span className="shrink-0 text-[13px] font-semibold tabular-nums text-info-text">
                          +{formatVndMoney(refund.amount)}
                        </span>
                      </Link>
                    </li>
                  ))}
                </ul>
                <p className="mt-2 text-[11.5px] text-text-secondary">
                  {tr('Khoản hoàn tiền làm giảm chi tiêu và không được tính là thu nhập.')}
                </p>
              </section>
            ) : null}
          </div>

          <div className="min-w-0 space-y-5 lg:col-span-5">
            {transaction.links.originalTransaction ? (
              <LinkCard title={tr('Hoàn tiền cho khoản chi')}>
                <Link
                  to={`/transactions/${transaction.links.originalTransaction.id}`}
                  className="relative font-semibold text-primary after:absolute after:-inset-x-2 after:-inset-y-3 hover:underline"
                >
                  {transaction.links.originalTransaction.description}
                </Link>{' '}
                · {formatVndMoney(transaction.links.originalTransaction.amount)} ·{' '}
                {formatDateDisplay(transaction.links.originalTransaction.transactionDate)}
              </LinkCard>
            ) : null}

            {transaction.links.event ? (
              <LinkCard title={tr('Sự kiện liên kết')}>
                <Link
                  to={`/events/${transaction.links.event.id}`}
                  className="relative font-semibold text-primary after:absolute after:-inset-x-2 after:-inset-y-3 hover:underline"
                >
                  {transaction.links.event.title}
                </Link>
                <p className="mt-1">
                  {tr('Hoàn tiền của chi tiêu này cũng làm giảm chi phí thực tế của sự kiện.')}
                </p>
              </LinkCard>
            ) : null}

            {transaction.links.shoppingItem ? (
              <LinkCard title={tr('Món mua sắm')}>
                <Link
                  to="/shopping"
                  className="relative font-semibold text-primary after:absolute after:-inset-x-2 after:-inset-y-3 hover:underline"
                >
                  {transaction.links.shoppingItem.name}
                </Link>
                <p className="mt-1">{tr('Giao dịch được tạo khi đánh dấu món này là đã mua.')}</p>
              </LinkCard>
            ) : null}

            <AttachmentsSection
              ownerType="TRANSACTION"
              ownerId={transaction.id}
              onNotify={notify}
            />
          </div>
        </div>

        {dialog === 'edit' ? (
          <TransactionFormDialog
            transaction={transaction}
            onClose={closeDialog}
            onSaved={(message) => {
              setDialog(null);
              notify(message);
            }}
          />
        ) : null}

        {dialog === 'refund' ? (
          <RefundDialog
            transaction={transaction}
            today={today}
            onClose={closeDialog}
            onSaved={(message) => {
              setDialog(null);
              notify(message);
            }}
          />
        ) : null}

        {dialog === 'delete' ? (
          <Modal title={tr('Xoá giao dịch?')} onClose={closeDialog}>
            {blocker ? (
              <AlertBanner tone="warning" title={tr('Chưa thể xoá giao dịch này')}>
                {blocker}
              </AlertBanner>
            ) : (
              <p className="text-sm leading-6 text-text-secondary">
                {tr('Bạn có chắc muốn xoá ')}
                <span className="font-semibold text-navy-950">“{transaction.description}”</span>
                {tr('? Số dư tài khoản sẽ được cập nhật lại.')}
              </p>
            )}
            {deleteError ? (
              <div className="mt-3">
                <AlertBanner tone="danger" role="alert">
                  {deleteError}
                </AlertBanner>
              </div>
            ) : null}
            <div className="mt-5 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <Button type="button" variant="secondary" onClick={closeDialog} disabled={deleting}>
                {tr('Giữ lại')}
              </Button>
              <Button
                type="button"
                variant="destructive"
                disabled={deleting || Boolean(blocker)}
                onClick={() => void handleDelete()}
              >
                {deleting ? (
                  <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
                ) : (
                  <Trash2 className="size-4" aria-hidden="true" />
                )}
                {tr('Xoá giao dịch')}
              </Button>
            </div>
          </Modal>
        ) : null}
      </>
    );
  }

  return (
    <AppShell
      profile={{ displayName: user?.displayName ?? shellData.fallbackName }}
      asOfDate={shellData.asOfDate}
      notifications={shellData.notifications}
      notify={notify}
    >
      <div className="space-y-5">
        <nav aria-label="Breadcrumb" className="flex items-center gap-1.5 text-[12.5px]">
          <Link
            to="/transactions"
            className="inline-flex min-h-11 items-center gap-1 font-semibold text-info-text hover:underline lg:min-h-10"
          >
            <ArrowLeft className="size-3.5" aria-hidden="true" />
            {tr('Giao dịch')}
          </Link>
          <span className="text-text-tertiary">{tr('/ Chi tiết')}</span>
        </nav>
        {content}
      </div>
      <Toast message={toast?.message ?? null} />
    </AppShell>
  );
}
