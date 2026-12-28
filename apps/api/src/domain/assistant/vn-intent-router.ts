import { matchCatalogAlias } from '../events/holiday-catalog';
import { normalizeVnText } from './vn-date-range';
import { extractAmountAndDate, parseVnExpenseItems } from './vn-expense-parser';
import { parseVnMemoryRequest } from './vn-memory-request';
import { hasVnAmountLookupIntent, hasVnLookupIntent } from './vn-query-intent';
import {
  detectUnsupportedWriteIntent,
  type UnsupportedWriteIntentKind,
} from './unsupported-write-intent';

/**
 * Deterministic Milo "supervisor": routes a Vietnamese message to finance
 * domains and the small tool pack each domain needs, so only relevant tool
 * schemas are sent to the LLM. No LLM round trip; pure and unit tested.
 */
export type AssistantDomain =
  | 'ledger'
  | 'budget'
  | 'goals_savings'
  | 'events_holidays'
  | 'shopping'
  /** Recurring rules / subscriptions: read-only (managed at /settings?tab=recurring). */
  | 'recurring'
  | 'reports'
  /** Projections and what-if questions (estimates only, never writes). */
  | 'forecast'
  /** "Nhớ giúp mình…": something to remember, proposed for the user's approval. */
  | 'memory'
  /** Greeting / small talk about Milo itself: no tools. */
  | 'meta'
  /** Unrecognized non-greeting message: small safe default pack. */
  | 'general';

export interface VnIntentRoute {
  domains: AssistantDomain[];
  toolNames: string[];
  /** Set when a follow-up took its domains from the previous turn. */
  inherited?: true;
}

/** Hard cap of tool schemas advertised per turn (Free Tier token budget). */
export const MAX_TOOLS_PER_TURN = 8;

export const DOMAIN_TOOL_PACKS: Record<AssistantDomain, readonly string[]> = {
  ledger: [
    'get_spending_summary',
    'get_transactions',
    'get_account_balances',
    'get_account_activity',
  ],
  budget: ['get_budget_status', 'get_daily_budget_status'],
  goals_savings: ['get_savings_goals', 'get_annual_goals', 'get_goal_contributions'],
  events_holidays: [
    'get_upcoming_events',
    'get_event_detail',
    'get_upcoming_holidays',
    'get_holiday_catalog',
  ],
  shopping: ['get_shopping_list', 'get_shopping_summary', 'estimate_purchase_impact'],
  recurring: ['get_recurring_rules', 'get_upcoming_recurring_occurrences', 'get_recurring_burden'],
  reports: ['get_monthly_report', 'get_annual_report', 'compare_periods', 'get_spending_summary'],
  forecast: ['simulate_forecast'],
  memory: ['propose_memory'],
  meta: [],
  general: [
    'get_spending_summary',
    'get_transactions',
    'get_account_balances',
    'get_budget_status',
    'get_savings_goals',
    'get_upcoming_events',
  ],
};

/**
 * Money moves Milo can propose. Each route offers only its own proposal tool, never
 * propose_transaction(s): "chuyển 2 triệu sang MoMo" must not become an expense.
 */
const MONEY_MOVE_ROUTES: Partial<Record<UnsupportedWriteIntentKind, VnIntentRoute>> = {
  TRANSFER: { domains: ['ledger'], toolNames: ['propose_transfer', 'get_account_balances'] },
  GOAL_CONTRIBUTION: {
    domains: ['goals_savings'],
    toolNames: ['propose_goal_contribution', 'get_savings_goals', 'get_account_balances'],
  },
  REFUND: { domains: ['ledger'], toolNames: ['propose_refund', 'get_transactions'] },
};

type PhraseDomain = Exclude<AssistantDomain, 'memory' | 'meta' | 'general'>;

