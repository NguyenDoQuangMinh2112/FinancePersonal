import { z } from 'zod';
import { MAX_PAGE_SIZE, type CategoryDto } from '@finmate/contracts';
import type { AnnualGoalsService } from '../../annual-goals/annual-goals.service';
import type { BudgetsService } from '../../budgets/budgets.service';
import type { EventsHolidayService } from '../../events/events-holiday.service';
import type { EventsService } from '../../events/events.service';
import type { SavingsGoalsService } from '../../savings-goals/savings-goals.service';
import type { ShoppingService } from '../../shopping/shopping.service';
import type { AccountsService } from '../../accounts/accounts.service';
import type { CategoriesService } from '../../categories/categories.service';
import { budgetStatus } from '../../budgets/budgets.service';
import { addDaysDateOnly } from '../../../domain/assistant/vn-date-range';
import { localDateOf } from '../../../common/date';
import { centsToMoney, percentOneDecimal, toCents } from '../../../common/money';
import { findMatchingCategory } from './finance-tools';
import { findEventByName } from './insight-tools';
import {
  formatDateVi,
  formatPercentValue,
  formatTimestampVi,
  formatVndMoney,
  normalizeName,
} from './format';
import { defineTool, ToolError, type AnyToolDefinition } from './types';

export interface PlanningToolDeps {
  savingsGoals: Pick<SavingsGoalsService, 'list'>;
  annualGoals: Pick<AnnualGoalsService, 'list'>;
  events: Pick<EventsService, 'list'>;
  eventsHoliday: Pick<EventsHolidayService, 'listUpcoming'>;
  shopping: Pick<ShoppingService, 'list'>;
  accounts: Pick<AccountsService, 'list'>;
  budgets: Pick<BudgetsService, 'list'>;
  categories: Pick<CategoriesService, 'list'>;
}

const BUDGET_STATUS_LABEL: Record<string, string> = {
  OK: 'ổn định',
  WARNING: 'sắp chạm giới hạn',
  OVER: 'vượt ngân sách',
};

const PRIORITY_LABEL: Record<string, string> = {
  HIGH: 'ưu tiên cao',
  MEDIUM: 'trung bình',
  LOW: 'thấp',
};

interface BudgetImpact {
  scope: 'category' | 'overall';
  categoryName: string | null;
  planned: string;
  actual: string;
  projectedActual: string;
  projectedRemaining: string;
  projectedUtilizationPercent: string | null;
  projectedStatus: string;
  note?: string;
}

function pad2(value: number): string {
  return value.toString().padStart(2, '0');
}

// ---------------------------------------------------------------------------
// get_savings_goals
// ---------------------------------------------------------------------------

function createGetSavingsGoalsTool(deps: PlanningToolDeps): AnyToolDefinition {
  return defineTool({
    name: 'get_savings_goals',
    description:
      'Lấy danh sách mục tiêu tiết kiệm (savings goals) cùng số tiền mục tiêu, số dư hiện tại, còn thiếu, % tiến độ, hạn chót và trạng thái. Dùng khi người dùng hỏi về tiết kiệm, quỹ dự phòng, mục tiêu tiết kiệm.',
    inputSchema: z.object({
      status: z
        .enum(['ACTIVE', 'ACHIEVED', 'PAUSED', 'CANCELLED'])
        .optional()
        .describe('Lọc theo trạng thái mục tiêu (không bắt buộc).'),
    }),
    level: 'L0',
    statusMessage: 'Milo đang xem mục tiêu tiết kiệm...',
    async execute(args, ctx) {
      const result = await deps.savingsGoals.list(ctx.userId, {
        ...(args.status ? { status: args.status } : {}),
      });
      const goals = result.data.map((goal) => ({
        name: goal.name,
        type: goal.type,
        targetAmount: goal.targetAmount,
        currentBalance: goal.currentBalance,
        remainingAmount: goal.remainingAmount,
        progressPercent: goal.progressPercent,
        deadline: goal.deadline,
        monthlyNeeded: goal.monthlyNeeded,
        status: goal.status,
      }));

      const content = JSON.stringify({
        totalBalance: result.summary.totalBalance,
        totalTarget: result.summary.totalTarget,
        activeCount: result.summary.activeCount,
        goals,
      });

      if (goals.length === 0) {
        return {
          content,
          fallbackText:
            'Bạn chưa có mục tiêu tiết kiệm nào. Khi tạo mục tiêu tiết kiệm, Milo sẽ theo dõi tiến độ giúp bạn nhé!',
          suggestedMood: 'encouragement',
        };
      }

      const lines = goals.map(
        (goal) =>
          `• ${goal.name}: ${formatVndMoney(goal.currentBalance)} / ${formatVndMoney(
            goal.targetAmount,
          )} (${formatPercentValue(goal.progressPercent)}${goal.deadline ? `, hạn ${formatDateVi(goal.deadline)}` : ''}) — ${goal.status}`,
      );
      const fallbackText =
        `Mục tiêu tiết kiệm của bạn (tổng ${formatVndMoney(result.summary.totalBalance)} / ${formatVndMoney(result.summary.totalTarget)}, ${result.summary.activeCount} đang hoạt động):\n` +
        lines.join('\n');
      const achieved = goals.some((goal) => goal.progressPercent === '100.0');

      return {
        content,
        fallbackText,
        suggestedMood: achieved ? 'celebration' : 'encouragement',
      };
    },
  });
}

