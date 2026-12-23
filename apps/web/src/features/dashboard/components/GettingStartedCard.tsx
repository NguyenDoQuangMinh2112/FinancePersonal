import { useEffect, useId, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ArrowRight, CircleCheck, X } from 'lucide-react';
import { Link } from 'react-router';
import { MiloMascot } from '@/components/milo/MiloMascot';
import { accountKeys, fetchAccounts } from '@/features/accounts/accounts-api';
import { fetchSavingsGoals, goalKeys } from '@/features/goals/goals-api';
import { fetchTransactionList } from '@/features/transactions/api';
import { cn } from '@/lib/utils';

export const GETTING_STARTED_STORAGE_KEY = 'finmate:getting-started';

// UI preference only (never financial data), so browser storage is the right home for it.
function readHidden(): boolean {
  try {
    return window.localStorage.getItem(GETTING_STARTED_STORAGE_KEY) === 'hidden';
  } catch {
    return false;
  }
}

function writeHidden() {
  try {
    window.localStorage.setItem(GETTING_STARTED_STORAGE_KEY, 'hidden');
  } catch {
    // Storage unavailable: the card simply comes back next visit.
  }
}

interface GettingStartedCardProps {
  /** Whether the current month already has a budget (from the dashboard payload). */
  hasBudget: boolean;
}

/**
 * "Bắt đầu từ đâu?" setup checklist (docs/DESIGN_SYSTEM.md §9.1). Each step is ticked from real
 * data; the card hides for good once every step is done or the user dismisses it, and renders
 * nothing while loading or on error so it never blocks the Dashboard.
 */
export function GettingStartedCard({ hasBudget }: GettingStartedCardProps) {
  const headingId = useId();
  const [hidden, setHidden] = useState(readHidden);
  const enabled = !hidden;

  const accounts = useQuery({ queryKey: accountKeys.list, queryFn: fetchAccounts, enabled });
  // Same key and request as the Transactions page's "has anything been recorded?" check.
  const transactions = useQuery({
    queryKey: ['transactions', 'any'],
    queryFn: () => fetchTransactionList({ page: 1, pageSize: 1 }),
    enabled,
  });
  const savings = useQuery({
    queryKey: goalKeys.savingsList(),
    queryFn: () => fetchSavingsGoals(),
    enabled,
  });

  const steps =
    accounts.data && transactions.data && savings.data
      ? [
          {
            title: 'Thêm tài khoản',
            description: 'Ví, tiền mặt hay tài khoản ngân hàng bạn đang dùng, kèm số dư hiện có.',
            to: '/accounts',
            done: accounts.data.data.some((account) => !account.isArchived),
          },
          {
            title: 'Ghi giao dịch đầu tiên',
            description:
              'Một khoản thu hoặc chi bất kỳ; Dashboard sẽ tự tính thu, chi và tiền còn dư của tháng.',
            to: '/transactions?new=1',
            done: transactions.data.meta.total > 0,
          },
          {
            title: 'Tạo ngân sách',
            description:
              'Đặt mức chi tối đa cho từng danh mục trong tháng này để biết mình còn được chi bao nhiêu.',
            to: '/budgets',
            done: hasBudget,
          },
          {
            title: 'Tạo quỹ tiết kiệm',
            description:
              'Để dành cho mục tiêu như quỹ khẩn cấp hay du lịch; tiền nạp vào quỹ không tính là chi tiêu.',
            to: '/savings',
            done: savings.data.data.length > 0,
          },
        ]
      : null;
  const doneCount = steps?.filter((step) => step.done).length ?? 0;
  const allDone = steps !== null && doneCount === steps.length;

  useEffect(() => {
    // Set-up users never see the checklist again, even if they later delete some data.
    if (allDone) writeHidden();
  }, [allDone]);

  if (hidden || !steps || allDone) return null;

  return (
    <section
      aria-labelledby={headingId}
      className="rounded-card border border-border bg-card p-4 shadow-card sm:p-5"
    >
      <div className="flex items-start gap-3">
        <MiloMascot mood="welcome" size="sm" className="hidden shrink-0 sm:inline-flex" />
        <div className="min-w-0 flex-1">
          <h2
            id={headingId}
            className="font-display text-[16px] font-bold leading-6 tracking-[-0.015em] text-navy-950"
          >
            Bắt đầu từ đâu?
          </h2>
          <p className="mt-0.5 text-[12.5px] leading-5 text-text-secondary">
            Mình là Milo! Làm xong vài bước dưới đây là Dashboard sẽ hiện đúng tình hình tiền của
            bạn. Bước nào xong sẽ tự được đánh dấu.
          </p>
          <p className="mt-1 text-[12px] font-semibold leading-4 text-text-secondary tabular-nums">
            Đã xong {doneCount}/{steps.length} bước
          </p>
        </div>
        <button
          type="button"
          aria-label="Ẩn gợi ý bắt đầu"
          onClick={() => {
            writeHidden();
            setHidden(true);
          }}
          className="-mr-1 -mt-1 inline-flex size-8 shrink-0 items-center justify-center rounded-full text-text-secondary transition-colors hover:bg-surface-hover hover:text-navy-950 focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-[rgba(79,125,243,0.22)]"
        >
          <X className="size-4" aria-hidden="true" />
        </button>
      </div>

      <ol className="mt-4 grid gap-2.5 sm:grid-cols-2 xl:grid-cols-4">
        {steps.map((step, index) => (
          <li
            key={step.to}
            className={cn(
              'rounded-inner border p-3',
              step.done ? 'border-success/25 bg-success-bg' : 'border-border bg-surface-subtle',
            )}
          >
            <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
              {step.done ? (
                <p className="text-[13px] font-semibold leading-5 text-navy-950">
                  {index + 1}. {step.title}
                </p>
              ) : (
                <Link
                  to={step.to}
                  className="inline-flex items-center gap-1 rounded-control text-[13px] font-semibold leading-5 text-link-teal hover:underline focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-[rgba(79,125,243,0.22)]"
                >
                  {index + 1}. {step.title}
                  <ArrowRight className="size-3.5" aria-hidden="true" />
                </Link>
              )}
              {step.done ? (
                <span className="inline-flex items-center gap-1 text-[11.5px] font-semibold text-success-text">
                  <CircleCheck className="size-3.5" aria-hidden="true" />
                  Đã xong
                </span>
              ) : null}
            </div>
            <p className="mt-1 text-[12px] leading-[18px] text-text-secondary">
              {step.description}
            </p>
          </li>
        ))}
      </ol>
    </section>
  );
}