// Order = priority when the tool cap cuts: ledger last because its phrases
// ("bao nhiêu tiền", "tiêu") often ride along with a more specific domain.
const DOMAIN_PHRASES: ReadonlyArray<readonly [PhraseDomain, readonly string[]]> = [
  [
    'forecast',
    ['du bao', 'mo phong', 'gia su', 'what if', 'cuoi nam con', 'so du thap nhat', 'thieu tien'],
  ],
  [
    'budget',
    ['ngan sach', 'han muc', 'ke hoach chi', 'vuot chi', 'tran chi tieu', 'duoc tieu', 'duoc chi'],
  ],
  [
    'goals_savings',
    [
      'tiet kiem',
      'muc tieu',
      'ke hoach nam',
      'quy du phong',
      'quy khan cap',
      'quy du lich',
      'nap quy',
      'rut quy',
      'nap tien vao quy',
      'dong gop',
      'con thieu',
    ],
  ],
  [
    'events_holidays',
    [
      'su kien',
      'sinh nhat',
      'ky niem',
      'sap toi',
      'sap den',
      'lich hen',
      'xem lich',
      'lich trinh',
      'hoa don sap',
      'bill sap',
      'nhac no',
      'deadline',
      'ngay le',
      'le hoi',
      'dip le',
      'le gi',
      'nghi le',
      'co le nao',
      'den le',
      'lich gi',
      'lich tuan',
      'lich thang',
      'tet',
      'noel',
      'giang sinh',
      'trung thu',
      'valentine',
      'hung vuong',
      'vu lan',
      'doan ngo',
      'ong tao',
      'phu nu',
      'quoc khanh',
      'giao thua',
      'nha giao',
      'dam cuoi',
      'tiec cuoi',
      'du lich',
      'chuyen di',
    ],
  ],
  [
    'recurring',
    [
      'dinh ky',
      'dinh ki',
      'hang thang',
      'dang ky',
      'dang ki',
      'thue bao',
      'tra gop',
      'subscription',
      'subscriptions',
      'tu dong tru',
      'tru tu dong',
      'tu dong gia han',
      'gia han',
      'khoan co dinh',
      'chi phi co dinh',
      'co dinh',
      'sap den han',
      'den han',
      'toi han',
      'tam dung',
      'lap lai',
    ],
  ],
  [
    'shopping',
    [
      'mua sam',
      'danh sach mua',
      'can mua',
      'nen mua gi',
      'chua mua',
      'du dinh mua',
      'shopping',
      'uu tien mua',
      'uu tien cao',
    ],
  ],
  [
    'reports',
    [
      'bao cao',
      'thong ke',
      'tong ket',
      'so sanh',
      'so voi',
      'nhieu hon',
      'it hon',
      'cao hon',
      'thap hon',
      'tang hay giam',
      'tang bao nhieu',
      'giam bao nhieu',
      'chenh lech',
      'dong tien',
      'ngoai ngan sach',
      'ca nam',
      'thang nao',
    ],
  ],
  [
    'ledger',
    [
      'chi tieu',
      'tieu',
      'chi bao nhieu',
      'chi gi',
      'tieu gi',
      'thu nhap',
      'thu bao nhieu',
      'tong chi',
      'tong thu',
      'so du',
      'tai khoan',
      'giao dich',
      'chuyen khoan',
      'chuyen tien',
      'ngan hang',
      'vi dien tu',
      'tien mat',
      'bao nhieu tien',
      'con bao nhieu',
      'het bao nhieu',
      'hoan tien',
    ],
  ],
];

/** Generic time/quantity words: route to the ledger only when nothing more specific matched. */
const WEAK_LEDGER_PHRASES = [
  'bao nhieu',
  'gan day',
  'hom nay',
  'hom qua',
  'hom kia',
  'tuan',
  'thang',
  'ngay truoc',
  'ngay qua',
];

const ESTIMATE_PHRASES = ['neu mua', 'anh huong', 'uoc tinh', 'co nen mua', 'mua duoc khong'];

/** "Nếu … thì …" what-if questions. */
const WHAT_IF_PATTERN = /(?:^|[^a-z0-9])neu(?![a-z0-9]).*[^a-z0-9]thi(?![a-z0-9])/;

/** "chuyến" (trip) and "chuyển" (transfer) strip to the same word; only the accented form is a trip. */
const TRIP_PATTERN = /(?:^|[^\p{L}\p{N}])chuyến(?![\p{L}\p{N}])/iu;

/** Likewise "quỹ" (a savings fund, "quỹ đám cưới") vs "quý" (quarter). */
const FUND_PATTERN = /(?:^|[^\p{L}\p{N}])quỹ(?![\p{L}\p{N}])/iu;

/**
 * Asking Milo to put something new on the calendar ("nhắc sinh nhật mẹ 12/3 trước 1 tuần",
 * "thêm Tết 2027 vào lịch", "đặt lịch khám răng"): a PENDING event draft (D20), never an expense.
 */