// ---------------------------------------------------------------------------
// get_annual_goals
// ---------------------------------------------------------------------------

function createGetAnnualGoalsTool(deps: PlanningToolDeps): AnyToolDefinition {
  return defineTool({
    name: 'get_annual_goals',
    description:
      'Lấy danh sách mục tiêu năm (annual goals) cùng tiến độ số tiền/số lần, hạn chót, mức tiết kiệm thực tế và tổng quan năm. Dùng khi người dùng hỏi về mục tiêu năm, kế hoạch năm.',
    inputSchema: z.object({
      year: z
        .number()
        .int()
        .min(2000)
        .max(2100)
        .optional()
        .describe('Năm kế hoạch (không bắt buộc, mặc định năm hiện tại).'),
    }),
    level: 'L0',
    statusMessage: 'Milo đang xem mục tiêu năm...',
    async execute(args, ctx) {
      const result = await deps.annualGoals.list(ctx.userId, {
        ...(args.year !== undefined ? { year: args.year } : {}),
      });
      const goals = result.data.map((goal) => ({
        title: goal.title,
        planYear: goal.planYear,
        metric: goal.metric,
        targetAmount: goal.targetAmount,
        currentAmount: goal.currentAmount,
        targetCount: goal.targetCount,
        currentCount: goal.currentCount,
        progressPercent: goal.progressPercent,
        deadline: goal.deadline,
        status: goal.status,
        requiredMonthlyAmount: goal.requiredMonthlyAmount,
        effectiveMonthlyAllocation: goal.effectiveMonthlyAllocation,
      }));

      const content = JSON.stringify({
        summary: result.summary,
        goals,
      });

      if (goals.length === 0) {
        return {
          content,
          fallbackText:
            'Bạn chưa có mục tiêu năm nào. Hãy đặt mục tiêu năm để Milo đồng hành cùng bạn nhé!',
          suggestedMood: 'encouragement',
        };
      }

      const lines = goals.map((goal) => {
        const progress = formatPercentValue(goal.progressPercent);
        if (goal.metric === 'COUNT') {
          return `• ${goal.title} (${goal.planYear}): ${goal.currentCount}/${goal.targetCount ?? 0} (${progress}, hạn ${formatDateVi(goal.deadline)}) — ${goal.status}`;
        }
        return `• ${goal.title} (${goal.planYear}): ${formatVndMoney(goal.currentAmount ?? '0')} / ${formatVndMoney(goal.targetAmount ?? '0')} (${progress}, hạn ${formatDateVi(goal.deadline)}) — ${goal.status}`;
      });
      const fallbackText =
        `Mục tiêu năm của bạn (${result.summary.goalCount} mục tiêu, tiết kiệm thực tế ${formatVndMoney(result.summary.actualAnnualSavings)} / mục tiêu ${formatVndMoney(result.summary.annualSavingsTarget)}):\n` +
        lines.join('\n');

      return {
        content,
        fallbackText,
        suggestedMood: 'encouragement',
      };
    },
  });
}

// ---------------------------------------------------------------------------
// get_upcoming_events
// ---------------------------------------------------------------------------

function createGetUpcomingEventsTool(deps: PlanningToolDeps): AnyToolDefinition {
  return defineTool({
    name: 'get_upcoming_events',
    description:
      'Lấy các sự kiện/kỷ niệm/hóa đơn sắp tới trong N ngày tới (mặc định 30) kèm chi phí ước tính từ kế hoạch (KHÔNG phải giao dịch thật). Dùng khi người dùng hỏi sự kiện sắp tới, sinh nhật, lịch, hạn thanh toán.',
    inputSchema: z.object({
      days: z
        .number()
        .int()
        .min(1)
        .max(365)
        .optional()
        .describe('Số ngày tới cần xem (mặc định 30, tối đa 365).'),
    }),
    level: 'L0',
    statusMessage: 'Milo đang kiểm tra sự kiện sắp tới...',
    async execute(args, ctx) {
      const days = args.days ?? 30;
      const to = new Date(ctx.now.getTime() + days * 24 * 60 * 60 * 1000);
      const result = await deps.events.list(ctx.userId, {
        from: ctx.now.toISOString(),
        to: to.toISOString(),
      });

      const events = result.data
        .filter((event) => event.status !== 'CANCELLED')
        .map((event) => ({
          title: event.title,
          category: event.category,
          status: event.status,
          startAt: event.startAt,
          startAtLocal: formatTimestampVi(event.startAt, ctx.timezone),
          endAt: event.endAt,
          location: event.location,
          estimatedCost: event.estimatedCost,
          actualCost: event.actualCost,
          checklist: event.checklist,
          shoppingCount: event.shoppingCount,
        }));

      const content = JSON.stringify({
        days,
        fromDate: ctx.todayLocal,
        toDate: addDaysDateOnly(ctx.todayLocal, days),
        note: 'estimatedCost là chi phí ƯỚC TÍNH từ kế hoạch sự kiện, không phải giao dịch thật.',
        events,
      });

      if (events.length === 0) {
        return {
          content,
          fallbackText: `Trong ${days} ngày tới bạn chưa có sự kiện nào được lên lịch.`,
          suggestedMood: 'encouragement',
        };
      }

      const lines = events.map((event) => {
        const checklist =
          event.checklist.total > 0
            ? ` · checklist ${event.checklist.done}/${event.checklist.total}`
            : '';
        return `• ${event.title} — ${event.startAtLocal} (ước tính ${formatVndMoney(event.estimatedCost)}${checklist})`;
      });
      const fallbackText =
        `Sự kiện sắp tới trong ${days} ngày (chi phí ước tính, không phải giao dịch thật):\n` +
        lines.join('\n');

      return {
        content,
        fallbackText,
        suggestedMood: 'reminder',
      };
    },
  });
}

