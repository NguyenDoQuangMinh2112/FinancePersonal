import { tr } from '@/lib/i18n';
import { Link } from 'react-router';
import { AlertBanner, type AlertBannerTone } from '@/components/ui/alert-banner';
import { formatVnd } from '@/features/dashboard/format';
import { BudgetOverrunBanner } from '@/features/milo/BudgetOverrunBanner';
import { cn } from '@/lib/utils';
import { formatDateViShort } from './daily-budget-format';
import type { DailyBudgetPlan } from './types';

type SummaryTone = 'default' | 'warning' | 'danger';

interface SummaryItem {
  label: string;
  value: string;
  hint: string;
  tone: SummaryTone;
}

interface Reminder {
  tone: AlertBannerTone;
  title: string;
  body: string;
  showAdjustedDays: boolean;
}

const SUMMARY_TONES: Record<SummaryTone, string> = {
  default: 'text-navy-950',
  warning: 'text-warning-text',
  danger: 'text-danger-text',
};

function buildSummaryItems(plan: DailyBudgetPlan): SummaryItem[] {
  const hasToday = plan.todayAllowance !== null;
  const isOverToday = plan.status === 'TODAY_OVER';
  const isNotStarted = plan.status === 'NOT_STARTED';
  const isEnded = plan.status === 'ENDED';

  const todayAllowanceHint = hasToday
    ? tr('Trung bình {0}/ngày · {1} ngày', formatVnd(plan.baseDailyAllowance), plan.config.days)
    : isNotStarted && plan.periodStart
      ? tr('Bắt đầu {0}', formatDateViShort(plan.periodStart))
      : isEnded && plan.periodEnd
        ? tr('Kỳ đã kết thúc {0}', formatDateViShort(plan.periodEnd))
        : tr('Chưa có ngày trong kỳ');

  const spentHint = !hasToday
    ? tr('Chưa có khoản chi hôm nay')
    : plan.todayOverspentBy > 0
      ? tr('Vượt {0}', formatVnd(plan.todayOverspentBy))
      : plan.spentToday === 0
        ? tr('Chưa chi hôm nay')
        : tr('Còn lại {0}', formatVnd(Math.max(0, plan.todayRemaining ?? 0)));

  const tomorrowHint =
    plan.tomorrowAllowance === null
      ? isNotStarted
        ? tr('Kỳ ngân sách chưa bắt đầu')
        : isEnded
          ? tr('Kỳ ngân sách đã kết thúc')
          : tr('Không còn ngày kế tiếp trong kỳ')
      : plan.tomorrowReduced
        ? tr('Đã điều chỉnh từ {0}', formatVnd(plan.tomorrowInitialAllowance ?? 0))
        : tr('Theo kế hoạch');

  return [
    {
      label: tr('Hạn mức hôm nay'),
      value: hasToday ? formatVnd(plan.todayAllowance ?? 0) : tr('Ngoài kỳ'),
      hint: todayAllowanceHint,
      tone: 'default',
    },
    {
      label: tr('Đã chi hôm nay'),
      value: hasToday ? formatVnd(plan.spentToday) : tr('Ngoài kỳ'),
      hint: spentHint,
      tone: isOverToday ? 'danger' : 'default',
    },
    {
      label: tr('Ngày mai'),
      value: plan.tomorrowAllowance !== null ? formatVnd(plan.tomorrowAllowance) : tr('Ngoài kỳ'),
      hint: tomorrowHint,
      tone: plan.tomorrowReduced ? 'warning' : 'default',
    },
    {
      label: tr('Còn lại trong kỳ'),
      value: formatVnd(plan.remainingBudget),
      hint: tr('Đã chi {0} / {1}', formatVnd(plan.totalSpent), formatVnd(plan.config.totalAmount)),
      tone:
        plan.remainingBudget < 0 ? 'danger' : plan.remainingBudget === 0 ? 'warning' : 'default',
    },
  ];
}