// Matched on accented text: stripped, "nhạc tối" = "nhắc tôi" and "lịch sử" = "lịch". Each
// vowel also accepts its bare form so unaccented typing ("nhac toi") still drafts.
const EVENT_DRAFT_PATTERN = new RegExp(
  '(?:^|[^\\p{L}\\p{N}])(?:' +
    [
      'nh[ắa]c (?:t[ôo]i|m[ìi]nh|sinh nh[ậa]t|ng[àa]y|l[ịi]ch)',
      'nh[ắa]c .*tr[ưu][ớo]c \\d',
      '(?:t[ạa]o|th[êe]m) (?:s[ựu] ki[ệe]n|l[ịi]ch(?! s[ửu]))',
      'th[êe]m (?:.* )?v[àa]o l[ịi]ch',
      '(?:[đd][ặa]t|l[êe]n) l[ịi]ch(?! s[ửu])',
    ].join('|') +
    ')(?![\\p{L}\\p{N}])',
  'u',
);

/** "thêm Trung thu 2027" / "nhắc Giỗ Tổ": a catalog holiday right after the verb, with no money in it. */
function hasHolidayDraftIntent(normalized: string, message: string): boolean {
  const verb = /(?:^|[^a-z0-9])(?:them|tao|nhac) (?:le |ngay )?(.*)$/.exec(normalized);
  if (matchCatalogAlias(verb?.[1] ?? '')?.index !== 0) return false;
  // "chi thêm Tết 2 triệu" is spending; the year after a holiday name is not an amount.
  return (
    extractAmountAndDate(message.replace(/(?<![\p{L}\p{N}])\d{4}(?![\p{L}\p{N}])/gu, '')) === null
  );
}

export function hasVnEventDraftIntent(message: string): boolean {
  const accented = message.normalize('NFC').toLowerCase().replace(/\s+/g, ' ');
  return (
    EVENT_DRAFT_PATTERN.test(accented) || hasHolidayDraftIntent(normalizeVnText(message), message)
  );
}

/**
 * "báo cáo tài chính", "tình hình tài chính tháng này", "tổng quan thu chi":
 * a whole-picture financial overview (L0 `get_financial_overview`), never a
 * transaction capture. Matched on the diacritic-free text.
 */
const FINANCIAL_OVERVIEW_PHRASES = [
  'bao cao tai chinh',
  'tinh hinh tai chinh',
  'tong quan tai chinh',
  'tong quan thu chi',
  'tinh hinh thu chi',
  'bao cao thu chi',
  'tai chinh thang nay',
  'tai chinh cua toi',
];

export function hasVnFinancialOverviewIntent(message: string): boolean {
  const normalized = normalizeVnText(message);
  return FINANCIAL_OVERVIEW_PHRASES.some((phrase) => hasPhrase(normalized, phrase));
}

/** Event nouns that, paired with a concrete date, mean "add this to my calendar". */
const EVENT_DECLARATION_NOUNS = [
  'sinh nhat',
  'ky niem',
  'chuyen di',
  'du lich',
  'su kien',
  'dam cuoi',
  'tiec cuoi',
  'thoi noi',
  'gio',
  'lich hen',
];

/** A concrete calendar date: "ngày 18 tháng 6 [năm 2027]", "18/6/2027", "14/2". */
const EXPLICIT_DATE_PATTERN =
  /(?:^|[^a-z0-9])ngay\s+\d{1,2}\s+thang\s+\d{1,2}(?:\s*,?\s*nam\s+\d{4})?(?![a-z0-9])|(?<![\d/-])\d{1,2}[/-]\d{1,2}(?:[/-]\d{2,4})?(?![\d/-])/;

/**
 * "sinh nhật người yêu vào ngày 18 tháng 6 2027", "kỷ niệm 14/2",
 * "thêm chuyến đi Đà Lạt 30/4/2027": a NEW event the user is declaring with a
 * concrete date → L2 `propose_event`, never a "what's coming up" lookup.
 */
/** Question forms that ask ABOUT an existing event rather than declaring a new one. */
const QUESTION_PATTERN =
  /(?:^|[^a-z0-9])(bao nhieu|bao gio|khi nao|the nao|nao|gi khong|chua|may gio|den dau)(?![a-z0-9])/;

export function hasVnEventDeclarationIntent(message: string): boolean {
  const normalized = normalizeVnText(message);
  if (!EXPLICIT_DATE_PATTERN.test(normalized)) return false;
  // A question about an existing event ("Lễ 30/4 đi du lịch cần bao nhiêu tiền?")
  // is a lookup, not a declaration of a new one.
  if (message.includes('?') || QUESTION_PATTERN.test(normalized)) return false;
  return EVENT_DECLARATION_NOUNS.some((noun) => hasPhrase(normalized, noun));
}