// ---------------------------------------------------------------------------
// get_upcoming_holidays
// ---------------------------------------------------------------------------

const MAX_HOLIDAY_SUMMARY = 5;
const MAX_CHECKLIST_HIGHLIGHTS = 3;
const BUDGET_CHECKLIST_PATTERN = /ngân sách|chi phí|dự trù|tiết kiệm/i;

function holidayWhen(daysUntil: number): string {
  if (daysUntil === 0) return 'hôm nay';
  if (daysUntil === 1) return 'ngày mai';
  return `còn ${daysUntil} ngày`;
}

function formatHolidaySummary(holiday: {
  title: string;
  date: string;
  lunarLabel?: string | null;
  daysUntil: number;
  isAdded: boolean;
}): string {
  const lunar = holiday.lunarLabel ? `, ${holiday.lunarLabel}` : '';
  const added = holiday.isAdded ? ' · đã thêm vào lịch' : '';
  return `${holiday.title} — ${formatDateVi(holiday.date)}${lunar} (${holidayWhen(holiday.daysUntil)}${added})`;
}

function pickChecklistHighlights(checklist: readonly string[]): string[] {
  const picked = checklist.slice(0, MAX_CHECKLIST_HIGHLIGHTS);
  if (picked.length === 0 || picked.some((item) => BUDGET_CHECKLIST_PATTERN.test(item))) {
    return picked;
  }
  const budgetIndex = checklist.findIndex((item) => BUDGET_CHECKLIST_PATTERN.test(item));
  if (budgetIndex >= MAX_CHECKLIST_HIGHLIGHTS) {
    picked[picked.length - 1] = checklist[budgetIndex]!;
  }
  return picked;
}

function holidayMatchesFocus(holiday: { key: string; title: string }, focus: string): boolean {
  const needle = normalizeName(focus);
  if (!needle) return false;
  // Vietnamese "Tết" without qualifier refers to Lunar New Year, not New Year's Day.
  if (needle === 'tet' || needle === 'tet nguyen dan') {
    return /^tet-am-\d{4}$/.test(holiday.key);
  }
  return (
    normalizeName(holiday.title).includes(needle) || normalizeName(holiday.key).includes(needle)
  );
}

