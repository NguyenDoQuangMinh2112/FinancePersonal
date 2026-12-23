import { useMemo, useState } from 'react';
import { CalendarDays, ChevronLeft, ChevronRight, House } from 'lucide-react';
import { formatVnd } from '@/features/dashboard/format';
import { cn } from '@/lib/utils';
import { formatCompactVnd, formatDateViShort, formatMonthTitle } from './daily-budget-format';
import type { DailyBudgetDay, DailyBudgetPlan } from './types';

const WEEKDAYS = ['T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN'] as const;

interface MonthView {
  year: number;
  month: number;
}

function monthViewFromKey(dateKey: string): MonthView {
  const [year, month] = dateKey.split('-').map(Number);
  if (!year || !month) {
    const now = new Date();
    return { year: now.getFullYear(), month: now.getMonth() + 1 };
  }
  return { year, month };
}

function focusDateForPlan(plan: DailyBudgetPlan): string {
  if (plan.status === 'NOT_STARTED' && plan.periodStart) return plan.periodStart;
  if (plan.status === 'ENDED' && plan.periodEnd) return plan.periodEnd;
  return plan.today;
}

function buildMonthWeeks(year: number, month: number): Array<Array<string | null>> {
  const firstWeekday = (new Date(Date.UTC(year, month - 1, 1)).getUTCDay() + 6) % 7;
  const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const cells: Array<string | null> = Array.from({ length: firstWeekday }, () => null);
  for (let day = 1; day <= daysInMonth; day += 1) {
    cells.push(`${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`);
  }
  while (cells.length % 7 !== 0) cells.push(null);
  const weeks: Array<Array<string | null>> = [];
  for (let index = 0; index < cells.length; index += 7) {
    weeks.push(cells.slice(index, index + 7));
  }
  return weeks;
}

function dayAriaLabel(day: DailyBudgetDay): string {
  const [, month, dayNumber] = day.date.split('-').map(Number);
  const parts = [`Ngày ${dayNumber} tháng ${month}`, `hạn mức ${formatVnd(day.allowance)}`];
  if (day.spent > 0) parts.push(`đã chi ${formatVnd(day.spent)}`);
  if (!day.isPast && !day.isToday && day.reduced) {
    parts.push(`đã điều chỉnh từ ${formatVnd(day.initialAllowance)}`);
  } else if (day.overspentBy > 0) {
    parts.push(`vượt hạn mức ${formatVnd(day.overspentBy)}`);
  }
  if (day.isToday) parts.push('hôm nay');
  return parts.join(', ');
}