const META_PHRASES = [
  'xin chao',
  'chao milo',
  'chao ban',
  'chao',
  'hello',
  'hi',
  'hey',
  'alo',
  'milo oi',
  'cam on',
  'ban la ai',
  'milo la ai',
  'ban ten gi',
  'ban lam duoc gi',
  'milo lam duoc gi',
];

/**
 * Follow-ups that lean on the previous turn: "còn tháng trước thì sao?", "chi tiết hơn đi",
 * "thế còn ví kia?", "so với tuần trước?". Only read when the message names no domain itself.
 */
const FOLLOW_UP_PATTERN = new RegExp(
  '(?:^|[^a-z0-9])(?:' +
    [
      'thi sao',
      '(?:chi tiet|cu the|ro|ky) hon',
      '(?:noi|xem|giai thich|liet ke) them',
      '(?:vi|cai|khoan|muc|quy|tai khoan|su kien|danh muc|viec) (?:kia|do|ay|nay)',
      'tuong tu',
    ].join('|') +
    ')(?![a-z0-9])|^(?:(?:the|vay|va|roi) )?con [a-z0-9]|^(?:tai|vi) sao|^sao (?:vay|the|lai)|^so (?:sanh )?voi ',
);

/** "so với tuần trước?" matches `reports` on its own, yet what it compares is in the last turn. */
const BARE_COMPARISON_PATTERN = /^so (?:sanh )?voi /;

function hasPhrase(normalized: string, phrase: string): boolean {
  const escaped = phrase.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp(`(?:^|[^a-z0-9])${escaped}(?![a-z0-9])`).test(normalized);
}

function hasAnyPhrase(normalized: string, phrases: readonly string[]): boolean {
  return phrases.some((phrase) => hasPhrase(normalized, phrase));
}

/** Each domain's primary tool first, so the cap only ever drops secondary tools. */
function interleavePacks(packs: ReadonlyArray<readonly string[]>): string[] {
  const tools: string[] = [];
  for (let i = 0; packs.some((pack) => i < pack.length); i += 1) {
    for (const pack of packs) {
      const tool = pack[i];
      if (tool) tools.push(tool);
    }
  }
  return tools;
}

/** The route for domains picked some other way than by keywords (the LLM classifier). */
export function routeForDomains(domains: readonly AssistantDomain[]): VnIntentRoute {
  const tools = interleavePacks(domains.map((domain) => DOMAIN_TOOL_PACKS[domain]));
  return { domains: [...domains], toolNames: [...new Set(tools)].slice(0, MAX_TOOLS_PER_TURN) };
}

/**
 * Multi-intent messages get the union of their domain packs (capped at
 * MAX_TOOLS_PER_TURN). Keeps the amount rules: a single parsable amount without
 * lookup/estimate intent adds `propose_transaction`; "1 triệu dùng cho việc gì"
 * narrows the ledger to `get_transactions`. Greetings get no tools.
 *
 * `previousDomains` are the last turn's (read from stored JSON, so any string): a follow-up that
 * names no domain of its own inherits them.
 */
