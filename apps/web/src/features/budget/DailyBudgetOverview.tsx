import { CheckCircle2, CircleAlert, Info, TriangleAlert, type LucideIcon } from 'lucide-react';
import { Link } from 'react-router';
import { formatVnd } from '@/features/dashboard/format';
import { BudgetOverrunBanner } from '@/features/milo/BudgetOverrunBanner';
import { cn } from '@/lib/utils';
import { formatDateViShort } from './daily-budget-format';
import type { DailyBudgetPlan } from './types';

type SummaryTone = 'default' | 'primary' | 'warning' | 'danger';
type ReminderTone = 'danger' | 'warning' | 'info' | 'success';

interface SummaryItem {
  label: string;
  value: string;
  hint: string;
  tone: SummaryTone;
}

interface Reminder {
  tone: ReminderTone;
  title: string;
  body: string;
  showAdjustedDays: boolean;
}

const SUMMARY_TONES: Record<SummaryTone, string> = {
  default: 'border-border bg-card',
  primary: 'border-[#d9d3ff] bg-[#f7f5ff]',
  warning: 'border-warning/35 bg-warning-bg/70',
  danger: 'border-danger/30 bg-danger-bg/70',
};

const REMINDER_TONES: Record<
  ReminderTone,
  { icon: LucideIcon; container: string; iconWrap: string }
> = {
  danger: {
    icon: CircleAlert,
    container: 'border-danger/30 bg-danger-bg text-danger-text',
    iconWrap: 'bg-white/70 text-danger-text',
  },
  warning: {
    icon: TriangleAlert,
    container: 'border-warning/35 bg-warning-bg text-warning-text',
    iconWrap: 'bg-white/70 text-warning-text',
  },
  info: {
    icon: Info,
    container: 'border-[#d9d3ff] bg-[#f7f5ff] text-navy-950',
    iconWrap: 'bg-white/80 text-primary',
  },
  success: {
    icon: CheckCircle2,
    container: 'border-success/25 bg-success-bg text-success-text',
    iconWrap: 'bg-white/70 text-success-text',
  },
};