function buildReminder(plan: DailyBudgetPlan): Reminder {
  const tomorrowLabel = plan.tomorrowDate ? formatDateViShort(plan.tomorrowDate) : '';
  const tomorrowReducedNote =
    plan.tomorrowAllowance !== null &&
    plan.tomorrowReduced &&
    plan.tomorrowInitialAllowance !== null
      ? tr(' (trước {0}/ngày)', formatVnd(plan.tomorrowInitialAllowance))
      : '';

  if (plan.status === 'TODAY_OVER') {
    return {
      tone: 'danger',
      title: tr('Hôm nay đã vượt hạn mức {0}', formatVnd(plan.todayOverspentBy)),
      body:
        plan.tomorrowAllowance !== null
          ? tr(
              'Ngày mai ({0}) đã được tự động điều chỉnh còn {1}/ngày{2}. Các ngày sau được tính lại theo số tiền thực chi.',
              tomorrowLabel,
              formatVnd(plan.tomorrowAllowance),
              tomorrowReducedNote,
            )
          : tr(
              'Hôm nay là ngày cuối của kỳ ngân sách. Khoản vượt hạn mức không được dồn sang kỳ sau.',
            ),
      showAdjustedDays: plan.futureReducedDays.length > 0,
    };
  }

  if (plan.status === 'BUDGET_EXHAUSTED') {
    return {
      tone: 'warning',
      title:
        plan.remainingBudget < 0
          ? tr('Đã vượt tổng ngân sách {0}', formatVnd(-plan.remainingBudget))
          : tr('Bạn đã dùng hết ngân sách kỳ này'),
      body: tr(
        'Hạn mức các ngày còn lại đang là 0đ. Bạn cân nhắc điều chỉnh tổng ngân sách hoặc giảm chi nhé.',
      ),
      showAdjustedDays: plan.futureReducedDays.length > 0,
    };
  }

  if (plan.status === 'NOT_STARTED') {
    return {
      tone: 'info',
      title: tr(
        'Kỳ ngân sách bắt đầu từ {0}',
        plan.periodStart ? formatDateViShort(plan.periodStart) : tr('ngày đã chọn'),
      ),
      body: tr(
        'Hạn mức dự kiến {0}/ngày trong {1} ngày. Lịch sẽ tự cập nhật khi có khoản chi.',
        formatVnd(plan.baseDailyAllowance),
        plan.config.days,
      ),
      showAdjustedDays: false,
    };
  }

  if (plan.status === 'ENDED') {
    const outcome =
      plan.remainingBudget >= 0
        ? tr('còn lại {0}', formatVnd(plan.remainingBudget))
        : tr('vượt {0}', formatVnd(-plan.remainingBudget));
    return {
      tone: 'info',
      title: tr('Kỳ ngân sách đã kết thúc'),
      body: tr(
        'Bạn đã chi {0} / {1}, {2}.',
        formatVnd(plan.totalSpent),
        formatVnd(plan.config.totalAmount),
        outcome,
      ),
      showAdjustedDays: false,
    };
  }

  if (plan.futureReducedDays.length > 0) {
    return {
      tone: 'warning',
      title: tr('{0} ngày tới đã được tự động điều chỉnh', plan.futureReducedDays.length),
      body:
        plan.tomorrowAllowance !== null
          ? tr(
              'Ngày mai ({0}) chỉ còn {1}/ngày{2} do chi tiêu trước đó.',
              tomorrowLabel,
              formatVnd(plan.tomorrowAllowance),
              tomorrowReducedNote,
            )
          : tr('Hạn mức các ngày sau đã được tính lại theo số tiền thực chi.'),
      showAdjustedDays: true,
    };
  }

  return {
    tone: 'success',
    title: tr(
      'Hôm nay bạn còn {0} trong hạn mức {1}',
      formatVnd(Math.max(0, plan.todayRemaining ?? 0)),
      formatVnd(plan.todayAllowance ?? 0),
    ),
    body:
      plan.tomorrowAllowance !== null
        ? tr(
            'Ngày mai dự kiến {0}. Hạn mức sẽ tự cập nhật nếu hôm nay chi vượt.',
            formatVnd(plan.tomorrowAllowance),
          )
        : tr('Hôm nay là ngày cuối của kỳ ngân sách.'),
    showAdjustedDays: false,
  };
}

