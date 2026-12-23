import { Injectable } from '@nestjs/common';
import type { MiloMood, UiPayload } from '@finmate/contracts';
import { extractAmountAndDate, parseVnExpense } from '../../domain/assistant/vn-expense-parser';
import {
  normalizeVnText,
  resolveVnComparison,
  resolveVnDateRange,
  resolveVnMonth,
} from '../../domain/assistant/vn-date-range';
import { hasVnEventDraftIntent, routeVnIntent } from '../../domain/assistant/vn-intent-router';
import { hasVnAmountLookupIntent, hasVnLookupIntent } from '../../domain/assistant/vn-query-intent';
import { resolveMessageHints, resolvePreItems } from './agent-loop';
import type { AssistantLoopEvent, AssistantOutcome } from './assistant-types';
import { ToolRegistryService } from './tool-registry.service';
import type { ToolContext, ToolProposalDraft, ToolResult } from './tools/types';

function pad2(value: number): string {
  return value.toString().padStart(2, '0');
}

function hasPhrase(normalized: string, phrase: string): boolean {
  const escaped = phrase.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp(`(?:^|[^a-z0-9])${escaped}(?![a-z0-9])`).test(normalized);
}

function hasAnyPhrase(normalized: string, phrases: readonly string[]): boolean {
  return phrases.some((phrase) => hasPhrase(normalized, phrase));
}

function formatVndNumber(amount: number): string {
  return new Intl.NumberFormat('vi-VN').format(amount);
}

function uiPayloadsOf(...results: Array<ToolResult | null | undefined>): UiPayload[] {
  return results.flatMap((result) => (result?.uiPayload ? [result.uiPayload] : []));
}

const ACCOUNT_PHRASES = [
  'so du',
  'tai khoan',
  'con bao nhieu tien',
  'vi tien',
  'tien mat',
  'balance',
];

const BUDGET_PHRASES = ['ngan sach', 'han muc', 'ke hoach chi', 'vuot chi', 'tran chi tieu'];

const EVENT_PHRASES = [
  'su kien',
  'sinh nhat',
  'ky niem',
  'sap toi',
  'sap den',
  'lich trinh',
  'lich hen',
  'xem lich',
  'nhac no',
  'hoa don sap',
  'bill sap',
  'deadline',
];

const HOLIDAY_PHRASES = [
  'ngay le',
  'le',
  'tet',
  'tet nguyen dan',
  'noel',
  'giang sinh',
  'trung thu',
  'valentine',
  'hung vuong',
  'vu lan',
  'doan ngo',
  'ong tao',
  'quoc khanh',
  'giao thua',
  'phu nu',
  'nha giao',
];

const SPECIFIC_HOLIDAY_PHRASES = [
  'tet',
  'tet nguyen dan',
  'noel',
  'giang sinh',
  'trung thu',
  'valentine',
  'hung vuong',
  'vu lan',
  'doan ngo',
  'ong tao',
  'quoc khanh',
  'giao thua',
  'phu nu',
  'nha giao',
];

const HOLIDAY_FOCUS_RULES: ReadonlyArray<readonly [phrase: string, focus: string]> = [
  ['tet duong lich', 'Tết Dương lịch'],
  ['tet nguyen dan', 'Tết Nguyên Đán'],
  ['giao thua', 'Giao thừa'],
  ['ong tao', 'Ông Công Ông Táo'],
  ['doan ngo', 'Tết Đoan Ngọ'],
  ['hung vuong', 'Hùng Vương'],
  ['vu lan', 'Vu Lan'],
  ['trung thu', 'Trung Thu'],
  ['nha giao', 'Nhà giáo'],
  ['phu nu', 'Phụ nữ'],
  ['quoc khanh', 'Quốc khánh'],
  ['valentine', 'Valentine'],
  ['noel', 'Noel'],
  ['giang sinh', 'Giáng sinh'],
  ['tet', 'Tết Nguyên Đán'],
];

function resolveHolidayFocus(normalized: string): string | undefined {
  return HOLIDAY_FOCUS_RULES.find(([phrase]) => hasPhrase(normalized, phrase))?.[1];
}