function createGetUpcomingHolidaysTool(deps: PlanningToolDeps): AnyToolDefinition {
  return defineTool({
    name: 'get_upcoming_holidays',
    description:
      'Lấy danh sách ngày lễ/dịp kỷ niệm Việt Nam sắp tới trong N ngày tới (mặc định 90, tối đa 366) kèm ngày Dương lịch, ngày Âm lịch (nếu có), số ngày còn lại, trạng thái đã thêm vào lịch và gợi ý chuẩn bị ngắn gọn cho ngày lễ gần nhất hoặc ngày lễ được hỏi. Ngày lễ đã được hệ thống tính chính xác — KHÔNG tự đoán ngày. Dùng khi người dùng hỏi sắp tới có ngày lễ gì, Tết/Noel/Trung Thu/Valentine sắp tới cần chuẩn bị gì; truyền focus khi người dùng hỏi một ngày lễ cụ thể.',
    inputSchema: z.object({
      days: z
        .number()
        .int()
        .min(1)
        .max(366)
        .optional()
        .describe('Số ngày tới cần xem (mặc định 90, tối đa 366).'),
      focus: z
        .string()
        .trim()
        .max(80)
        .optional()
        .describe(
          'Tên ngày lễ cụ thể người dùng đang hỏi (vd "Tết Nguyên Đán", "Noel", "Trung Thu") để lọc đúng ngày lễ đó; bỏ trống nếu hỏi chung các ngày lễ sắp tới.',
        ),
    }),
    level: 'L0',
    statusMessage: 'Milo đang tra các ngày lễ sắp tới...',
    async execute(args, ctx) {
      const days = args.days ?? 90;
      const result = await deps.eventsHoliday.listUpcoming(ctx.userId, days);
      const holidays = result.data.map((holiday) => ({
        key: holiday.key,
        title: holiday.title,
        date: holiday.date,
        lunarLabel: holiday.lunarLabel ?? null,
        daysUntil: holiday.daysUntil,
        category: holiday.category,
        miloMood: holiday.miloMood,
        isAdded: holiday.isAdded,
        defaultChecklist: holiday.defaultChecklist,
      }));

      const focus = args.focus?.trim();
      const focused = focus
        ? holidays.find((holiday) => holidayMatchesFocus(holiday, focus))
        : undefined;
      const featured = focused ?? holidays[0];
      const visibleHolidays = focused ? [focused] : holidays.slice(0, MAX_HOLIDAY_SUMMARY);
      const remainingCount = focused ? 0 : Math.max(0, holidays.length - visibleHolidays.length);
      const featuredChecklist = featured ? pickChecklistHighlights(featured.defaultChecklist) : [];

      if (holidays.length === 0) {
        const fallbackText = `Trong ${days} ngày tới chưa có ngày lễ nào trong lịch Việt Nam.`;
        const content = JSON.stringify({
          days,
          fromDate: result.fromDate,
          totalUpcoming: 0,
          note: 'Ngày Dương lịch/Âm lịch do hệ thống tính chính xác; isAdded cho biết người dùng đã có sự kiện tương ứng. KHÔNG tự bịa ngày lễ.',
          suggestedReply: fallbackText,
          holidays: [],
        });
        return {
          content,
          fallbackText,
          suggestedMood: 'encouragement',
        };
      }

      const checklistLine =
        featured && featuredChecklist.length > 0
          ? `Gợi ý chuẩn bị cho ${featured.title}: ${featuredChecklist.join('; ')}.`
          : '';
      const fallbackText = focused
        ? [
            `Ngày lễ sắp tới: ${formatHolidaySummary(focused)}.`,
            ...(checklistLine ? [checklistLine] : []),
          ].join('\n')
        : [
            `Ngày lễ sắp tới trong ${days} ngày (${holidays.length} ngày):`,
            ...visibleHolidays.map((holiday) => `• ${formatHolidaySummary(holiday)}`),
            ...(remainingCount > 0 ? [`… và ${remainingCount} ngày lễ khác.`] : []),
            ...(checklistLine ? [checklistLine] : []),
            'Bạn có thể mở mục Lịch & Sự kiện để thêm nhanh hoặc để Milo lập kế hoạch ngân sách nhé!',
          ].join('\n');

      const content = JSON.stringify({
        days,
        fromDate: result.fromDate,
        totalUpcoming: holidays.length,
        ...(focused ? { focusedHolidayKey: focused.key } : {}),
        note: 'Ngày Dương lịch/Âm lịch do hệ thống tính chính xác; isAdded cho biết người dùng đã có sự kiện tương ứng. KHÔNG tự bịa ngày lễ.',
        responseGuide: focused
          ? 'Trả lời ngắn gọn, tập trung đúng ngày lễ được hỏi; nêu ngày, số ngày còn lại và tối đa 3 việc chuẩn bị chính. Không dùng markdown **.'
          : 'Trả lời ngắn gọn, tối đa 5 mục mỗi mục 1 dòng; chỉ nêu các ngày lễ trong danh sách và tối đa 3 việc chuẩn bị cho ngày lễ gần nhất. Không liệt kê toàn bộ dữ liệu, không dùng markdown **.',
        suggestedReply: fallbackText,
        holidays: visibleHolidays.map((holiday) => ({
          key: holiday.key,
          title: holiday.title,
          date: holiday.date,
          lunarLabel: holiday.lunarLabel,
          daysUntil: holiday.daysUntil,
          category: holiday.category,
          miloMood: holiday.miloMood,
          isAdded: holiday.isAdded,
        })),
        ...(remainingCount > 0 ? { remainingCount } : {}),
        featuredChecklist: featured ? { holidayKey: featured.key, items: featuredChecklist } : null,
      });

      return {
        content,
        fallbackText,
        suggestedMood: featured?.miloMood ?? 'celebration',
      };
    },
  });
}

// ---------------------------------------------------------------------------
// get_shopping_list
// ---------------------------------------------------------------------------

const SHOPPING_NOTE =
  'Chỉ đọc: Milo không đánh dấu đã mua (thao tác đó tạo giao dịch). Người dùng tự xác nhận tại /shopping.';
const SHOPPING_HINT = 'Đánh dấu đã mua hoặc chỉnh sửa tại trang Mua sắm (/shopping).';
const SHOPPING_STATUS_TITLE: Record<string, string> = {
  PLANNED: 'Danh sách mua sắm dự kiến',
  PURCHASED: 'Các món đã mua',
  CANCELLED: 'Các món đã hủy',
};

