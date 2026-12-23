import { DEFAULT_TIMEZONE, type DashboardDto } from '@finmate/contracts';
import { apiRequest } from '@/lib/api-client';
import type {
  CategoryColorKey,
  CategorySpend,
  DashboardData,
  EventIcon,
  EventTone,
  MonthlyFinancePoint,
} from './types';

/** Dashboard spec (§9.1 row 5): a compact 5-row list; `/activity` has the rest. */
export const RECENT_ACTIVITY_LIMIT = 5;

export interface DashboardPeriod {
  year: number;
  month: number;
}

export function fetchDashboard(period: DashboardPeriod): Promise<DashboardDto> {
  return apiRequest<DashboardDto>('/dashboard', { query: { ...period } });
}

const num = (value: string | null | undefined): number => (value == null ? 0 : Number(value));
const pct = (value: string | null | undefined): number =>
  Math.min(100, Math.max(0, Math.round(num(value))));
const pad2 = (n: number): string => String(n).padStart(2, '0');

/** `YYYY-MM-DD` of an instant as seen in `timeZone`. */
export function dateKeyInZone(date: Date, timeZone: string): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(date);
}

function daysBetween(fromKey: string, toKey: string): number {
  return Math.round(
    (Date.parse(`${toKey}T00:00:00Z`) - Date.parse(`${fromKey}T00:00:00Z`)) / 86_400_000,
  );
}

const EVENT_STYLE: Record<string, { icon: EventIcon; tone: EventTone }> = {
  HOLIDAY: { icon: 'tree', tone: 'green' },
  BIRTHDAY: { icon: 'gift', tone: 'purple' },
  ANNIVERSARY: { icon: 'heart', tone: 'pink' },
  TRAVEL: { icon: 'plane', tone: 'blue' },
};
const DEFAULT_EVENT_STYLE = { icon: 'heart', tone: 'blue' } as const;

const CATEGORY_COLORS: CategoryColorKey[] = ['food', 'fun', 'shopping', 'transport'];

function toCategories(dto: DashboardDto): DashboardData['categories'] {
  const rows = dto.spendingByCategory;
  const items: CategorySpend[] = rows.slice(0, CATEGORY_COLORS.length).map((row, index) => ({
    id: row.category.id,
    label: row.category.name,
    amount: num(row.netAmount),
    sharePct: Math.round(num(row.sharePercent)),
    color: CATEGORY_COLORS[index] ?? 'other',
  }));
  const rest = rows.slice(CATEGORY_COLORS.length);
  const [only] = rest;
  if (only) {
    const single = rest.length === 1;
    items.push({
      id: single ? only.category.id : 'other',
      label: single ? only.category.name : 'Khác',
      amount: rest.reduce((sum, row) => sum + num(row.netAmount), 0),
      sharePct: rest.reduce((sum, row) => sum + Math.round(num(row.sharePercent)), 0),
      color: 'other',
    });
  }
  return {
    total: rows.reduce((sum, row) => sum + num(row.netAmount), 0),
    periodLabel: 'Tháng này',
    items,
  };
}

/** Maps the API dashboard onto the view-model the cards render. Nothing is invented. */
export function toDashboardData(
  dto: DashboardDto,
  context: { displayName: string; timeZone?: string; now?: Date },
): DashboardData {
  const timeZone = context.timeZone ?? DEFAULT_TIMEZONE;
  const todayKey = dateKeyInZone(context.now ?? new Date(), timeZone);
  const { year, month } = dto.period;
  const { kpis } = dto;

  const byMonth = new Map(dto.incomeVsExpenses.map((row) => [row.month, row]));
  const months: MonthlyFinancePoint[] = Array.from({ length: 12 }, (_, index) => {
    const row = byMonth.get(index + 1);
    const income = num(row?.income);
    const expense = num(row?.netExpenses);
    return {
      month: `${year}-${pad2(index + 1)}`,
      label: `T${index + 1}`,
      income,
      expense,
      savings: income - expense,
    };
  });

  const saved = num(kpis.annualSavings.actualSavings);
  const target = num(kpis.annualSavings.target);
  const projected = kpis.annualSavings.projectedAttainmentPercent;
  const alert = dto.alerts[0];

  return {
    profile: { displayName: context.displayName },
    asOfDate: todayKey,
    kpis: {
      income: { amount: num(kpis.income) },
      expense: { amount: num(kpis.netExpenses) },
      savings: { amount: num(kpis.actualSavings) },
      budget: kpis.budget
        ? { remaining: num(kpis.budget.remaining), usedPct: pct(kpis.budget.utilizationPercent) }
        : null,
    },
    financeYear: { year, months, highlightMonth: `${year}-${pad2(month)}` },
    upcomingEvents: dto.upcomingEvents.map((event) => {
      const startKey = dateKeyInZone(new Date(event.startAt), timeZone);
      const [y, m, d] = startKey.split('-');
      return {
        id: event.id,
        title: event.title,
        dateLabel: `${d}/${m}/${y}${event.location ? ` · ${event.location}` : ''}`,
        daysUntil: Math.max(0, daysBetween(todayKey, startKey)),
        ...(EVENT_STYLE[event.category] ?? DEFAULT_EVENT_STYLE),
      };
    }),
    annualGoal: {
      year: kpis.annualSavings.year,
      saved,
      target,
      progressPct: pct(kpis.annualSavings.progressPercent),
      monthsLeft: 12 - month,
      averageMonthly: saved / month,
      statusTitle:
        target <= 0
          ? 'Chưa đặt mục tiêu tiết kiệm năm'
          : projected !== null && num(projected) >= 100
            ? 'Bạn đang đi đúng hướng!'
            : 'Cần tăng tốc để đạt mục tiêu',
      statusNote: '',
    },
    categories: toCategories(dto),
    shoppingPlan: dto.upcomingShopping.map((item) => ({
      id: item.id,
      name: item.name,
      price: num(item.estimatedPrice),
      plannedMonth: item.plannedPurchaseDate
        ? `Tháng ${Number(item.plannedPurchaseDate.slice(5, 7))}`
        : 'Chưa chọn tháng',
      status: item.plannedPurchaseDate ? 'planned' : 'notStarted',
      icon: 'gift',
    })),
    alert: alert ? { title: alert.title, body: alert.message, linkPath: alert.linkPath } : null,
    notifications: [],
    recentActivity: dto.recentActivity.slice(0, RECENT_ACTIVITY_LIMIT),
  };
}