function CalendarDay({ date, day }: { date: string; day: DailyBudgetDay | null }) {
  const [, , dayNumber] = date.split('-').map(Number);
  const isFuture = !day?.isToday && !day?.isPast;
  const isReduced = Boolean(day && isFuture && day.reduced);
  const isExhausted = isReduced && day?.allowance === 0;
  const isOver = Boolean(day && !isFuture && day.overspentBy > 0);

  if (!day) {
    return (
      <div
        data-date={date}
        className="flex min-h-[58px] flex-col rounded-[10px] p-1 sm:min-h-[80px] sm:p-1.5"
      >
        <span className="text-[10.5px] font-semibold text-text-tertiary/60 sm:text-[11.5px]">
          {dayNumber}
        </span>
      </div>
    );
  }

  const ariaLabel = dayAriaLabel(day);
  const cardClass = isOver
    ? day.isToday
      ? 'border-danger/50 bg-danger-bg ring-1 ring-danger/25'
      : 'border-danger/30 bg-danger-bg/70'
    : day.isToday
      ? 'border-primary bg-info-bg ring-1 ring-primary/25'
      : isReduced
        ? 'border-warning/40 bg-warning-bg/80'
        : day.isPast
          ? 'border-border/80 bg-surface-subtle'
          : 'border-border bg-white';

  let badge: { label: string; className: string } | null = null;
  if (day.isToday) {
    badge =
      day.overspentBy > 0
        ? { label: 'Hôm nay', className: 'bg-danger text-white' }
        : { label: 'Hôm nay', className: 'bg-primary text-white' };
  } else if (day.isPast && day.overspentBy > 0) {
    badge = { label: `Lố ${formatCompactVnd(day.overspentBy)}`, className: 'bg-danger text-white' };
  } else if (isExhausted) {
    badge = { label: 'Hết', className: 'bg-danger text-white' };
  } else if (isReduced) {
    badge = { label: 'Giảm', className: 'bg-warning text-white' };
  }

  let detail: { text: string; className: string };
  if (day.isToday) {
    if (day.overspentBy > 0) {
      detail = {
        text: `Lố ${formatCompactVnd(day.overspentBy)}`,
        className: 'text-danger-text',
      };
    } else {
      detail = {
        text: `Còn ${formatCompactVnd(Math.max(0, day.remaining))}`,
        className: 'text-primary',
      };
    }
  } else if (day.isPast) {
    detail =
      day.spent > 0
        ? {
            text: `Chi ${formatCompactVnd(day.spent)}`,
            className: day.overspentBy > 0 ? 'text-danger-text' : 'text-text-secondary',
          }
        : { text: 'Chưa chi', className: 'text-text-tertiary' };
  } else if (isReduced) {
    detail = {
      text: `Trước ${formatCompactVnd(day.initialAllowance)}`,
      className: 'text-warning-text',
    };
  } else {
    detail = { text: 'Dự kiến', className: 'text-text-tertiary' };
  }

  return (
    <div
      role="group"
      aria-label={ariaLabel}
      title={ariaLabel}
      data-date={day.date}
      className={cn(
        'flex min-h-[58px] flex-col justify-between rounded-[10px] border p-1 sm:min-h-[80px] sm:rounded-[12px] sm:p-1.5',
        cardClass,
      )}
    >
      <div className="flex items-start justify-between gap-0.5">
        <span
          className={cn(
            'text-[10.5px] font-bold leading-4 tabular-nums sm:text-[11.5px]',
            day.isToday ? 'text-navy-950' : 'text-text-secondary',
          )}
        >
          {dayNumber}
        </span>
        {badge && (
          <span
            className={cn(
              'max-w-full truncate rounded-pill px-1 py-px text-[8px] font-bold leading-3 sm:px-1.5 sm:text-[9px]',
              badge.className,
            )}
          >
            {badge.label}
          </span>
        )}
      </div>

      <div className="mt-1">
        <p
          className={cn(
            'truncate text-[10px] font-extrabold leading-4 tabular-nums sm:text-[12.5px]',
            isOver
              ? 'text-danger-text'
              : day.isToday
                ? 'text-primary'
                : isReduced
                  ? 'text-warning-text'
                  : day.isPast
                    ? 'text-text-secondary'
                    : 'text-navy-950',
          )}
        >
          {formatCompactVnd(day.allowance)}
        </p>
        <p
          className={cn(
            'truncate text-[8.5px] font-semibold leading-3.5 sm:text-[10px]',
            detail.className,
          )}
        >
          {detail.text}
        </p>
      </div>
    </div>
  );
}

/**
 * Month calendar for the optional daily budget preview. Every day inside the
 * configured period shows its current allowance and, for elapsed/today cells,
 * actual included spending. Overspent days are marked red; future days whose
 * allowance was reduced by earlier overspending are marked amber with the
 * original plan amount.
 */
