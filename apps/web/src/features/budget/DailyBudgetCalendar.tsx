import { tr } from '@/lib/i18n';
import { useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { formatVnd } from '@/features/dashboard/format';
import { cn } from '@/lib/utils';
import { formatCompactVnd, formatDateViShort, formatMonthTitle } from './daily-budget-format';
import type { DailyBudgetDay, DailyBudgetPlan } from './types';

const WEEKDAYS = [tr('T2'), tr('T3'), tr('T4'), tr('T5'), tr('T6'), tr('T7'), tr('CN')];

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
  const parts = [
    tr('Ngày {0} tháng {1}', dayNumber, month),
    tr('hạn mức {0}', formatVnd(day.allowance)),
  ];
  if (day.spent > 0) parts.push(tr('đã chi {0}', formatVnd(day.spent)));
  if (!day.isPast && !day.isToday && day.reduced) {
    parts.push(tr('đã điều chỉnh từ {0}', formatVnd(day.initialAllowance)));
  } else if (day.overspentBy > 0) {
    parts.push(tr('vượt hạn mức {0}', formatVnd(day.overspentBy)));
  }
  if (day.isToday) parts.push(tr('hôm nay'));
  return parts.join(', ');
}

function CalendarDay({ date, day }: { date: string; day: DailyBudgetDay | null }) {
  const [, , dayNumber] = date.split('-').map(Number);
  const isFuture = !day?.isToday && !day?.isPast;
  const isReduced = Boolean(day && isFuture && day.reduced);
  const isOver = Boolean(day && !isFuture && day.overspentBy > 0);

  if (!day) {
    return (
      <div data-date={date} className="p-1 sm:p-1.5">
        <span className="text-[11px] font-semibold text-text-disabled sm:text-[12px]">
          {dayNumber}
        </span>
      </div>
    );
  }

  const ariaLabel = dayAriaLabel(day);
  const cardClass = isOver
    ? 'border-danger/40 bg-danger-bg'
    : day.isToday
      ? 'border-primary bg-info-bg'
      : isReduced
        ? 'border-warning/40 bg-warning-bg'
        : day.isPast
          ? 'border-border bg-surface-subtle'
          : 'border-border bg-card';

  // `quiet` lines say nothing new, so phone-width cells leave them out.
  let detail: { text: string; className: string; quiet?: boolean };
  if (day.isToday) {
    detail = isOver
      ? { text: tr('Lố {0}', formatCompactVnd(day.overspentBy)), className: 'text-danger-text' }
      : {
          text: tr('Còn {0}', formatCompactVnd(Math.max(0, day.remaining))),
          className: 'text-info-text',
        };
  } else if (day.isPast) {
    detail =
      day.spent > 0
        ? { text: tr('Chi {0}', formatCompactVnd(day.spent)), className: 'text-text-secondary' }
        : { text: tr('Chưa chi'), className: 'text-text-tertiary', quiet: true };
  } else if (isReduced) {
    detail = {
      text: tr('Trước {0}', formatCompactVnd(day.initialAllowance)),
      className: 'text-warning-text',
    };
  } else {
    detail = { text: tr('Dự kiến'), className: 'text-text-tertiary', quiet: true };
  }

  return (
    <div
      role="group"
      aria-label={ariaLabel}
      title={ariaLabel}
      data-date={day.date}
      className={cn(
        'flex min-h-[54px] flex-col rounded-control border px-px py-0.5 text-[11px] leading-4 tabular-nums sm:min-h-[68px] sm:p-1.5 xl:px-1',
        cardClass,
      )}
    >
      <span
        className={cn(
          'self-start px-1 font-semibold sm:text-[12px]',
          day.isToday
            ? cn(
                'rounded-control',
                isOver ? 'bg-danger text-danger-foreground' : 'bg-primary text-primary-foreground',
              )
            : 'text-text-secondary sm:px-0',
        )}
      >
        {dayNumber}
      </span>

      <p
        className={cn(
          'mt-1 truncate font-bold sm:mt-auto sm:text-[13px]',
          day.isPast && !isOver ? 'text-text-secondary' : 'text-navy-950',
        )}
      >
        {formatCompactVnd(day.allowance)}
      </p>
      {/* Phone cells are about 40px wide: these lines wrap instead of shrinking the text. */}
      <p
        className={cn(
          'break-words leading-[14px] sm:leading-4',
          detail.quiet && 'hidden sm:block',
          detail.className,
        )}
      >
        {detail.text}
      </p>
      {day.isPast && isOver ? (
        <p className="break-words font-semibold leading-[14px] text-danger-text sm:leading-4">
          {tr('Lố {0}', formatCompactVnd(day.overspentBy))}
        </p>
      ) : null}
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
      aria-label={tr('Lịch hạn mức chi tiêu')}
      className="rounded-card border border-border bg-card p-2 pt-3 sm:p-5"
    >
      <h2 className="font-display text-[17px] font-bold leading-6 tracking-[-0.015em] text-navy-950">
        {tr('Lịch hạn mức chi tiêu')}
      </h2>
      <p className="mt-0.5 text-[12.5px] leading-5 text-text-secondary">
        {tr(
          'Mỗi ô là hạn mức của ngày đó. Ngày vượt hạn mức được tô đỏ, ngày tới được tự động điều chỉnh màu vàng.',
        )}
      </p>

      <div className="mt-3 flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-t border-border pt-3">
        <div>
          <h3 className="font-display text-[15px] font-bold text-navy-950">{title}</h3>
          {plan.periodStart && plan.periodEnd && (
            <p className="text-[12px] text-text-secondary tabular-nums">
              {tr(
                'Kỳ ngân sách: {0} – {1}',
                formatDateViShort(plan.periodStart),
                formatDateViShort(plan.periodEnd),
              )}
            </p>
          )}
        </div>

        <div role="group" aria-label={tr('Điều hướng tháng')} className="flex items-center gap-1.5">
          <Button
            type="button"
            variant="outline"
            size="icon"
            aria-label={tr('Tháng trước')}
            onClick={() => shiftMonth(-1)}
          >
            <ChevronLeft className="size-4" aria-hidden="true" />
          </Button>
          <Button
            type="button"
            variant="outline"
            onClick={() => setView(monthViewFromKey(plan.today))}
          >
            {tr('Hôm nay')}
          </Button>
          <Button
            type="button"
            variant="outline"
            size="icon"
            aria-label={tr('Tháng sau')}
            onClick={() => shiftMonth(1)}
          >
            <ChevronRight className="size-4" aria-hidden="true" />
          </Button>
        </div>
      </div>

      <div className="mt-3 overflow-x-auto">
        <table
          aria-label={tr('Lịch hạn mức chi tiêu {0}', title.toLowerCase())}
          className="w-full table-fixed border-separate border-spacing-0.5 sm:border-spacing-1.5"
        >
          <thead>
            <tr>
              {WEEKDAYS.map((weekday) => (
                <th
                  key={weekday}
                  scope="col"
                  className="pb-1 text-center text-[11px] font-semibold text-text-tertiary"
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
                    {date ? <CalendarDay date={date} day={daysByDate.get(date) ?? null} /> : null}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[11.5px] font-medium text-text-secondary">
        <span className="inline-flex items-center gap-1.5">
          <span
            className="size-3 rounded-checkbox border border-border bg-card"
            aria-hidden="true"
          />
          {tr('Dự kiến')}
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span
            className="size-3 rounded-checkbox border border-primary bg-primary"
            aria-hidden="true"
          />
          {tr('Hôm nay')}
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span
            className="size-3 rounded-checkbox border border-danger/40 bg-danger-bg"
            aria-hidden="true"
          />
          {tr('Vượt hạn mức')}
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span
            className="size-3 rounded-checkbox border border-warning/40 bg-warning-bg"
            aria-hidden="true"
          />
          {tr('Đã điều chỉnh')}
        </span>
      </div>

      <p className="mt-3 text-[12px] leading-[18px] text-text-secondary">
        {tr(
          'Chỉ tính khoản chi thuộc các danh mục bạn tích trong thiết lập; thu nhập không bị trừ. Bỏ tích tiền nhà nếu muốn tách riêng khỏi hạn mức ngày.',
        )}
      </p>
    </section>
  );
}