export function routeVnIntent(
  message: string,
  previousDomains: readonly string[] = [],
): VnIntentRoute {
  // Unsupported writes (delete/edit/transfer/goal contribution/refund) must never be
  // advertised a propose_transaction(s) tool; answer deterministically before parsing.
  const writeIntent = detectUnsupportedWriteIntent(message);
  if (writeIntent) {
    const route = MONEY_MOVE_ROUTES[writeIntent.kind];
    return route
      ? { domains: [...route.domains], toolNames: [...route.toolNames] }
      : { domains: ['general'], toolNames: [] };
  }
  const normalized = normalizeVnText(message);
  const hasAmount = extractAmountAndDate(message) !== null;
  // "ăn trưa 30k, uống nước 35k": several items, one proposal each.
  const isMultiItem = !hasAmount && parseVnExpenseItems(message) !== null;
  const isEstimate = hasAnyPhrase(normalized, ESTIMATE_PHRASES);
  const isAmountLookup = hasAmount && hasVnAmountLookupIntent(normalized);
  // "mục tiêu" (goal) contains the standalone word "tiêu" (spend).
  const ledgerText = normalized.replace(/muc tieu/g, 'muctieu');
  // "dư bao nhiêu" (how much is left) strips to the same text as "dự báo" (forecast).
  const forecastText = normalized.replace(/du bao nhieu/g, '');

  const matched = DOMAIN_PHRASES.filter(([domain, phrases]) =>
    hasAnyPhrase(
      domain === 'ledger' ? ledgerText : domain === 'forecast' ? forecastText : normalized,
      phrases,
    ),
  ).map(([domain]) => domain);
  if (!matched.includes('forecast') && WHAT_IF_PATTERN.test(forecastText)) {
    matched.unshift('forecast');
  }
  if (!matched.includes('events_holidays') && TRIP_PATTERN.test(message.normalize('NFC'))) {
    matched.unshift('events_holidays');
  }
  if (!matched.includes('goals_savings') && FUND_PATTERN.test(message.normalize('NFC'))) {
    matched.unshift('goals_savings');
  }
  if (isEstimate && !matched.includes('budget')) matched.unshift('budget');
  let inherited = false;
  if (
    !hasAmount &&
    !isMultiItem &&
    (matched.length === 0 || BARE_COMPARISON_PATTERN.test(normalized)) &&
    FOLLOW_UP_PATTERN.test(normalized)
  ) {
    for (const [domain] of DOMAIN_PHRASES) {
      if (previousDomains.includes(domain) && !matched.includes(domain)) {
        matched.push(domain);
        inherited = true;
      }
    }
  }
  const isEventDraft = hasVnEventDraftIntent(message);
  if (isEventDraft && !matched.includes('events_holidays')) matched.unshift('events_holidays');
  // A dated event declaration ("sinh nhật người yêu vào ngày 18 tháng 6 2027") is a
  // NEW event to propose, not a "what's coming up" lookup. The D20 draft flow keeps
  // priority for explicit reminder/command phrasing ("nhắc …", "thêm … vào lịch").
  const isEventDeclaration = !isEventDraft && hasVnEventDeclarationIntent(message);
  if (isEventDeclaration) {
    return { domains: ['events_holidays'], toolNames: ['propose_event'] };
  }
  // Before captures: "nhớ giúp mình hạn mức ăn trưa 50k" is a rule to remember, not spending.
  if (!isEventDraft && parseVnMemoryRequest(message)) {
    return { domains: ['memory'], toolNames: [...DOMAIN_TOOL_PACKS.memory] };
  }
  const isFinancialOverview = hasVnFinancialOverviewIntent(message);
  if (isFinancialOverview && !matched.includes('reports')) matched.unshift('reports');
  // A what-if amount ("nếu tăng thu nhập 2 triệu…") or a reminder amount is not a transaction.
  const isCapture =
    (hasAmount || isMultiItem) &&
    !isEstimate &&
    !isEventDraft &&
    !isFinancialOverview &&
    !matched.includes('forecast') &&
    !hasVnLookupIntent(normalized);
  if (matched.length === 0 && hasAnyPhrase(ledgerText, WEAK_LEDGER_PHRASES)) {
    matched.push('ledger');
  }

  const domains = new Set<AssistantDomain>();
  const tools: string[] = [];
  if (isEventDraft) tools.push('propose_event_draft');
  // The whole-picture overview is the primary tool for these messages; the rest of
  // the reports pack stays available so the model can drill down if asked.
  if (isFinancialOverview) tools.push('get_financial_overview');
  if (isCapture) {
    domains.add('ledger');
    tools.push(isMultiItem ? 'propose_transactions' : 'propose_transaction');
  }
  if (isAmountLookup) {
    domains.add('ledger');
    tools.push('get_transactions');
  }
  if (isEstimate) tools.push('estimate_purchase_impact');
  const packs: Array<readonly string[]> = [];
  for (const domain of matched) {
    domains.add(domain);
    if (domain === 'ledger' && isAmountLookup) continue;
    packs.push(DOMAIN_TOOL_PACKS[domain]);
  }
  tools.push(...interleavePacks(packs));

  if (domains.size === 0) {
    return hasAnyPhrase(normalized, META_PHRASES)
      ? { domains: ['meta'], toolNames: [] }
      : { domains: ['general'], toolNames: [...DOMAIN_TOOL_PACKS.general] };
  }
  return {
    domains: [...domains],
    toolNames: [...new Set(tools)].slice(0, MAX_TOOLS_PER_TURN),
    ...(inherited ? { inherited: true } : {}),
  };
}