/**
 * Overview for the enabled daily-budget feature: one summary panel led by today's
 * allowance, plus the reminder banner explaining overspend adjustments for
 * upcoming calendar days.
 */
export function DailyBudgetOverview({ plan }: { plan: DailyBudgetPlan }) {
  const items = buildSummaryItems(plan);
  const reminder = buildReminder(plan);
  const adjustedDays = plan.futureReducedDays;
  const visibleAdjustedDays = adjustedDays.slice(0, 6);
  const isOverrun =
    reminder.tone === 'danger' || (plan.status === 'BUDGET_EXHAUSTED' && plan.remainingBudget < 0);
  const adjustedDaysList =
    reminder.showAdjustedDays && visibleAdjustedDays.length > 0 ? (
      <ul aria-label={tr('Các ngày tới đã điều chỉnh')} className="flex flex-wrap gap-1.5">
        {visibleAdjustedDays.map((day) => (
          <li
            key={day.date}
            className="rounded-control border border-border bg-card px-2 py-0.5 text-[11px] font-semibold leading-4 tabular-nums"
          >
            {formatDateViShort(day.date).slice(0, 5)} · {formatVnd(day.allowance)}
          </li>
        ))}
        {adjustedDays.length > visibleAdjustedDays.length && (
          <li className="px-1 py-0.5 text-[11px] font-semibold leading-4">
            {tr('+{0} ngày', adjustedDays.length - visibleAdjustedDays.length)}
          </li>
        )}
      </ul>
    ) : null;

  return (
    <div className="space-y-4">
      <section
        aria-label={tr('Tóm tắt hạn mức ngày')}
        className="divide-y divide-border rounded-card border border-border bg-card md:grid md:grid-cols-[minmax(0,1.5fr)_repeat(3,minmax(0,1fr))] md:divide-x md:divide-y-0"
      >
        {items.map((item, index) => (
          // Below md each figure is a ledger row (label left, amount right); from md, a column.
          <div
            key={item.label}
            role="group"
            aria-label={item.label}
            className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 px-4 py-2.5 md:block md:py-3.5 xl:px-5"
          >
            <p className="text-[12px] font-semibold text-text-secondary">{item.label}</p>
            <p
              className={cn(
                'row-span-2 font-display font-extrabold tracking-[-0.02em] tabular-nums md:mt-0.5',
                index === 0 ? 'text-[26px] leading-9 sm:text-[30px]' : 'text-[17px] leading-7',
                SUMMARY_TONES[item.tone],
              )}
            >
              {item.value}
            </p>
            <p className="mt-0.5 text-[11.5px] leading-4 text-text-secondary">{item.hint}</p>
          </div>
        ))}
      </section>

      {isOverrun ? (
        <BudgetOverrunBanner
          ariaLabel={tr('Nhắc nhở hạn mức ngày')}
          title={reminder.title}
          message={reminder.body}
          speechBubble={
            plan.todayOverspentBy > 0
              ? tr(
                  'Hôm nay mình vượt {0} rồi. Ngày mai mình siết lại một chút nhé!',
                  formatVnd(plan.todayOverspentBy),
                )
              : tr('Kỳ ngân sách này đã vượt hạn mức rồi. Mình cùng xem lại các khoản chi nhé!')
          }
        >
          {adjustedDaysList}
        </BudgetOverrunBanner>
      ) : (
        <AlertBanner
          tone={reminder.tone}
          title={reminder.title}
          role="region"
          aria-label={tr('Nhắc nhở hạn mức ngày')}
        >
          <p>{reminder.body}</p>
          {adjustedDaysList ? <div className="mt-2">{adjustedDaysList}</div> : null}
        </AlertBanner>
      )}

      <p className="text-[11.5px] leading-[18px] text-text-secondary">
        {tr('Ghi khoản chi ở ')}
        <Link to="/transactions?new=1" className="font-semibold text-primary hover:underline">
          {tr('trang Giao dịch')}
        </Link>
        {tr(' hoặc kể cho ')}
        <Link to="/assistant" className="font-semibold text-primary hover:underline">
          Milo
        </Link>
        {tr('; lịch và hạn mức tự cập nhật sau khi khoản chi được lưu.')}
      </p>
    </div>
  );
}