/** Planned-purchase-date bounds for "quá hạn" (before today) and "trong N ngày tới". */
function plannedDateRange(
  today: string,
  overdue: boolean,
  dueWithinDays: number | undefined,
): { from?: string; to?: string } {
  if (dueWithinDays !== undefined) {
    const to = addDaysDateOnly(today, dueWithinDays);
    return overdue ? { to } : { from: today, to };
  }
  return overdue ? { to: addDaysDateOnly(today, -1) } : {};
}

function createGetShoppingListTool(deps: PlanningToolDeps): AnyToolDefinition {
  return defineTool({
    name: 'get_shopping_list',
    description:
      'Lấy danh sách mua sắm theo bộ lọc: trạng thái (mặc định PLANNED = chưa mua), độ ưu tiên, sự kiện liên quan, món quá ngày dự định, món dự định mua trong N ngày tới; kèm giá ước tính/giá thực tế, ngày dự định và tổng ước tính. Chỉ đọc, KHÔNG đánh dấu đã mua. Dùng khi người dùng hỏi cần mua gì, món nào quá hạn, cần mua gì cho một sự kiện.',
    inputSchema: z.object({
      status: z
        .enum(['PLANNED', 'PURCHASED', 'CANCELLED'])
        .optional()
        .describe('PLANNED (mặc định): chưa mua; PURCHASED: đã mua; CANCELLED: đã hủy.'),
      priority: z
        .enum(['LOW', 'MEDIUM', 'HIGH'])
        .optional()
        .describe('Lọc theo độ ưu tiên (không bắt buộc).'),
      eventName: z
        .string()
        .trim()
        .min(1)
        .max(120)
        .optional()
        .describe('Tên sự kiện gắn với các món cần mua (vd "Tết", "sinh nhật mẹ").'),
      overdue: z.boolean().optional().describe('true: chỉ món chưa mua đã quá ngày dự định mua.'),
      dueWithinDays: z
        .number()
        .int()
        .min(1)
        .max(90)
        .optional()
        .describe('Chỉ món chưa mua dự định mua trong N ngày tới (tính cả hôm nay).'),
    }),
    level: 'L0',
    statusMessage: 'Milo đang xem danh sách mua sắm...',
    async execute(args, ctx) {
      const status = args.status ?? 'PLANNED';
      // Overdue / due-soon only mean something for items not bought yet.
      const overdue = status === 'PLANNED' && args.overdue === true;
      const dueWithinDays = status === 'PLANNED' ? args.dueWithinDays : undefined;
      const event = args.eventName ? await findEventByName(deps.events, ctx, args.eventName) : null;
      const result = await deps.shopping.list(ctx.userId, {
        status,
        sort: status === 'PLANNED' ? 'priority_desc' : 'planned_asc',
        page: 1,
        pageSize: 50,
        ...(args.priority ? { priority: args.priority } : {}),
        ...(event ? { eventId: event.id } : {}),
        ...plannedDateRange(ctx.todayLocal, overdue, dueWithinDays),
      });
      const items = result.data.map((item) => ({
        name: item.name,
        status: item.status,
        priority: item.priority,
        estimatedPrice: item.estimatedPrice,
        actualPrice: item.actualPrice,
        plannedPurchaseDate: item.plannedPurchaseDate,
        overdue:
          item.status === 'PLANNED' &&
          item.plannedPurchaseDate !== null &&
          item.plannedPurchaseDate < ctx.todayLocal,
        purchasedDate: item.purchasedAt
          ? localDateOf(new Date(item.purchasedAt), ctx.timezone)
          : null,
        eventTitle: item.event?.title ?? null,
      }));
      const remaining = result.meta.total - items.length;

      const content = JSON.stringify({
        filters: {
          status,
          priority: args.priority ?? null,
          eventTitle: event?.name ?? null,
          overdue,
          dueWithinDays: dueWithinDays ?? null,
        },
        total: result.meta.total,
        plannedEstimatedTotal: result.summary.plannedEstimatedTotal,
        overdueCount: result.summary.overdueCount,
        purchasedActualThisMonth: result.summary.purchasedActualThisMonth,
        note: SHOPPING_NOTE,
        items,
        ...(remaining > 0 ? { remainingCount: remaining } : {}),
      });

      const scope = [
        ...(args.priority ? [PRIORITY_LABEL[args.priority] ?? args.priority] : []),
        ...(event ? [`cho ${event.name}`] : []),
        ...(overdue && dueWithinDays === undefined ? ['đã quá ngày dự định'] : []),
        ...(dueWithinDays !== undefined
          ? [`${overdue ? 'quá hạn hoặc ' : ''}dự định mua trong ${dueWithinDays} ngày tới`]
          : []),
      ].join(', ');
      const title = `${SHOPPING_STATUS_TITLE[status] ?? status}${scope ? ` (${scope})` : ''}`;

      if (items.length === 0) {
        return {
          content,
          fallbackText: `${title}: chưa có món nào. ${SHOPPING_HINT}`,
          suggestedMood: 'encouragement',
        };
      }

      const lines = items.map((item) => {
        if (item.status === 'PURCHASED') {
          return `• ${item.name} — ${formatVndMoney(item.actualPrice ?? item.estimatedPrice ?? '0')}${item.purchasedDate ? ` (đã mua ${formatDateVi(item.purchasedDate)})` : ''}`;
        }
        const details = [
          PRIORITY_LABEL[item.priority] ?? item.priority,
          ...(item.plannedPurchaseDate
            ? [
                `dự định ${formatDateVi(item.plannedPurchaseDate)}${item.overdue ? ', quá hạn' : ''}`,
              ]
            : []),
        ].join(', ');
        return `• ${item.name} — ${formatVndMoney(item.estimatedPrice ?? '0')} (${details})`;
      });
      const totals =
        status === 'PLANNED'
          ? ` — tổng ước tính ${formatVndMoney(result.summary.plannedEstimatedTotal)}${result.summary.overdueCount > 0 ? `, ${result.summary.overdueCount} món đã quá ngày dự định` : ''}`
          : status === 'PURCHASED'
            ? ` — tháng này đã chi ${formatVndMoney(result.summary.purchasedActualThisMonth)}`
            : '';
      const fallbackText = [
        `${title}${totals}:`,
        ...lines,
        ...(remaining > 0 ? [`… và ${remaining} món khác.`] : []),
        SHOPPING_HINT,
      ].join('\n');

      return { content, fallbackText, suggestedMood: 'reminder' };
    },
  });
}