const HOLIDAY_MONEY_PHRASES = [
  'bao nhieu tien',
  'chuan bi bao nhieu',
  'can bao nhieu',
  'ngan sach',
  'chi phi',
  'tiet kiem',
  'bao nhieu',
];

const SHOPPING_PHRASES = [
  'mua sam',
  'danh sach mua',
  'can mua',
  'mua gi',
  'shopping',
  'uu tien mua',
];

const ESTIMATE_PHRASES = [
  'neu mua',
  'anh huong',
  'uoc tinh',
  'du bao',
  'co nen mua',
  'mua duoc khong',
];

const VAGUE_REPORT_PHRASES = [
  'chi tieu',
  'tong chi',
  'tong thu',
  'thu nhap',
  'so lieu',
  'chi bao nhieu',
  'tieu bao nhieu',
  'bao nhieu',
];

const DETAIL_LIST_REGEX =
  /(?:^|[^a-z0-9])(tieu gi|chi gi|tieu nhung gi|chi nhung gi|giao dich gi|nhung khoan gi|mua gi|chi vao dau|tieu vao dau|danh sach giao dich)(?![a-z0-9])/;

/**
 * Zero-cost deterministic fallback (`rules` provider): never calls an LLM or
 * network. It executes the same L0 read-only tools through the ToolRegistry
 * (so numbers come from the same deterministic SQL/math) and creates L2
 * transaction proposals exclusively via `propose_transaction`.
 */
@Injectable()
export class RulesAssistantService {
  constructor(private readonly registry: ToolRegistryService) {}