function buildSummaryItems(plan: DailyBudgetPlan): SummaryItem[] {
  const hasToday = plan.todayAllowance !== null;
  const isOverToday = plan.status === 'TODAY_OVER';
  const isNotStarted = plan.status === 'NOT_STARTED';
  const isEnded = plan.status === 'ENDED';

  const todayAllowanceHint = hasToday
    ? `Trung bình ${formatVnd(plan.baseDailyAllowance)}/ngày · ${plan.config.days} ngày`
    : isNotStarted && plan.periodStart
      ? `Bắt đầu ${formatDateViShort(plan.periodStart)}`
      : isEnded && plan.periodEnd
        ? `Kỳ đã kết thúc ${formatDateViShort(plan.periodEnd)}`
        : 'Chưa có ngày trong kỳ';

  const spentHint = !hasToday
    ? 'Chưa có khoản chi hôm nay'
    : plan.todayOverspentBy > 0
      ? `Vượt ${formatVnd(plan.todayOverspentBy)}`
      : plan.spentToday === 0
        ? 'Chưa chi hôm nay'
        : `Còn lại ${formatVnd(Math.max(0, plan.todayRemaining ?? 0))}`;

  const tomorrowHint =
    plan.tomorrowAllowance === null
      ? isNotStarted
        ? 'Kỳ ngân sách chưa bắt đầu'
        : isEnded
          ? 'Kỳ ngân sách đã kết thúc'
          : 'Không còn ngày kế tiếp trong kỳ'
      : plan.tomorrowReduced
        ? `Đã điều chỉnh từ ${formatVnd(plan.tomorrowInitialAllowance ?? 0)}`
        : 'Theo kế hoạch';

  return [
    {
      label: 'Hạn mức hôm nay',
      value: hasToday ? formatVnd(plan.todayAllowance ?? 0) : '—',
      hint: todayAllowanceHint,
      tone: hasToday ? 'primary' : 'default',
    },
    {
      label: 'Đã chi hôm nay',
      value: hasToday ? formatVnd(plan.spentToday) : '—',
      hint: spentHint,
      tone: isOverToday ? 'danger' : 'default',
    },
    {
      label: 'Ngày mai',
      value: plan.tomorrowAllowance !== null ? formatVnd(plan.tomorrowAllowance) : '—',
      hint: tomorrowHint,
      tone: plan.tomorrowReduced ? 'warning' : 'default',
    },
    {
      label: 'Còn lại trong kỳ',
      value: formatVnd(plan.remainingBudget),
      hint: `Đã chi ${formatVnd(plan.totalSpent)} / ${formatVnd(plan.config.totalAmount)}`,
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
      ? ` (trước ${formatVnd(plan.tomorrowInitialAllowance)}/ngày)`
      : '';

  if (plan.status === 'TODAY_OVER') {
    return {
      tone: 'danger',
      title: `Hôm nay đã vượt hạn mức ${formatVnd(plan.todayOverspentBy)}`,
      body:
        plan.tomorrowAllowance !== null
          ? `Ngày mai (${tomorrowLabel}) đã được tự động điều chỉnh còn ${formatVnd(plan.tomorrowAllowance)}/ngày${tomorrowReducedNote}. Các ngày sau được tính lại theo số tiền thực chi.`
          : 'Hôm nay là ngày cuối của kỳ ngân sách. Khoản vượt hạn mức không được dồn sang kỳ sau.',
      showAdjustedDays: plan.futureReducedDays.length > 0,
    };
  }

  if (plan.status === 'BUDGET_EXHAUSTED') {
    return {
      tone: 'warning',
      title:
        plan.remainingBudget < 0
          ? `Đã vượt tổng ngân sách ${formatVnd(-plan.remainingBudget)}`
          : 'Bạn đã dùng hết ngân sách kỳ này',
      body: 'Hạn mức các ngày còn lại đang là 0đ. Bạn cân nhắc điều chỉnh tổng ngân sách hoặc giảm chi nhé.',
      showAdjustedDays: plan.futureReducedDays.length > 0,
    };
  }

  if (plan.status === 'NOT_STARTED') {
    return {
      tone: 'info',
      title: `Kỳ ngân sách bắt đầu từ ${plan.periodStart ? formatDateViShort(plan.periodStart) : '—'}`,
      body: `Hạn mức dự kiến ${formatVnd(plan.baseDailyAllowance)}/ngày trong ${plan.config.days} ngày. Lịch sẽ tự cập nhật khi có khoản chi.`,
      showAdjustedDays: false,
    };
  }

  if (plan.status === 'ENDED') {
    const outcome =
      plan.remainingBudget >= 0
        ? `còn lại ${formatVnd(plan.remainingBudget)}`
        : `vượt ${formatVnd(-plan.remainingBudget)}`;
    return {
      tone: 'info',
      title: 'Kỳ ngân sách đã kết thúc',
      body: `Bạn đã chi ${formatVnd(plan.totalSpent)} / ${formatVnd(plan.config.totalAmount)}, ${outcome}.`,
      showAdjustedDays: false,
    };
  }

  if (plan.futureReducedDays.length > 0) {
    return {
      tone: 'warning',
      title: `${plan.futureReducedDays.length} ngày tới đã được tự động điều chỉnh`,
      body:
        plan.tomorrowAllowance !== null
          ? `Ngày mai (${tomorrowLabel}) chỉ còn ${formatVnd(plan.tomorrowAllowance)}/ngày${tomorrowReducedNote} do chi tiêu trước đó.`
          : 'Hạn mức các ngày sau đã được tính lại theo số tiền thực chi.',
      showAdjustedDays: true,
    };
  }

  return {
    tone: 'success',
    title: `Hôm nay bạn còn ${formatVnd(Math.max(0, plan.todayRemaining ?? 0))} trong hạn mức ${formatVnd(plan.todayAllowance ?? 0)}`,
    body:
      plan.tomorrowAllowance !== null
        ? `Ngày mai dự kiến ${formatVnd(plan.tomorrowAllowance)}. Hạn mức sẽ tự cập nhật nếu hôm nay chi vượt.`
        : 'Hôm nay là ngày cuối của kỳ ngân sách.',
    showAdjustedDays: false,
  };
}

/**
 * Overview for the enabled daily-budget feature: four summary cards plus the
 * reminder banner explaining overspend adjustments for upcoming calendar days.
 */
export function DailyBudgetOverview({ plan }: { plan: DailyBudgetPlan }) {
  const items = buildSummaryItems(plan);
  const reminder = buildReminder(plan);
  const ReminderIcon = REMINDER_TONES[reminder.tone].icon;
  const adjustedDays = plan.futureReducedDays;
  const visibleAdjustedDays = adjustedDays.slice(0, 6);
  const isOverrun =
    reminder.tone === 'danger' || (plan.status === 'BUDGET_EXHAUSTED' && plan.remainingBudget < 0);
  const adjustedDaysList =
    reminder.showAdjustedDays && visibleAdjustedDays.length > 0 ? (
      <ul aria-label="Các ngày tới đã điều chỉnh" className="flex flex-wrap gap-1.5">
        {visibleAdjustedDays.map((day) => (
          <li
            key={day.date}
            className="rounded-pill bg-white/75 px-2.5 py-0.5 text-[10.5px] font-semibold leading-4 tabular-nums"
          >
            {formatDateViShort(day.date).slice(0, 5)} · {formatVnd(day.allowance)}
          </li>
        ))}
        {adjustedDays.length > visibleAdjustedDays.length && (
          <li className="rounded-pill bg-white/60 px-2.5 py-0.5 text-[10.5px] font-semibold leading-4">
            +{adjustedDays.length - visibleAdjustedDays.length} ngày
          </li>
        )}
      </ul>
    ) : null;

  return (
    <div className="space-y-4">
      <section
        aria-label="Tóm tắt hạn mức ngày"
        className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4"
      >
        {items.map((item) => (
          <div
            key={item.label}
            role="group"
            aria-label={item.label}
            className={cn('rounded-card border p-4 shadow-card', SUMMARY_TONES[item.tone])}
          >
            <p className="text-[11.5px] font-semibold text-text-secondary">{item.label}</p>
            <p
              className={cn(
                'mt-1 font-display text-[20px] font-extrabold leading-7 tracking-[-0.02em] tabular-nums sm:text-[22px]',
                item.tone === 'danger'
                  ? 'text-danger-text'
                  : item.tone === 'warning'
                    ? 'text-warning-text'
                    : 'text-navy-950',
              )}
            >
              {item.value}
            </p>
            <p className="mt-0.5 text-[11px] leading-4 text-text-secondary">{item.hint}</p>
          </div>
        ))}
      </section>

      {isOverrun ? (
        <BudgetOverrunBanner
          ariaLabel="Nhắc nhở hạn mức ngày"
          title={reminder.title}
          message={reminder.body}
          speechBubble={
            plan.todayOverspentBy > 0
              ? `Hôm nay mình vượt ${formatVnd(plan.todayOverspentBy)} rồi. Ngày mai mình siết lại một chút nhé!`
              : 'Kỳ ngân sách này đã vượt hạn mức rồi. Mình cùng xem lại các khoản chi nhé!'
          }
        >
          {adjustedDaysList}
        </BudgetOverrunBanner>
      ) : (
        <section
          aria-label="Nhắc nhở hạn mức ngày"
          className={cn(
            'rounded-card border p-3.5 shadow-card sm:p-4',
            REMINDER_TONES[reminder.tone].container,
          )}
        >
          <div className="flex items-start gap-3">
            <span
              aria-hidden="true"
              className={cn(
                'flex size-9 shrink-0 items-center justify-center rounded-inner',
                REMINDER_TONES[reminder.tone].iconWrap,
              )}
            >
              <ReminderIcon className="size-[18px]" strokeWidth={2} />
            </span>
            <div className="min-w-0 flex-1">
              <p className="font-display text-[14px] font-bold leading-5">{reminder.title}</p>
              <p className="mt-0.5 text-[12px] leading-5 opacity-90">{reminder.body}</p>

              {adjustedDaysList ? <div className="mt-2">{adjustedDaysList}</div> : null}
            </div>
          </div>
        </section>
      )}

      <p className="text-[11.5px] leading-[18px] text-text-secondary">
        Ghi khoản chi ở{' '}
        <Link to="/transactions?new=1" className="font-semibold text-primary hover:underline">
          trang Giao dịch
        </Link>{' '}
        hoặc kể cho{' '}
        <Link to="/assistant" className="font-semibold text-primary hover:underline">
          Milo
        </Link>
        ; lịch và hạn mức tự cập nhật sau khi khoản chi được lưu.
      </p>
    </div>
  );
}