// ---------------------------------------------------------------------------
// get_shopping_summary
// ---------------------------------------------------------------------------

// shortcut: summarizes at most 5 pages × MAX_PAGE_SIZE items; switch to a grouped count query if lists grow past that.
const MAX_SUMMARY_PAGES = 5;
const MAX_SUMMARY_ITEMS = 5;

function createGetShoppingSummaryTool(deps: PlanningToolDeps): AnyToolDefinition {
  return defineTool({
    name: 'get_shopping_summary',
    description:
      'Tổng quan mua sắm (toàn bộ hoặc của một sự kiện): số món theo trạng thái và độ ưu tiên, tổng ước tính món chưa mua so với tổng thực tế đã mua, món quá hạn, món sắp đến ngày dự định mua, số món chưa có ngày (chưa được tính vào dự báo dòng tiền). Số liệu do hệ thống tính. Chỉ đọc, KHÔNG đánh dấu đã mua. Dùng khi người dùng hỏi tổng quan mua sắm, còn bao nhiêu món, cần bao nhiêu tiền mua sắm.',
    inputSchema: z.object({
      eventName: z
        .string()
        .trim()
        .min(1)
        .max(120)
        .optional()
        .describe('Chỉ tóm tắt các món của một sự kiện (vd "Tết", "sinh nhật mẹ").'),
      dueSoonDays: z
        .number()
        .int()
        .min(1)
        .max(90)
        .optional()
        .describe('Cửa sổ "sắp đến ngày dự định mua" tính bằng ngày (mặc định 7).'),
    }),
    level: 'L0',
    statusMessage: 'Milo đang tổng hợp danh sách mua sắm...',
    async execute(args, ctx) {
      const dueSoonDays = args.dueSoonDays ?? 7;
      const dueSoonTo = addDaysDateOnly(ctx.todayLocal, dueSoonDays);
      const event = args.eventName ? await findEventByName(deps.events, ctx, args.eventName) : null;
      const query = {
        sort: 'planned_asc' as const,
        pageSize: MAX_PAGE_SIZE,
        ...(event ? { eventId: event.id } : {}),
      };
      const first = await deps.shopping.list(ctx.userId, { ...query, page: 1 });
      const rows = [...first.data];
      for (let page = 2; page <= Math.min(first.meta.totalPages, MAX_SUMMARY_PAGES); page += 1) {
        rows.push(...(await deps.shopping.list(ctx.userId, { ...query, page })).data);
      }

      const byStatus = { PLANNED: 0, PURCHASED: 0, CANCELLED: 0 };
      const plannedByPriority = { HIGH: 0, MEDIUM: 0, LOW: 0 };
      let purchasedCents = 0n;
      let unscheduledCount = 0;
      const overdue: typeof rows = [];
      const dueSoon: typeof rows = [];
      for (const item of rows) {
        byStatus[item.status] += 1;
        if (item.status === 'PURCHASED') purchasedCents += toCents(item.actualPrice ?? '0');
        if (item.status !== 'PLANNED') continue;
        plannedByPriority[item.priority] += 1;
        const date = item.plannedPurchaseDate;
        if (date === null) unscheduledCount += 1;
        else if (date < ctx.todayLocal) overdue.push(item);
        else if (date <= dueSoonTo) dueSoon.push(item);
      }
      const brief = (item: (typeof rows)[number]) => ({
        name: item.name,
        priority: item.priority,
        estimatedPrice: item.estimatedPrice,
        plannedPurchaseDate: item.plannedPurchaseDate,
        eventTitle: item.event?.title ?? null,
      });

      const content = JSON.stringify({
        eventTitle: event?.name ?? null,
        totalItems: first.meta.total,
        ...(rows.length < first.meta.total ? { summarizedItems: rows.length } : {}),
        byStatus,
        plannedByPriority,
        plannedEstimatedTotal: first.summary.plannedEstimatedTotal,
        purchasedActualTotal: centsToMoney(purchasedCents),
        purchasedActualThisMonth: first.summary.purchasedActualThisMonth,
        overdueCount: first.summary.overdueCount,
        overdueItems: overdue.slice(0, MAX_SUMMARY_ITEMS).map(brief),
        dueSoonDays,
        dueSoonCount: dueSoon.length,
        dueSoonItems: dueSoon.slice(0, MAX_SUMMARY_ITEMS).map(brief),
        unscheduledPlannedCount: unscheduledCount,
        note: `${SHOPPING_NOTE} Món chưa có ngày dự định chưa được tính vào dự báo dòng tiền.`,
      });

      const scope = event ? ` cho ${event.name}` : '';
      if (first.meta.total === 0) {
        return {
          content,
          fallbackText: `Danh sách mua sắm${scope} đang trống. ${SHOPPING_HINT}`,
          suggestedMood: 'encouragement',
        };
      }

      const listNames = (items: typeof rows) =>
        items
          .slice(0, MAX_SUMMARY_ITEMS)
          .map(
            (item) =>
              `${item.name}${item.plannedPurchaseDate ? ` (${formatDateVi(item.plannedPurchaseDate)})` : ''}`,
          )
          .join(', ');
      const fallbackText = [
        `Tổng quan mua sắm${scope}: ${byStatus.PLANNED} món chưa mua (${plannedByPriority.HIGH} ưu tiên cao, ${plannedByPriority.MEDIUM} trung bình, ${plannedByPriority.LOW} thấp), ${byStatus.PURCHASED} món đã mua, ${byStatus.CANCELLED} món đã hủy.`,
        `Dự kiến còn cần ${formatVndMoney(first.summary.plannedEstimatedTotal)} (ước tính); đã mua thực tế ${formatVndMoney(centsToMoney(purchasedCents))}, riêng tháng này ${formatVndMoney(first.summary.purchasedActualThisMonth)}.`,
        ...(overdue.length > 0
          ? [`Quá ngày dự định (${overdue.length}): ${listNames(overdue)}.`]
          : []),
        ...(dueSoon.length > 0
          ? [
              `Sắp đến ngày mua trong ${dueSoonDays} ngày (${dueSoon.length}): ${listNames(dueSoon)}.`,
            ]
          : []),
        ...(unscheduledCount > 0
          ? [
              `${unscheduledCount} món chưa có ngày dự định nên chưa được tính vào dự báo dòng tiền.`,
            ]
          : []),
        SHOPPING_HINT,
      ].join('\n');

      return { content, fallbackText, suggestedMood: 'reminder' };
    },
  });
}