  async *respond(input: { message: string; ctx: ToolContext }): AsyncGenerator<AssistantLoopEvent> {
    const { message, ctx } = input;
    const normalized = normalizeVnText(message);
    const dateRange = resolveVnDateRange(message, ctx.todayLocal);
    const extracted = extractAmountAndDate(message, { now: ctx.now });
    const parsed = parseVnExpense(message, { now: ctx.now });
    const isEstimate = hasAnyPhrase(normalized, ESTIMATE_PHRASES) && extracted !== null;
    const isLookupIntent = hasVnLookupIntent(normalized);
    const isCapture =
      parsed.isTransaction &&
      parsed.amount !== undefined &&
      parsed.transactionDate !== undefined &&
      parsed.type !== undefined &&
      !isEstimate &&
      !isLookupIntent;
    // "ăn trưa 30k, uống nước 35k, mua rau 23k": one proposal per item, never a lookup.
    const preItems =
      extracted || isEstimate || isLookupIntent ? null : resolvePreItems(message, ctx.todayLocal);
    const lookupAllowed = !isCapture && !isEstimate && !preItems;

    const makeAnswer = (partial: {
      text: string;
      mood: MiloMood;
      toolsUsed: string[];
      uiPayloads?: UiPayload[];
      proposal?: ToolProposalDraft;
      proposals?: ToolProposalDraft[];
    }): AssistantLoopEvent => ({
      type: 'answer',
      outcome: {
        text: partial.text,
        mood: partial.mood,
        toolsUsed: partial.toolsUsed,
        provider: 'rules',
        model: null,
        iterations: 0,
        ...(partial.uiPayloads && partial.uiPayloads.length > 0
          ? { uiPayloads: partial.uiPayloads }
          : {}),
        ...(partial.proposal ? { proposal: partial.proposal } : {}),
        ...(partial.proposals ? { proposals: partial.proposals } : {}),
      } satisfies AssistantOutcome,
    });

    const statusOf = (name: string): string =>
      this.registry.get(name)?.statusMessage ?? 'Milo đang tra cứu dữ liệu...';

    const call = async (
      name: string,
      args: Record<string, unknown>,
    ): Promise<ToolResult | null> => {
      try {
        return await this.registry.execute(name, args, ctx);
      } catch {
        return null;
      }
    };

    // 0) "Nhắc sinh nhật mẹ 12/3…", "thêm Tết 2027 vào lịch": a PENDING event draft (D20),
    // first so an amount inside a reminder never becomes an expense capture.
    if (hasVnEventDraftIntent(message)) {
      yield { type: 'status', message: statusOf('propose_event_draft') };
      const result = await call('propose_event_draft', { text: message });
      yield result
        ? makeAnswer({
            text: result.fallbackText,
            mood: result.suggestedMood ?? 'happy',
            toolsUsed: ['propose_event_draft'],
          })
        : makeAnswer({
            text: 'Milo chưa soạn được bản nháp sự kiện lúc này. Bạn thử lại ở chế độ “Sự kiện” của Trợ lý nhé!',
            mood: 'thinking',
            toolsUsed: [],
          });
      return;
    }

    // 1) Period comparison ("so sánh với tháng trước", "tuần này với tuần trước").
    if (lookupAllowed) {
      const comparison = resolveVnComparison(message, ctx.todayLocal);
      if (comparison) {
        yield { type: 'status', message: statusOf('compare_periods') };
        const result = await call('compare_periods', {
          periodAFrom: comparison.periodA.fromDate,
          periodATo: comparison.periodA.toDate,
          periodBFrom: comparison.periodB.fromDate,
          periodBTo: comparison.periodB.toDate,
        });
        if (result) {
          yield makeAnswer({
            text: result.fallbackText,
            mood: result.suggestedMood ?? 'thinking',
            toolsUsed: ['compare_periods'],
            uiPayloads: uiPayloadsOf(result),
          });
          return;
        }
      }
    }

    // 2) Savings / annual goals.
    if (lookupAllowed) {
      const wantsAnnual = hasAnyPhrase(normalized, [
        'muc tieu nam',
        'ke hoach nam',
        'muc tieu ca nam',
        'annual goal',
      ]);
      const wantsSavings =
        hasAnyPhrase(normalized, ['tiet kiem', 'quy du phong']) ||
        (hasPhrase(normalized, 'muc tieu') && !wantsAnnual);
      if (wantsAnnual || wantsSavings) {
        const texts: string[] = [];
        const used: string[] = [];
        const uiPayloads: UiPayload[] = [];
        let last: ToolResult | null = null;
        if (wantsSavings) {
          yield { type: 'status', message: statusOf('get_savings_goals') };
          const savings = await call('get_savings_goals', {});
          if (savings) {
            last = savings;
            texts.push(savings.fallbackText);
            used.push('get_savings_goals');
            uiPayloads.push(...uiPayloadsOf(savings));
          }
        }
        if (wantsAnnual) {
          const yearMatch = /(?:^|[^a-z0-9])nam\s+(\d{4})(?![a-z0-9])/.exec(normalized);
          const year = yearMatch ? Number(yearMatch[1]) : undefined;
          yield { type: 'status', message: statusOf('get_annual_goals') };
          const annual = await call('get_annual_goals', year !== undefined ? { year } : {});
          if (annual) {
            last = annual;
            texts.push(annual.fallbackText);
            used.push('get_annual_goals');
            uiPayloads.push(...uiPayloadsOf(annual));
          }
        }
        if (last && used.length > 0) {
          yield makeAnswer({
            text: texts.join('\n\n'),
            mood: last.suggestedMood ?? 'encouragement',
            toolsUsed: used,
            uiPayloads,
          });
          return;
        }
      }
    }

    // 3) Upcoming Vietnamese holidays (deterministic solar/lunar engine) before
    // generic events so "sắp tới có ngày lễ gì" is answered by get_upcoming_holidays.
    if (lookupAllowed && hasAnyPhrase(normalized, HOLIDAY_PHRASES)) {
      const daysMatch =
        /(?:^|[^a-z0-9])(\d{1,3})\s*ngay(?![a-z0-9])/.exec(normalized)?.[1] ??
        /(?:^|[^a-z0-9])(\d{1,3})\s*ngay\s*(?:toi|nua|sap toi|sap den)(?![a-z0-9])/.exec(
          normalized,
        )?.[1];
      const days = daysMatch
        ? Math.min(366, Math.max(1, Number(daysMatch)))
        : hasAnyPhrase(normalized, SPECIFIC_HOLIDAY_PHRASES)
          ? 366
          : 90;
      const focus = resolveHolidayFocus(normalized);
      const holidayArgs: Record<string, unknown> = { days, ...(focus ? { focus } : {}) };
      yield { type: 'status', message: statusOf('get_upcoming_holidays') };
      const result = await call('get_upcoming_holidays', holidayArgs);
      if (result) {
        const used = ['get_upcoming_holidays'];
        const uiPayloads = uiPayloadsOf(result);
        let text = result.fallbackText;
        if (hasAnyPhrase(normalized, HOLIDAY_MONEY_PHRASES)) {
          yield { type: 'status', message: statusOf('get_account_balances') };
          const balances = await call('get_account_balances', {});
          if (balances) {
            text = `${text}\n\n${balances.fallbackText}`;
            used.push('get_account_balances');
            uiPayloads.push(...uiPayloadsOf(balances));
          }
        }
        yield makeAnswer({
          text,
          mood: result.suggestedMood ?? 'celebration',
          toolsUsed: used,
          uiPayloads,
        });
        return;
      }
    }

    // 4) Upcoming events / anniversaries / bills.
    if (lookupAllowed && hasAnyPhrase(normalized, EVENT_PHRASES)) {
      const daysMatch =
        /(?:^|[^a-z0-9])(\d{1,3})\s*ngay\s*(?:toi|nua|sap toi|sap den)(?![a-z0-9])/.exec(
          normalized,
        );
      const days = daysMatch ? Math.min(365, Math.max(1, Number(daysMatch[1]))) : 30;
      yield { type: 'status', message: statusOf('get_upcoming_events') };
      const result = await call('get_upcoming_events', { days });
      if (result) {
        yield makeAnswer({
          text: result.fallbackText,
          mood: result.suggestedMood ?? 'reminder',
          toolsUsed: ['get_upcoming_events'],
          uiPayloads: uiPayloadsOf(result),
        });
        return;
      }
    }

    // 5) Shopping list.
    if (lookupAllowed && hasAnyPhrase(normalized, SHOPPING_PHRASES)) {
      const args: Record<string, unknown> = {};
      if (hasAnyPhrase(normalized, ['uu tien cao', 'gap', 'can gap'])) args.priority = 'HIGH';
      else if (hasAnyPhrase(normalized, ['uu tien thap'])) args.priority = 'LOW';
      yield { type: 'status', message: statusOf('get_shopping_list') };
      const result = await call('get_shopping_list', args);
      if (result) {
        yield makeAnswer({
          text: result.fallbackText,
          mood: result.suggestedMood ?? 'reminder',
          toolsUsed: ['get_shopping_list'],
          uiPayloads: uiPayloadsOf(result),
        });
        return;
      }
    }

    // 6) Purchase impact estimate ("nếu mua ... thì sao") — before budget so
    // "ảnh hưởng ngân sách" is an estimate, not a budget status lookup.
    if (isEstimate && extracted) {
      const parsedForCategory = parseVnExpense(message, { now: ctx.now });
      const categoryName = parsedForCategory.isTransaction
        ? parsedForCategory.categoryName
        : undefined;
      yield { type: 'status', message: statusOf('estimate_purchase_impact') };
      let result = await call('estimate_purchase_impact', {
        amount: extracted.amount,
        ...(categoryName ? { categoryName } : {}),
      });
      if (!result) {
        result = await call('estimate_purchase_impact', { amount: extracted.amount });
      }
      if (result) {
        yield makeAnswer({
          text: result.fallbackText,
          mood: result.suggestedMood ?? 'happy',
          toolsUsed: ['estimate_purchase_impact'],
          uiPayloads: uiPayloadsOf(result),
        });
      } else {
        yield makeAnswer({
          text: 'Milo chưa thể ước tính tác động của khoản chi này lúc này. Bạn thử lại sau nhé!',
          mood: 'thinking',
          toolsUsed: [],
        });
      }
      return;
    }

    // 6b) Forecast / what-if: without an LLM only the baseline projection can run,
    // and a what-if amount must never fall through to the capture branch.
    if (routeVnIntent(message).domains.includes('forecast')) {
      yield { type: 'status', message: statusOf('simulate_forecast') };
      const result = await call('simulate_forecast', {});
      yield result
        ? makeAnswer({
            text:
              (extracted || hasAnyPhrase(normalized, ['neu', 'gia su', 'what if', 'tang', 'giam'])
                ? 'Khi không có trợ lý AI, Milo chưa tính được tình huống "nếu…" bạn nêu; đây là dự báo cơ bản, bạn có thể thêm thay đổi ở trang Dự báo.\n'
                : '') + result.fallbackText,
            mood: result.suggestedMood ?? 'thinking',
            toolsUsed: ['simulate_forecast'],
            uiPayloads: uiPayloadsOf(result),
          })
        : makeAnswer({
            text: 'Milo chưa thể dự báo dòng tiền lúc này. Bạn thử lại sau nhé!',
            mood: 'thinking',
            toolsUsed: [],
          });
      return;
    }

    // 7) Daily spending allowance ("hạn mức hôm nay", "mỗi ngày được tiêu bao nhiêu")
    // before the monthly budget, which also matches "hạn mức".
    if (
      lookupAllowed &&
      hasAnyPhrase(normalized, ['han muc', 'duoc tieu', 'duoc chi']) &&
      hasAnyPhrase(normalized, ['ngay', 'hom nay'])
    ) {
      yield { type: 'status', message: statusOf('get_daily_budget_status') };
      const result = await call('get_daily_budget_status', {});
      if (result) {
        yield makeAnswer({
          text: result.fallbackText,
          mood: result.suggestedMood ?? 'encouragement',
          toolsUsed: ['get_daily_budget_status'],
          uiPayloads: uiPayloadsOf(result),
        });
        return;
      }
    }

    // 7b) Monthly budget.
    if (lookupAllowed && hasAnyPhrase(normalized, BUDGET_PHRASES)) {
      const month = resolveVnMonth(message, ctx.todayLocal);
      const monthArg = month ? { month: `${month.year}-${pad2(month.month)}` } : {};
      yield { type: 'status', message: statusOf('get_budget_status') };
      const result = await call('get_budget_status', monthArg);
      if (result) {
        yield makeAnswer({
          text: result.fallbackText,
          mood: result.suggestedMood ?? 'encouragement',
          toolsUsed: ['get_budget_status'],
          uiPayloads: uiPayloadsOf(result),
        });
        return;
      }
    }

    // 8) Account balances.
    if (lookupAllowed && hasAnyPhrase(normalized, ACCOUNT_PHRASES)) {
      yield { type: 'status', message: statusOf('get_account_balances') };
      const result = await call('get_account_balances', {});
      if (result) {
        yield makeAnswer({
          text: result.fallbackText,
          mood: result.suggestedMood ?? 'happy',
          toolsUsed: ['get_account_balances'],
          uiPayloads: uiPayloadsOf(result),
        });
        return;
      }
    }

    // 9) Specific-amount spending lookup ("Tháng này 1 triệu tôi dùng cho việc gì"):
    // search transactions with exact amount bounds instead of returning the
    // monthly spending summary, which would only show category totals.
    if (lookupAllowed && extracted && hasVnAmountLookupIntent(normalized)) {
      yield { type: 'status', message: statusOf('get_transactions') };
      const result = await call('get_transactions', {
        ...(dateRange ? { fromDate: dateRange.fromDate, toDate: dateRange.toDate } : {}),
        minAmount: extracted.amount,
        maxAmount: extracted.amount,
        limit: 5,
      });
      if (result) {
        yield makeAnswer({
          text: result.fallbackText,
          mood: result.suggestedMood ?? 'encouragement',
          toolsUsed: ['get_transactions'],
          uiPayloads: uiPayloadsOf(result),
        });
      } else {
        yield makeAnswer({
          text: 'Milo chưa thể tra cứu giao dịch theo số tiền này lúc này. Bạn thử lại sau nhé!',
          mood: 'thinking',
          toolsUsed: [],
        });
      }
      return;
    }

    // 10) Spending summary for a resolved Vietnamese date range (+ transactions when asked "tiêu gì").
    const isVagueReport =
      hasPhrase(normalized, 'bao cao') && !hasAnyPhrase(normalized, VAGUE_REPORT_PHRASES);
    if (lookupAllowed && dateRange && !isVagueReport) {
      yield { type: 'status', message: statusOf('get_spending_summary') };
      const summary = await call('get_spending_summary', {
        fromDate: dateRange.fromDate,
        toDate: dateRange.toDate,
      });
      if (summary) {
        const used = ['get_spending_summary'];
        let text = summary.fallbackText;
        const uiPayloads = uiPayloadsOf(summary);
        if (DETAIL_LIST_REGEX.test(normalized)) {
          yield { type: 'status', message: statusOf('get_transactions') };
          const transactions = await call('get_transactions', {
            fromDate: dateRange.fromDate,
            toDate: dateRange.toDate,
            limit: 5,
          });
          if (transactions) {
            text = `${text}\n\n${transactions.fallbackText}`;
            used.push('get_transactions');
            uiPayloads.push(...uiPayloadsOf(transactions));
          }
        }
        yield makeAnswer({
          text,
          mood: summary.suggestedMood ?? 'encouragement',
          toolsUsed: used,
          uiPayloads,
        });
        return;
      }
    }

    // 10b) Several items in one message via L2 propose_transactions (never writes directly).
    if (preItems) {
      yield { type: 'status', message: statusOf('propose_transactions') };
      const result = await call('propose_transactions', {
        items: preItems.map((item) => ({
          type: item.type,
          amount: item.amount,
          transactionDate: item.transactionDate,
          ...(item.description ? { description: item.description } : {}),
          ...(item.categoryName ? { categoryName: item.categoryName } : {}),
        })),
      });
      yield result?.proposals
        ? makeAnswer({
            text: result.fallbackText,
            mood: 'saving',
            toolsUsed: ['propose_transactions'],
            proposals: result.proposals,
          })
        : makeAnswer({
            text: `Mình đã tách được ${preItems.length} khoản nhưng chưa thể tạo đề xuất vì bạn chưa có tài khoản đang hoạt động hoặc danh mục phù hợp. Hãy tạo tài khoản/danh mục trước rồi nhắn lại nhé!`,
            mood: 'thinking',
            toolsUsed: [],
          });
      return;
    }

    // 11) Transaction capture via L2 propose_transaction (never writes directly).
    const hints = resolveMessageHints(message, ctx.todayLocal, ctx.now);
    if (
      isCapture &&
      parsed.isTransaction &&
      parsed.amount &&
      parsed.transactionDate &&
      parsed.type
    ) {
      const amount = hints.preAmount?.amount ?? parsed.amount;
      const transactionDate = hints.preAmount?.transactionDate ?? parsed.transactionDate;
      yield { type: 'status', message: statusOf('propose_transaction') };
      const result = await call('propose_transaction', {
        type: parsed.type,
        amount,
        transactionDate,
        ...(parsed.description ? { description: parsed.description } : {}),
        ...(parsed.categoryName ? { categoryName: parsed.categoryName } : {}),
      });
      if (result?.proposal) {
        yield makeAnswer({
          text: parsed.replyVi,
          mood: 'saving',
          toolsUsed: ['propose_transaction'],
          uiPayloads: uiPayloadsOf(result),
          proposal: result.proposal,
        });
        return;
      }
      const kind = parsed.type === 'EXPENSE' ? 'khoản chi' : 'khoản thu';
      yield makeAnswer({
        text: `Mình đã hiểu ${kind} ${formatVndNumber(amount)}đ nhưng chưa thể tạo đề xuất vì bạn chưa có tài khoản đang hoạt động hoặc danh mục phù hợp. Hãy tạo tài khoản/danh mục trước rồi nhắn lại nhé!`,
        mood: 'thinking',
        toolsUsed: [],
      });
      return;
    }

    // 12) Greeting / chitchat / no amount / multiple amounts — deterministic parser reply.
    yield makeAnswer({
      text: parsed.replyVi,
      mood: parsed.miloMood,
      toolsUsed: [],
    });
  }
}