export function DailyBudgetCalendar({ plan }: { plan: DailyBudgetPlan }) {
  const focusKey = focusDateForPlan(plan);
  const [view, setView] = useState<MonthView>(() => monthViewFromKey(focusKey));

  const daysByDate = useMemo(() => {
    const map = new Map<string, DailyBudgetDay>();
    for (const day of plan.days) map.set(day.date, day);
    return map;
  }, [plan.days]);

  const weeks = useMemo(() => buildMonthWeeks(view.year, view.month), [view]);
  const title = formatMonthTitle(view.year, view.month);

  const shiftMonth = (delta: number) => {
    setView((current) => {
      const shifted = new Date(Date.UTC(current.year, current.month - 1 + delta, 1));
      return { year: shifted.getUTCFullYear(), month: shifted.getUTCMonth() + 1 };
    });
  };

  return (
    <section
      aria-label="Lịch hạn mức chi tiêu"
      className="rounded-card border border-border bg-card p-4 shadow-card sm:p-5"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-2.5">
          <span
            aria-hidden="true"
            className="flex size-9 shrink-0 items-center justify-center rounded-inner bg-info-bg text-primary"
          >
            <CalendarDays className="size-[18px]" strokeWidth={2} />
          </span>
          <div>
            <h3 className="font-display text-[17px] font-bold leading-6 tracking-[-0.015em] text-navy-950">
              Lịch hạn mức chi tiêu
            </h3>
            <p className="text-[12px] leading-4 text-text-secondary">
              Mỗi ô là hạn mức của ngày đó. Ngày vượt hạn mức được tô đỏ, ngày tới được tự động điều
              chỉnh màu vàng.
            </p>
          </div>
        </div>

        <div role="group" aria-label="Điều hướng tháng" className="flex items-center gap-1.5">
          <button
            type="button"
            aria-label="Tháng trước"
            onClick={() => shiftMonth(-1)}
            className="flex size-8 items-center justify-center rounded-full border border-border bg-white text-text-secondary transition-colors hover:bg-surface-hover hover:text-navy-950"
          >
            <ChevronLeft className="size-4" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={() => setView(monthViewFromKey(plan.today))}
            className="h-8 rounded-pill border border-border bg-white px-2.5 text-[11.5px] font-semibold text-text-secondary transition-colors hover:bg-surface-hover hover:text-navy-950"
          >
            Hôm nay
          </button>
          <button
            type="button"
            aria-label="Tháng sau"
            onClick={() => shiftMonth(1)}
            className="flex size-8 items-center justify-center rounded-full border border-border bg-white text-text-secondary transition-colors hover:bg-surface-hover hover:text-navy-950"
          >
            <ChevronRight className="size-4" aria-hidden="true" />
          </button>
        </div>
      </div>

      <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
        <h4 className="font-display text-[15px] font-bold text-navy-950">{title}</h4>
        {plan.periodStart && plan.periodEnd && (
          <p className="rounded-pill bg-surface-subtle px-2.5 py-1 text-[10.5px] font-semibold text-text-secondary tabular-nums">
            Kỳ ngân sách: {formatDateViShort(plan.periodStart)} –{' '}
            {formatDateViShort(plan.periodEnd)}
          </p>
        )}
      </div>

      <div className="mt-3 overflow-x-auto">
        <table
          aria-label={`Lịch hạn mức chi tiêu ${title.toLowerCase()}`}
          className="w-full table-fixed border-separate border-spacing-1 sm:border-spacing-1.5"
        >
          <thead>
            <tr>
              {WEEKDAYS.map((weekday) => (
                <th
                  key={weekday}
                  scope="col"
                  className="pb-1 text-center text-[10px] font-semibold uppercase tracking-[0.04em] text-text-tertiary"
                >
                  {weekday}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {weeks.map((week, weekIndex) => (
              <tr key={`${view.year}-${view.month}-${weekIndex}`}>
                {week.map((date, dayIndex) => (
                  <td key={date ?? `blank-${weekIndex}-${dayIndex}`} className="p-0 align-top">
                    {date ? (
                      <CalendarDay date={date} day={daysByDate.get(date) ?? null} />
                    ) : (
                      <span aria-hidden="true" className="block min-h-[58px] sm:min-h-[80px]" />
                    )}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[10.5px] font-medium text-text-secondary">
        <span className="inline-flex items-center gap-1.5">
          <span
            className="size-2.5 rounded-[3px] border border-border bg-white"
            aria-hidden="true"
          />
          Dự kiến
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span
            className="size-2.5 rounded-[3px] border border-primary bg-info-bg"
            aria-hidden="true"
          />
          Hôm nay
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span
            className="size-2.5 rounded-[3px] border border-danger/40 bg-danger-bg"
            aria-hidden="true"
          />
          Vượt hạn mức
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span
            className="size-2.5 rounded-[3px] border border-warning/50 bg-warning-bg"
            aria-hidden="true"
          />
          Đã điều chỉnh
        </span>
      </div>

      <p className="mt-3 flex items-start gap-1.5 rounded-inner bg-surface-subtle px-3 py-2 text-[11px] leading-4 text-text-secondary">
        <House className="mt-px size-3.5 shrink-0 text-primary" aria-hidden="true" />
        <span>
          Chỉ tính khoản chi thuộc các danh mục bạn tích trong thiết lập; thu nhập không bị trừ. Bỏ
          tích tiền nhà nếu muốn tách riêng khỏi hạn mức ngày.
        </span>
      </p>
    </section>
  );
}