// ---------------------------------------------------------------------------
// estimate_purchase_impact
// ---------------------------------------------------------------------------

function createEstimatePurchaseImpactTool(deps: PlanningToolDeps): AnyToolDefinition {
  return defineTool({
    name: 'estimate_purchase_impact',
    description:
      'Ước tính tác động của một khoản chi dự kiến lên số dư khả dụng và ngân sách tháng hiện tại (đã dùng/còn lại/%/trạng thái sau khi chi). KHÔNG ghi giao dịch. Dùng khi người dùng hỏi "nếu mua ... thì sao", "có ảnh hưởng ngân sách không".',
    inputSchema: z.object({
      amount: z
        .number()
        .positive()
        .max(1_000_000_000_000)
        .describe('Số tiền dự định chi (VND nguyên, ví dụ 5000000).'),
      categoryName: z
        .string()
        .trim()
        .min(1)
        .max(60)
        .optional()
        .describe('Tên danh mục chi tiêu dự kiến (không bắt buộc).'),
    }),
    level: 'L0',
    statusMessage: 'Milo đang ước tính tác động khoản chi...',
    async execute(args, ctx) {
      const amountCents = BigInt(Math.round(args.amount)) * 100n;
      const amountMoney = centsToMoney(amountCents);

      let category: CategoryDto | null = null;
      if (args.categoryName) {
        const { data: categories } = await deps.categories.list(ctx.userId, {
          includeArchived: false,
        });
        category = findMatchingCategory(categories, args.categoryName, ['EXPENSE']);
        if (!category) {
          const available = categories
            .filter((item) => item.kind === 'EXPENSE')
            .map((item) => item.name)
            .join(', ');
          throw new ToolError(
            `Không tìm thấy danh mục chi tiêu "${args.categoryName}". Danh mục chi hiện có: ${available || 'chưa có'}.`,
          );
        }
      }

      const year = Number(ctx.todayLocal.slice(0, 4));
      const month = Number(ctx.todayLocal.slice(5, 7));
      const monthKey = `${year}-${pad2(month)}`;
      const [{ summary: accountSummary }, budgetResult] = await Promise.all([
        deps.accounts.list(ctx.userId, { includeArchived: false }),
        deps.budgets.list(ctx.userId, { year, month }),
      ]);

      const liquidCents = toCents(accountSummary.liquidBalance);
      const totalCents = toCents(accountSummary.totalBalance);
      const projectedLiquidCents = liquidCents - amountCents;
      const projectedTotalCents = totalCents - amountCents;

      let budgetImpact: BudgetImpact | null = null;
      const budget = budgetResult.data[0];
      const budgetSummary = budgetResult.summary;
      if (budget && budgetSummary) {
        const plannedTotalCents = toCents(budgetSummary.planned);
        const actualTotalCents = toCents(budgetSummary.actual);
        const item = category
          ? budget.items.find((budgetItem) => budgetItem.category.id === category.id)
          : undefined;
        if (item && category) {
          const plannedCents = toCents(item.plannedAmount);
          const actualCents = toCents(item.actualAmount);
          const projectedActualCents = actualCents + amountCents;
          budgetImpact = {
            scope: 'category',
            categoryName: category.name,
            planned: item.plannedAmount,
            actual: item.actualAmount,
            projectedActual: centsToMoney(projectedActualCents),
            projectedRemaining: centsToMoney(plannedCents - projectedActualCents),
            projectedUtilizationPercent: percentOneDecimal(projectedActualCents, plannedCents),
            projectedStatus: budgetStatus(plannedCents, projectedActualCents),
            note: `Tính trên ngân sách danh mục ${category.name} tháng ${monthKey}.`,
          };
        } else {
          budgetImpact = {
            scope: 'overall',
            categoryName: category?.name ?? null,
            planned: budgetSummary.planned,
            actual: budgetSummary.actual,
            projectedActual: centsToMoney(actualTotalCents + amountCents),
            projectedRemaining: centsToMoney(plannedTotalCents - actualTotalCents - amountCents),
            projectedUtilizationPercent: percentOneDecimal(
              actualTotalCents + amountCents,
              plannedTotalCents,
            ),
            projectedStatus: budgetStatus(plannedTotalCents, actualTotalCents + amountCents),
            note: category
              ? `Danh mục ${category.name} chưa có trong ngân sách tháng ${monthKey}; ước tính trên toàn bộ ngân sách tháng đã thiết lập.`
              : `Chưa chọn danh mục; ước tính trên toàn bộ ngân sách tháng ${monthKey}.`,
          };
        }
      }

      const content = JSON.stringify({
        amount: amountMoney,
        categoryName: category?.name ?? null,
        note: 'Ước tính theo số dư và ngân sách hiện tại, chưa ghi giao dịch.',
        balance: {
          liquidBalance: accountSummary.liquidBalance,
          totalBalance: accountSummary.totalBalance,
          projectedLiquidBalance: centsToMoney(projectedLiquidCents),
          projectedTotalBalance: centsToMoney(projectedTotalCents),
        },
        budget: budgetImpact,
      });

      const negativeBalance = projectedLiquidCents < 0n;
      const parts = [
        `Nếu bạn chi ${formatVndMoney(amountMoney)}${category ? ` cho ${category.name}` : ''} (ước tính, chưa ghi giao dịch): số dư khả dụng giảm từ ${formatVndMoney(accountSummary.liquidBalance)} xuống ${formatVndMoney(centsToMoney(projectedLiquidCents))}.`,
      ];
      if (negativeBalance) {
        parts.push('Khoản chi này sẽ làm số dư khả dụng bị âm.');
      }
      if (budgetImpact) {
        const label =
          budgetImpact.scope === 'category' && budgetImpact.categoryName
            ? ` cho ${budgetImpact.categoryName}`
            : '';
        parts.push(
          `Ngân sách tháng ${monthKey}${label}: đã dùng ${formatVndMoney(budgetImpact.actual)} / ${formatVndMoney(budgetImpact.planned)} → sau khoản chi ước tính ${formatVndMoney(budgetImpact.projectedActual)} (${formatPercentValue(budgetImpact.projectedUtilizationPercent)}), mức ${BUDGET_STATUS_LABEL[budgetImpact.projectedStatus] ?? budgetImpact.projectedStatus}.`,
        );
      } else {
        parts.push(
          `Tháng ${monthKey} bạn chưa thiết lập ngân sách nên chưa thể ước tính tác động lên ngân sách.`,
        );
      }

      return {
        content,
        fallbackText: parts.join(' '),
        suggestedMood:
          negativeBalance || budgetImpact?.projectedStatus === 'OVER' ? 'warning' : 'happy',
      };
    },
  });
}

export function createPlanningTools(deps: PlanningToolDeps): AnyToolDefinition[] {
  return [
    createGetSavingsGoalsTool(deps),
    createGetAnnualGoalsTool(deps),
    createGetUpcomingEventsTool(deps),
    createGetUpcomingHolidaysTool(deps),
    createGetShoppingListTool(deps),
    createGetShoppingSummaryTool(deps),
    createEstimatePurchaseImpactTool(deps),
  ];
}
