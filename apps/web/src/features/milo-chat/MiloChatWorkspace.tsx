import { DATE_LOCALE, tr } from '@/lib/i18n';
import { useEffect, useId, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Bookmark, History, Mic, Plus, SendHorizontal, Trash2 } from 'lucide-react';
import { Link } from 'react-router';
import { Bar, BarChart, CartesianGrid, Cell, Pie, PieChart, Tooltip, XAxis, YAxis } from 'recharts';
import { MiloLoader } from '@/components/milo/MiloLoader';
import { MiloMascot } from '@/components/milo/MiloMascot';
import type { MiloMood } from '@/components/milo/milo-images';
import { AlertBanner } from '@/components/ui/alert-banner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { MoneyInput } from '@/components/ui/money-input';
import { Select } from '@/components/ui/select';
import { FieldError } from '@/features/goals/components/FieldError';
import {
  TRANSACTION_INVALIDATION_PREFIXES,
  useTransactionLookups,
} from '@/features/transactions/api';
import { ApiError, apiRequest, getApiErrorMessage } from '@/lib/api-client';
import { cn } from '@/lib/utils';
import { AiPrivacyBanner } from './AiPrivacyNotice';
import { MemoryDialog } from './MemoryDialog';
import { streamChat } from './sse-client';
import {
  accountMatchWarningSchema,
  type ChartData,
  type ChartDataPoint,
  type ConversationDetailDto,
  type ConversationSummaryDto,
  type ProposalHistoryDto,
  type ProposalStatus,
  type SummaryCard,
  type TransactionCreateType,
  type UiPayload,
} from '@finmate/contracts';

export interface MiloChatWorkspaceProps {
  variant: 'page';
  displayName: string;
}

interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  mood?: MiloMood;
  uiPayloads?: UiPayload[];
  /** One per item: "ăn trưa 30k, nước 35k" proposes each expense separately. */
  proposals?: ProposalHistoryDto[];
  /** Ledger entry created by an approved proposal, linked so the user can review it. */
  transactionId?: string;
}

type ChatNote = Pick<ChatMessage, 'text' | 'mood' | 'transactionId'>;
type ResolveProposals = (statuses: ReadonlyMap<string, ProposalStatus>, note: ChatNote) => void;

/** Minimal shape of the browser SpeechRecognition API (Web Speech, vi-VN). */
interface SpeechRecognitionLike {
  lang: string;
  interimResults: boolean;
  maxAlternatives: number;
  onresult: ((event: { results?: ArrayLike<ArrayLike<{ transcript?: string }>> }) => void) | null;
  onend: (() => void) | null;
  onerror: ((event: { error?: string }) => void) | null;
  start: () => void;
  stop: () => void;
}

/** Why voice input stopped, by SpeechRecognitionErrorEvent.error; null when the user stopped it. */
function voiceErrorText(error: string | undefined): string | null {
  switch (error) {
    case 'aborted':
      return null;
    case 'not-allowed':
    case 'service-not-allowed':
      return tr('Trình duyệt đang chặn micro. Hãy cho phép trang này dùng micro rồi thử lại.');
    case 'audio-capture':
      return tr('Không tìm thấy micro trên thiết bị này.');
    case 'no-speech':
      return tr('Milo chưa nghe thấy gì. Bạn thử nói lại nhé.');
    default:
      return tr('Chưa nhận dạng được giọng nói. Bạn thử lại hoặc gõ tin nhắn nhé.');
  }
}

const CONVERSATION_STORAGE_KEY = 'finmate.milo-chat.conversationId';
const MAX_MESSAGE_LENGTH = 2000;

const SUGGESTIONS = [
  'Hôm nay tiêu bao nhiêu?',
  'Tổng chi tiêu tuần này',
  '3 ngày trước tiêu gì?',
  'Số dư tài khoản',
  'So sánh với tháng trước',
  'Sắp tới có lễ gì cần chuẩn bị tiền?',
] as const;

/**
 * First-run examples, one group per kind of request Milo handles; each phrase routes as intended
 * in apps/api/src/domain/assistant/vn-intent-router.ts (capture / budget+goals lookup / estimate).
 */
const EXAMPLE_GROUPS = [
  {
    title: 'Ghi khoản thu/chi',
    note: 'Milo soạn đề xuất, bạn bấm Lưu thì mới ghi vào sổ.',
    examples: ['Hôm qua ăn phở hết 45k', 'Nhận lương 15 triệu', 'Ăn trưa 30k, mua rau hết 23k'],
  },
  {
    title: 'Hỏi về tiền của bạn',
    note: 'Chỉ xem số liệu, không thay đổi gì.',
    examples: ['Ngân sách tháng này thế nào?', 'Mục tiêu tiết kiệm của tôi'],
  },
  {
    title: 'Tính thử trước khi mua',
    note: 'Chỉ ước tính, không ghi vào sổ.',
    examples: ['Nếu mua tai nghe 2 triệu có ảnh hưởng ngân sách không?'],
  },
] as const;

/** Lines cards, links and examples up with Milo's text (36px avatar + 10px gap). */
const MILO_COLUMN_CLASS = 'sm:pl-[46px]';

const timeFormatter = new Intl.DateTimeFormat(DATE_LOCALE, { hour: '2-digit', minute: '2-digit' });

/** The card is still a draft, and until when it can be approved. */
function approvalNote(expiresAt: string): string {
  const expires = Date.parse(expiresAt);
  return Number.isFinite(expires)
    ? tr('Chưa ghi vào sổ · Hết hạn {0}', timeFormatter.format(expires))
    : tr('Chưa ghi vào sổ');
}

/** Slices whose category has no colour of its own; every slice is also labelled in the legend. */
const CHART_PALETTE = [
  'var(--category-transport)',
  'var(--category-food)',
  'var(--category-fun)',
  'var(--category-shopping)',
  'var(--category-other)',
] as const;

const PRIMARY_SERIES_COLOR = 'var(--primary)';
const SECONDARY_SERIES_COLOR = 'var(--category-other)';

const APPROVE_INVALIDATED_QUERIES: ReadonlyArray<ReadonlyArray<string>> = [
  ...TRANSACTION_INVALIDATION_PREFIXES,
  ['daily-budget-config'],
  ['categories'],
  ['activity'],
  ['events'],
  ['upcoming-holidays'],
  ['reporting'],
  ['ai-memories'],
  ['savings-goals'],
  ['annual-goals'],
];

const BUDGET_STATUS_META: Record<
  'OK' | 'WARNING' | 'OVER',
  { label: string; barClassName: string; badgeClassName: string }
> = {
  OK: {
    label: tr('Ổn định'),
    barClassName: 'bg-success',
    badgeClassName: 'bg-success-bg text-success-text',
  },
  WARNING: {
    label: tr('Sắp chạm giới hạn'),
    barClassName: 'bg-warning',
    badgeClassName: 'bg-warning-bg text-warning-text',
  },
  OVER: {
    label: tr('Vượt ngân sách'),
    barClassName: 'bg-danger',
    badgeClassName: 'bg-danger-bg text-danger-text',
  },
};

const vndFormatter = new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 0 });

function newId(): string {
  return crypto.randomUUID();
}

function formatWholeVnd(value: number): string {
  return tr('{0}đ', vndFormatter.format(value));
}

/** Formats a canonical money string (e.g. "500000.00") as whole Vietnamese VND. */
function formatMoney(value: string | null | undefined): string {
  if (value === null || value === undefined || value === '') return tr('0đ');
  const numeric = Number(value);
  if (!Number.isFinite(numeric)) return value;
  return formatWholeVnd(Math.round(numeric));
}

function formatDateVi(value: string): string {
  const [year, month, day] = value.split('-');
  if (!year || !month || !day) return value;
  return `${day}/${month}/${year}`;
}

/** LLM replies can echo tool dates as ISO; the chat always shows DD/MM/YYYY. */
function formatIsoDatesVi(text: string): string {
  return text.replace(/\b(\d{4})-(\d{2})-(\d{2})\b/g, '$3/$2/$1');
}

function chartPointColor(point: ChartDataPoint, index: number): string {
  return point.color ?? CHART_PALETTE[index % CHART_PALETTE.length]!;
}

const STATUS_BADGES: Record<
  Exclude<ProposalStatus, 'PENDING'>,
  { label: string; className: string }
> = {
  APPROVED: { label: tr('Đã lưu'), className: 'bg-success-bg text-success-text' },
  REJECTED: { label: tr('Đã bỏ qua'), className: 'bg-surface-track text-text-secondary' },
  EXPIRED: { label: tr('Hết hạn'), className: 'bg-warning-bg text-warning-text' },
  FAILED: { label: tr('Không lưu được'), className: 'bg-danger-bg text-danger-text' },
};

function isActionable(proposal: ProposalHistoryDto, now: number): boolean {
  return proposal.status === 'PENDING' && Date.parse(proposal.expiresAt) > now;
}

/** Status the server left a proposal in after a failed approve/reject; null = still PENDING. */
function statusAfterError(proposal: ProposalHistoryDto, error: unknown): ProposalStatus | null {
  // A network failure may never have reached the server, so the card stays usable.
  if (!(error instanceof ApiError)) return null;
  if (error.code === 'PROPOSAL_EXPIRED' || Date.parse(proposal.expiresAt) <= Date.now()) {
    return 'EXPIRED';
  }
  // Rejected edits fail validation before the proposal is claimed.
  if (error.code === 'VALIDATION_ERROR') return null;
  // 404/409 (already resolved elsewhere) or a ledger error after the claim (server marks FAILED).
  return 'FAILED';
}

function SummaryStat({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-baseline justify-between gap-3 py-1.5">
      <dt className="text-text-secondary">{label}</dt>
      <dd className="font-semibold tabular-nums text-navy-950">{value}</dd>
    </div>
  );
}

function SummaryCardView({ card }: { card: SummaryCard }) {
  const progress = card.budgetProgress;
  const utilization = progress?.utilizationPercent ? Number(progress.utilizationPercent) : null;
  const barWidth =
    utilization !== null && Number.isFinite(utilization)
      ? Math.min(100, Math.max(0, utilization))
      : 0;
  const statusMeta = progress ? BUDGET_STATUS_META[progress.status] : null;
  const hasStats =
    card.totalExpense !== undefined ||
    card.totalIncome !== undefined ||
    card.net !== undefined ||
    card.transactionCount !== undefined;
  const dateRangeText =
    card.fromDate === card.toDate
      ? formatDateVi(card.fromDate)
      : `${formatDateVi(card.fromDate)} – ${formatDateVi(card.toDate)}`;
  // "Chi tiêu 23/12/2026", "Ngân sách tháng 12/2026": the title already names the period.
  const titleHasPeriod = /\d{1,2}\/\d{4}/.test(card.title);

  return (
    <div className="p-3.5 text-[12.5px] text-navy-950">
      <div className="flex flex-wrap items-baseline justify-between gap-x-2 gap-y-0.5">
        <p className="text-[13px] font-semibold">{card.title}</p>
        {!titleHasPeriod ? (
          <p className="shrink-0 text-[11.5px] tabular-nums text-text-secondary">{dateRangeText}</p>
        ) : null}
      </div>

      {hasStats ? (
        <dl className="mt-1.5 divide-y divide-border border-t border-border">
          {card.totalExpense !== undefined ? (
            <SummaryStat label={tr('Chi tiêu')} value={formatMoney(card.totalExpense)} />
          ) : null}
          {card.totalIncome !== undefined ? (
            <SummaryStat label={tr('Thu nhập')} value={formatMoney(card.totalIncome)} />
          ) : null}
          {card.net !== undefined ? (
            <SummaryStat label={tr('Chênh lệch')} value={formatMoney(card.net)} />
          ) : null}
          {card.transactionCount !== undefined ? (
            <SummaryStat label={tr('Giao dịch')} value={String(card.transactionCount)} />
          ) : null}
        </dl>
      ) : null}

      {progress && statusMeta ? (
        <div className="mt-2.5">
          <div className="flex items-center justify-between gap-2 text-[12px]">
            <span>
              {tr('Đã dùng {0} / {1}', formatMoney(progress.actual), formatMoney(progress.planned))}
            </span>
            <span className="shrink-0 font-semibold tabular-nums">
              {progress.utilizationPercent
                ? `${progress.utilizationPercent}%`
                : tr('Chưa có tỷ lệ')}
            </span>
          </div>
          <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-surface-track">
            <div
              className={cn('h-full rounded-full', statusMeta.barClassName)}
              style={{ width: `${barWidth}%` }}
            />
          </div>
          <div className="mt-1.5 flex flex-wrap items-center justify-between gap-1 text-[12px] text-text-secondary">
            <span>{tr('Còn lại {0}', formatMoney(progress.remaining))}</span>
            <span
              className={cn(
                'rounded-control px-2 py-0.5 text-[11px] font-semibold',
                statusMeta.badgeClassName,
              )}
            >
              {statusMeta.label}
            </span>
          </div>
        </div>
      ) : null}
    </div>
  );
}

function ChartLegendDot({ color, label }: { color: string; label: string }) {
  return (
    <span className="inline-flex items-center gap-1.5">
      <span
        className="size-2 shrink-0 rounded-full"
        style={{ backgroundColor: color }}
        aria-hidden="true"
      />
      {label}
    </span>
  );
}

function ChartDataView({ chart }: { chart: ChartData }) {
  const summaryLabel = chart.data
    .map((point) => `${point.label} ${formatWholeVnd(point.value)}`)
    .join(', ');

  if (chart.type === 'pie') {
    return (
      <figure className="p-3.5">
        <figcaption className="text-[13px] font-semibold text-navy-950">{chart.title}</figcaption>
        <div className="mt-1.5 flex flex-wrap items-center gap-3">
          <div className="shrink-0" role="img" aria-label={`${chart.title}: ${summaryLabel}`}>
            <PieChart width={148} height={148}>
              <Pie
                data={chart.data}
                dataKey="value"
                nameKey="label"
                cx="50%"
                cy="50%"
                innerRadius={40}
                outerRadius={66}
                paddingAngle={1.6}
                stroke="none"
                isAnimationActive={false}
              >
                {chart.data.map((point, index) => (
                  <Cell key={`${point.label}-${index}`} fill={chartPointColor(point, index)} />
                ))}
              </Pie>
            </PieChart>
          </div>
          <ul className="min-w-[190px] flex-1 space-y-1.5">
            {chart.data.map((point, index) => (
              <li
                key={`${point.label}-${index}`}
                className="flex items-start gap-2 text-[12px] leading-snug text-navy-950"
              >
                <span
                  className="mt-1 size-2 shrink-0 rounded-full"
                  style={{ backgroundColor: chartPointColor(point, index) }}
                  aria-hidden="true"
                />
                <span className="min-w-0 flex-1 break-words font-medium">{point.label}</span>
                <span className="shrink-0 whitespace-nowrap font-semibold tabular-nums">
                  {formatWholeVnd(point.value)}
                </span>
              </li>
            ))}
          </ul>
        </div>
      </figure>
    );
  }

  const hasSecondary = chart.data.some((point) => point.secondaryValue !== undefined);
  const [primaryLabel, secondaryLabel] = chart.seriesLabels ?? [tr('Giá trị'), tr('So sánh')];

  return (
    <figure className="p-3.5">
      <figcaption className="text-[13px] font-semibold text-navy-950">{chart.title}</figcaption>
      <div
        className="mt-1.5 w-full overflow-x-auto"
        role="img"
        aria-label={`${chart.title}: ${summaryLabel}`}
      >
        <BarChart
          width={340}
          height={168}
          data={chart.data}
          margin={{ top: 6, right: 8, left: 0, bottom: 0 }}
        >
          <CartesianGrid vertical={false} stroke="var(--border)" />
          <XAxis
            dataKey="label"
            axisLine={false}
            tickLine={false}
            interval={0}
            tick={{ fill: 'var(--text-secondary)', fontSize: 11 }}
          />
          <YAxis hide />
          <Tooltip
            cursor={{ fill: 'var(--surface-hover)' }}
            formatter={(value) => formatWholeVnd(Number(value))}
            labelStyle={{ color: 'var(--text-primary)', fontSize: 12, fontWeight: 600 }}
            itemStyle={{ color: 'var(--text-primary)' }}
            contentStyle={{
              borderRadius: 8,
              border: '1px solid var(--border)',
              background: 'var(--card)',
              fontSize: 12,
              color: 'var(--text-primary)',
            }}
          />
          <Bar
            dataKey="value"
            name={primaryLabel}
            fill={PRIMARY_SERIES_COLOR}
            radius={[4, 4, 0, 0]}
            maxBarSize={26}
            isAnimationActive={false}
          />
          {hasSecondary ? (
            <Bar
              dataKey="secondaryValue"
              name={secondaryLabel}
              fill={SECONDARY_SERIES_COLOR}
              radius={[4, 4, 0, 0]}
              maxBarSize={26}
              isAnimationActive={false}
            />
          ) : null}
        </BarChart>
      </div>
      {hasSecondary ? (
        <div className="mt-1 flex flex-wrap items-center gap-3 text-[11.5px] text-text-secondary">
          <ChartLegendDot color={PRIMARY_SERIES_COLOR} label={primaryLabel} />
          <ChartLegendDot color={SECONDARY_SERIES_COLOR} label={secondaryLabel} />
        </div>
      ) : null}
    </figure>
  );
}

/** Shown on an empty conversation: what Milo can do, with phrases that fill the composer. */
function ExamplePrompts({ onPick }: { onPick: (example: string) => void }) {
  const headingId = useId();
  return (
    <section aria-labelledby={headingId} className={MILO_COLUMN_CLASS}>
      <h2 id={headingId} className="font-display text-[15px] font-bold text-navy-950">
        {tr('Bạn có thể nhắn Milo')}
      </h2>
      <p className="mt-0.5 text-[12.5px] leading-5 text-text-secondary">
        {tr('Chọn một câu mẫu để điền vào ô nhắn, sửa lại cho đúng rồi gửi.')}
      </p>
      {EXAMPLE_GROUPS.map((group) => (
        <div key={group.title} className="mt-3 border-t border-border pt-3">
          <p className="text-[12.5px] leading-5 text-text-secondary">
            <span className="font-semibold text-navy-950">{tr(group.title)}</span> ·{' '}
            {tr(group.note)}
          </p>
          <div role="group" aria-label={tr(group.title)} className="mt-1.5 flex flex-wrap gap-1.5">
            {group.examples.map((example) => (
              <button
                key={example}
                type="button"
                onClick={() => onPick(example)}
                className="min-h-11 rounded-control border border-border bg-card px-3 py-1.5 text-left text-[12.5px] text-navy-950 transition-colors hover:bg-surface-hover lg:min-h-10"
              >
                {example}
              </button>
            ))}
          </div>
        </div>
      ))}
      <p className="mt-3 border-t border-border pt-3 text-[12.5px] leading-5 text-text-secondary">
        {tr('Muốn lên lịch sinh nhật hay ngày lễ? Chọn chế độ “Sự kiện” ở phía trên.')}
      </p>
    </section>
  );
}

function MiloUiPayload({ payload }: { payload: UiPayload }) {
  if (!payload.summary_card && !payload.chart_data) return null;
  return (
    <div className="divide-y divide-border rounded-inner border border-border bg-surface-subtle">
      {payload.summary_card ? <SummaryCardView card={payload.summary_card} /> : null}
      {payload.chart_data ? <ChartDataView chart={payload.chart_data} /> : null}
    </div>
  );
}

interface ProposalPayloadFields {
  type?: TransactionCreateType;
  amount?: string;
  description?: string;
  transactionDate?: string;
  accountId?: string;
  categoryId?: string;
  // create_event payload
  title?: string;
  date?: string;
  category?: string;
  estimatedCost?: string;
  notes?: string;
}

type ProposalEdits = Omit<ProposalPayloadFields, 'type'>;
type ProposalAction = 'approve' | 'reject';

const APPROVED_TEXT: Record<ProposalHistoryDto['actionType'], string> = {
  create_transaction: tr('Đã lưu vào sổ giao dịch!'),
  create_event: tr('Đã thêm sự kiện vào Lịch & Sự kiện!'),
  create_memory: tr('Mình đã ghi nhớ! Bạn xem, sửa hoặc xoá ở nút “Ghi nhớ” phía trên.'),
  create_transfer: tr('Đã ghi khoản chuyển tiền giữa hai ví!'),
  create_goal_contribution: tr('Đã cập nhật quỹ tiết kiệm!'),
  create_refund: tr('Đã ghi khoản hoàn tiền!'),
};

/** Money moves have nothing to edit on the card: the whole move is in Milo's summary. */
const SUMMARY_ONLY_ACTIONS: ReadonlySet<ProposalHistoryDto['actionType']> = new Set([
  'create_transfer',
  'create_goal_contribution',
  'create_refund',
]);

const EVENT_CATEGORY_LABELS: Record<string, string> = {
  HOLIDAY: tr('Ngày lễ'),
  BIRTHDAY: tr('Sinh nhật'),
  ANNIVERSARY: tr('Kỷ niệm'),
  TRAVEL: tr('Du lịch'),
  APPOINTMENT: tr('Hẹn gặp'),
  DEADLINE: tr('Hạn chót'),
  PERSONAL: tr('Cá nhân'),
  OTHER: tr('Khác'),
};

/** "Chi 20.000đ: Ăn sáng"; the date has its own line on the card, so it isn't repeated here. */
function proposalTitle(proposal: ProposalHistoryDto): string {
  const payload = proposal.payload as ProposalPayloadFields;
  if (SUMMARY_ONLY_ACTIONS.has(proposal.actionType)) return proposal.summaryVi;
  if (proposal.actionType === 'create_event') {
    const when = payload.date ? ` (${formatDateVi(payload.date)})` : '';
    return `${payload.title ?? tr('Sự kiện')}${when}`;
  }
  const { type, amount, description } = payload;
  if (!amount || !description) return formatIsoDatesVi(proposal.summaryVi);
  return `${type === 'INCOME' ? tr('Thu') : tr('Chi')} ${formatMoney(amount)}: ${description}`;
}

/** "Lưu tất cả (2 khoản · 55.000đ)"; a turn mixing income and expense shows both. */
function batchLabel(proposals: ProposalHistoryDto[]): string {
  let expense = 0;
  let income = 0;
  let events = 0;
  for (const proposal of proposals) {
    if (proposal.actionType === 'create_event') {
      events += 1;
      continue;
    }
    // A transfer or fund move is neither spending nor income.
    if (SUMMARY_ONLY_ACTIONS.has(proposal.actionType)) continue;
    const { type, amount } = proposal.payload as ProposalPayloadFields;
    const value = Math.round(Number(amount ?? 0)) || 0;
    if (type === 'INCOME') income += value;
    else expense += value;
  }
  const total =
    expense > 0 && income > 0
      ? `chi ${formatWholeVnd(expense)} · thu ${formatWholeVnd(income)}`
      : formatWholeVnd(expense + income);
  const count = proposals.length;
  const noun = events === count ? tr('sự kiện') : tr('khoản');
  const moneyPart = events === count ? '' : ` · ${total}`;
  return tr('Lưu tất cả ({0} {1}{2})', count, noun, moneyPart);
}

interface ProposalSlipProps {
  title: string;
  /** Labelled ledger lines; a line without a value is left out. */
  lines?: ReadonlyArray<readonly [label: string, value: string | null | undefined]>;
  /** What to fix before saving, or null. */
  warning?: string | null;
  /** Says the slip is not saved yet and until when it can be. */
  note: string;
  busy: ProposalAction | null;
  disabled: boolean;
  onRespond: (action: ProposalAction) => void;
  editing?: boolean;
  /** Omitted when the proposal has nothing to edit. */
  onToggleEditing?: () => void;
  /** The edit form, shown in place of the lines while editing. */
  children?: ReactNode;
}

/** The ledger slip every proposal shares: what would be written, then Lưu or Bỏ qua. */
function ProposalSlip({
  title,
  lines = [],
  warning,
  note,
  busy,
  disabled,
  onRespond,
  editing = false,
  onToggleEditing,
  children,
}: ProposalSlipProps) {
  const noteId = useId();
  const shownLines = lines.filter(([, value]) => value);
  return (
    <div className="rounded-card border border-border bg-card">
      <div className="p-3.5">
        <p className="break-words text-[13.5px] font-semibold leading-5 text-navy-950">{title}</p>
        {warning ? (
          <AlertBanner tone="warning" role="status" className="mt-2 break-words">
            {warning}
          </AlertBanner>
        ) : null}
        {editing ? (
          <div className="mt-3 space-y-2.5">{children}</div>
        ) : shownLines.length > 0 ? (
          <dl className="mt-2 divide-y divide-border border-y border-border text-[12.5px] leading-5">
            {shownLines.map(([label, value]) => (
              <div key={label} className="flex justify-between gap-3 py-1.5">
                <dt className="shrink-0 text-text-secondary">{label}</dt>
                <dd className="min-w-0 break-words text-right font-medium tabular-nums text-navy-950">
                  {value}
                </dd>
              </div>
            ))}
          </dl>
        ) : null}
        <p id={noteId} className="mt-2 text-[12px] leading-4 text-text-secondary">
          {note}
        </p>
      </div>
      <div className="flex flex-wrap items-center gap-2 border-t border-border px-3.5 py-2.5">
        <Button
          size="sm"
          onClick={() => onRespond('approve')}
          disabled={disabled}
          aria-describedby={noteId}
        >
          {busy === 'approve' ? tr('Đang lưu...') : tr('Lưu')}
        </Button>
        <Button size="sm" variant="outline" onClick={() => onRespond('reject')} disabled={disabled}>
          {busy === 'reject' ? tr('Đang bỏ qua...') : tr('Bỏ qua')}
        </Button>
        {onToggleEditing ? (
          <Button
            size="sm"
            variant="ghost"
            className="ml-auto"
            onClick={onToggleEditing}
            disabled={disabled}
          >
            {editing ? tr('Thu gọn') : tr('Chỉnh sửa')}
          </Button>
        ) : null}
      </div>
    </div>
  );
}

function EventApprovalCard({
  proposal,
  busy,
  disabled,
  onRespond,
  onEditingChange,
}: ApprovalCardProps) {
  const payload = proposal.payload as ProposalPayloadFields;
  const [isEditing, setIsEditing] = useState(false);
  const [title, setTitle] = useState(payload.title ?? '');
  const [date, setDate] = useState(payload.date ?? '');
  const [category, setCategory] = useState(payload.category ?? 'OTHER');
  const [estimatedCost, setEstimatedCost] = useState(
    payload.estimatedCost && payload.estimatedCost !== '0.00'
      ? (payload.estimatedCost.split('.')[0] ?? '')
      : '',
  );
  const [editError, setEditError] = useState<string | null>(null);

  const toggleEditing = () => {
    setIsEditing(!isEditing);
    onEditingChange(!isEditing);
  };

  const respond = async (action: ProposalAction) => {
    setEditError(null);
    const error = await onRespond(
      action,
      action === 'approve' && isEditing
        ? { title, date, category, estimatedCost: estimatedCost || '0' }
        : undefined,
    );
    if (error) setEditError(error);
  };

  return (
    <ProposalSlip
      title={payload.title ?? tr('Sự kiện')}
      lines={[
        [tr('Loại'), EVENT_CATEGORY_LABELS[payload.category ?? 'OTHER'] ?? payload.category],
        [tr('Ngày'), payload.date && formatDateVi(payload.date)],
        [
          tr('Chi phí dự kiến'),
          payload.estimatedCost && payload.estimatedCost !== '0.00'
            ? formatMoney(payload.estimatedCost)
            : null,
        ],
      ]}
      note={tr(
        'Chưa thêm vào lịch · Hết hạn {0}',
        timeFormatter.format(Date.parse(proposal.expiresAt)),
      )}
      busy={busy}
      disabled={disabled}
      onRespond={(action) => void respond(action)}
      editing={isEditing}
      onToggleEditing={toggleEditing}
    >
      <div className="space-y-1">
        <Label htmlFor={`${proposal.proposalId}-title`}>{tr('Tên sự kiện')}</Label>
        <Input
          id={`${proposal.proposalId}-title`}
          value={title}
          onChange={(event) => setTitle(event.target.value)}
        />
      </div>
      <div className="space-y-1">
        <Label htmlFor={`${proposal.proposalId}-date`}>{tr('Ngày')}</Label>
        <Input
          id={`${proposal.proposalId}-date`}
          type="date"
          value={date}
          onChange={(event) => setDate(event.target.value)}
        />
      </div>
      <div className="grid grid-cols-2 gap-2">
        <div className="space-y-1">
          <Label htmlFor={`${proposal.proposalId}-category`}>{tr('Loại')}</Label>
          <Select
            id={`${proposal.proposalId}-category`}
            value={category}
            onChange={(event) => setCategory(event.target.value)}
          >
            {Object.entries(EVENT_CATEGORY_LABELS).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </Select>
        </div>
        <div className="space-y-1">
          <Label htmlFor={`${proposal.proposalId}-cost`}>{tr('Chi phí dự kiến')}</Label>
          <MoneyInput
            id={`${proposal.proposalId}-cost`}
            value={estimatedCost}
            onValueChange={setEstimatedCost}
          />
        </div>
      </div>
      {editError ? (
        <FieldError id={`${proposal.proposalId}-edit-error`} message={editError} />
      ) : null}
    </ProposalSlip>
  );
}

interface ApprovalCardProps {
  proposal: ProposalHistoryDto;
  /** This card's request in flight. */
  busy: ProposalAction | null;
  /** Any request of the turn in flight: this card's, another card's or "Lưu tất cả". */
  disabled: boolean;
  /** Resolves to a message to show under the edit form, or null. */
  onRespond: (action: ProposalAction, edits?: ProposalEdits) => Promise<string | null>;
  onEditingChange: (editing: boolean) => void;
}

/** Something Milo was asked to remember; its wording can be edited later under "Ghi nhớ". */
function MemoryApprovalCard({ proposal, busy, disabled, onRespond }: ApprovalCardProps) {
  return (
    <ProposalSlip
      title={proposal.summaryVi}
      note={tr('Chưa ghi nhớ · Hết hạn {0}', timeFormatter.format(Date.parse(proposal.expiresAt)))}
      busy={busy}
      disabled={disabled}
      onRespond={(action) => void onRespond(action)}
    />
  );
}

function MoneyMoveApprovalCard({ proposal, busy, disabled, onRespond }: ApprovalCardProps) {
  return (
    <ProposalSlip
      title={proposal.summaryVi}
      note={tr(
        'Chưa thực hiện · Hết hạn {0}',
        timeFormatter.format(Date.parse(proposal.expiresAt)),
      )}
      busy={busy}
      disabled={disabled}
      onRespond={(action) => void onRespond(action)}
    />
  );
}

/** Renders the right card for the proposal's action type. */
function ApprovalCard(props: ApprovalCardProps) {
  if (props.proposal.actionType === 'create_memory') return <MemoryApprovalCard {...props} />;
  if (SUMMARY_ONLY_ACTIONS.has(props.proposal.actionType)) {
    return <MoneyMoveApprovalCard {...props} />;
  }
  return props.proposal.actionType === 'create_event' ? (
    <EventApprovalCard {...props} />
  ) : (
    <TransactionApprovalCard {...props} />
  );
}

/** Asks the user to pick a wallet when the one they named could not be told apart or found. */
function accountWarningText(payload: Record<string, unknown>): string | null {
  const { success, data } = accountMatchWarningSchema.safeParse(payload.accountMatchWarning);
  if (!success) return null;
  return data.reason === 'ambiguous'
    ? tr(
        'Có nhiều ví khớp với “{0}”: {1}. Vui lòng kiểm tra lại ví trước khi lưu.',
        data.requestedAccountName,
        data.availableAccountNames.join(', '),
      )
    : tr('Không tìm thấy ví “{0}”. Vui lòng chọn lại ví trước khi lưu.', data.requestedAccountName);
}

function TransactionApprovalCard({
  proposal,
  busy,
  disabled,
  onRespond,
  onEditingChange,
}: ApprovalCardProps) {
  const payload = proposal.payload as ProposalPayloadFields;
  const kind: TransactionCreateType = payload.type === 'INCOME' ? 'INCOME' : 'EXPENSE';

  const [isEditing, setIsEditing] = useState(false);
  const [amountDigits, setAmountDigits] = useState(() => payload.amount?.split('.')[0] ?? '');
  const [description, setDescription] = useState(payload.description ?? '');
  const [transactionDate, setTransactionDate] = useState(payload.transactionDate ?? '');
  const [accountId, setAccountId] = useState(payload.accountId ?? '');
  const [categoryId, setCategoryId] = useState(payload.categoryId ?? '');
  const [editError, setEditError] = useState<string | null>(null);
  const lookups = useTransactionLookups();
  const optionsLoading = lookups.isLoading;
  const accounts = lookups.accounts
    .filter((account) => !account.isArchived)
    .map((account) => ({ value: account.id, label: account.name }));
  const categories = lookups.categories
    .filter((category) => category.kind === kind)
    .map((category) => ({ value: category.id, label: category.name }));

  const toggleEditing = () => {
    setIsEditing(!isEditing);
    onEditingChange(!isEditing);
  };

  const respond = async (action: ProposalAction) => {
    setEditError(null);
    const error = await onRespond(
      action,
      action === 'approve' && isEditing
        ? { amount: amountDigits, description, transactionDate, accountId, categoryId }
        : undefined,
    );
    if (error) setEditError(error);
  };

  return (
    <ProposalSlip
      title={proposalTitle(proposal)}
      lines={[
        [
          tr('Danh mục'),
          lookups.categories.find((category) => category.id === payload.categoryId)?.name,
        ],
        [
          tr('Tài khoản'),
          lookups.accounts.find((account) => account.id === payload.accountId)?.name,
        ],
        [tr('Ngày'), payload.transactionDate && formatDateVi(payload.transactionDate)],
      ]}
      // Settled once another wallet is chosen; closing the form drops that choice.
      warning={
        isEditing && accountId !== payload.accountId ? null : accountWarningText(proposal.payload)
      }
      note={approvalNote(proposal.expiresAt)}
      busy={busy}
      disabled={disabled}
      onRespond={(action) => void respond(action)}
      editing={isEditing}
      onToggleEditing={toggleEditing}
    >
      <div className="space-y-1">
        <Label htmlFor={`${proposal.proposalId}-amount`}>{tr('Số tiền')}</Label>
        <MoneyInput
          id={`${proposal.proposalId}-amount`}
          value={amountDigits}
          onValueChange={setAmountDigits}
        />
      </div>
      <div className="space-y-1">
        <Label htmlFor={`${proposal.proposalId}-date`}>{tr('Ngày')}</Label>
        <Input
          id={`${proposal.proposalId}-date`}
          type="date"
          value={transactionDate}
          onChange={(event) => setTransactionDate(event.target.value)}
        />
      </div>
      <div className="space-y-1">
        <Label htmlFor={`${proposal.proposalId}-desc`}>{tr('Ghi chú')}</Label>
        <Input
          id={`${proposal.proposalId}-desc`}
          value={description}
          onChange={(event) => setDescription(event.target.value)}
        />
      </div>
      <div className="grid grid-cols-2 gap-2">
        <div className="space-y-1">
          <Label htmlFor={`${proposal.proposalId}-account`}>{tr('Tài khoản')}</Label>
          <Select
            id={`${proposal.proposalId}-account`}
            value={accountId}
            disabled={optionsLoading || accounts.length === 0}
            onChange={(event) => setAccountId(event.target.value)}
          >
            {accounts.length === 0 ? <option value="">{tr('Đang tải…')}</option> : null}
            {accounts.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </Select>
        </div>
        <div className="space-y-1">
          <Label htmlFor={`${proposal.proposalId}-category`}>{tr('Danh mục')}</Label>
          <Select
            id={`${proposal.proposalId}-category`}
            value={categoryId}
            disabled={optionsLoading || categories.length === 0}
            onChange={(event) => setCategoryId(event.target.value)}
          >
            {categories.length === 0 ? <option value="">{tr('Đang tải…')}</option> : null}
            {categories.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </Select>
        </div>
      </div>
      {editError ? (
        <FieldError id={`${proposal.proposalId}-edit-error`} message={editError} />
      ) : null}
    </ProposalSlip>
  );
}

/** One assistant turn's proposals, in Milo's order: open cards, then a status row once resolved. */
function ProposalGroup({
  proposals,
  now,
  onResolve,
}: {
  proposals: ProposalHistoryDto[];
  now: number;
  onResolve: ResolveProposals;
}) {
  const queryClient = useQueryClient();
  // Synchronous guard for every button of the turn: setBusy()'s re-render hasn't committed
  // when a double-click's second event fires in the same tick, so `disabled` can't block it.
  const busyRef = useRef(false);
  const [busy, setBusy] = useState<{ proposalId: string; action: ProposalAction } | 'all' | null>(
    null,
  );
  const [editingIds, setEditingIds] = useState<ReadonlySet<string>>(() => new Set());
  const actionable = proposals.filter((proposal) => isActionable(proposal, now));
  const isEditingAny = actionable.some((proposal) => editingIds.has(proposal.proposalId));

  const post = (proposal: ProposalHistoryDto, action: ProposalAction, edits?: ProposalEdits) =>
    apiRequest<{ transaction?: { id?: string }; event?: { id?: string } } | undefined>(
      `/ai/proposals/${proposal.proposalId}/${action}`,
      { method: 'POST', body: edits ? { payload: edits } : undefined },
    );

  const invalidateLedger = () => {
    for (const queryKey of APPROVE_INVALIDATED_QUERIES) {
      void queryClient.invalidateQueries({ queryKey });
    }
  };

  const respond = async (
    proposal: ProposalHistoryDto,
    action: ProposalAction,
    edits?: ProposalEdits,
  ): Promise<string | null> => {
    if (busyRef.current) return null;
    busyRef.current = true;
    setBusy({ proposalId: proposal.proposalId, action });
    try {
      const result = await post(proposal, action, edits);
      if (action === 'approve') invalidateLedger();
      const transactionId = result?.transaction?.id;
      onResolve(new Map([[proposal.proposalId, action === 'approve' ? 'APPROVED' : 'REJECTED']]), {
        text:
          action === 'approve' ? APPROVED_TEXT[proposal.actionType] : tr('Đã bỏ qua đề xuất này.'),
        mood: action === 'approve' ? 'celebration' : 'thinking',
        ...(transactionId ? { transactionId } : {}),
      });
      return null;
    } catch (error) {
      const message = getApiErrorMessage(error);
      const status = statusAfterError(proposal, error);
      // Still PENDING with the user's edits: keep the form open and say why under it.
      if (edits && !status) return message;
      const statuses = new Map<string, ProposalStatus>();
      if (status) statuses.set(proposal.proposalId, status);
      onResolve(statuses, { text: message, mood: 'sad' });
      return null;
    } finally {
      busyRef.current = false;
      setBusy(null);
    }
  };

  const approveAll = async () => {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy('all');
    const batch = actionable;
    const statuses = new Map<string, ProposalStatus>();
    const failures: string[] = [];
    // One at a time in Milo's order; each approve is atomic server-side, and one failure
    // (e.g. a ledger error) doesn't stop the rest.
    for (const proposal of batch) {
      try {
        await post(proposal, 'approve');
        statuses.set(proposal.proposalId, 'APPROVED');
      } catch (error) {
        const status = statusAfterError(proposal, error);
        if (status) statuses.set(proposal.proposalId, status);
        failures.push(`- ${proposalTitle(proposal)}. ${getApiErrorMessage(error)}`);
      }
    }
    busyRef.current = false;
    setBusy(null);
    const saved = batch.length - failures.length;
    if (saved > 0) invalidateLedger();
    const hasEvent = batch.some((proposal) => proposal.actionType === 'create_event');
    const noun = hasEvent ? tr('mục') : tr('khoản');
    onResolve(
      statuses,
      failures.length === 0
        ? { text: tr('Đã lưu {0} {1} vào sổ giao dịch!', saved, noun), mood: 'celebration' }
        : {
            text: [
              tr('Đã lưu {0}/{1} {2}. Chưa lưu được:', saved, batch.length, noun),
              ...failures,
            ].join('\n'),
            mood: 'sad',
          },
    );
  };

  return (
    <div className="w-full max-w-[420px] space-y-2">
      {proposals.map((proposal) => {
        if (isActionable(proposal, now)) {
          return (
            <ApprovalCard
              key={proposal.proposalId}
              proposal={proposal}
              busy={
                busy !== null && busy !== 'all' && busy.proposalId === proposal.proposalId
                  ? busy.action
                  : null
              }
              disabled={busy !== null}
              onRespond={(action, edits) => respond(proposal, action, edits)}
              onEditingChange={(editing) =>
                setEditingIds((current) => {
                  const next = new Set(current);
                  if (editing) next.add(proposal.proposalId);
                  else next.delete(proposal.proposalId);
                  return next;
                })
              }
            />
          );
        }
        const badge = STATUS_BADGES[proposal.status === 'PENDING' ? 'EXPIRED' : proposal.status];
        return (
          <p
            key={proposal.proposalId}
            className="flex items-start gap-2 text-[12.5px] leading-5 text-text-secondary"
          >
            <span
              className={cn(
                'inline-flex shrink-0 items-center rounded-control px-2 text-[11px] font-semibold',
                badge.className,
              )}
            >
              {badge.label}
            </span>
            <span className="min-w-0 break-words">{proposalTitle(proposal)}</span>
          </p>
        );
      })}
      {actionable.length >= 2 ? (
        <Button
          size="sm"
          className="h-auto min-h-11 w-full whitespace-normal py-2 lg:h-auto lg:min-h-10"
          onClick={() => void approveAll()}
          disabled={busy !== null || isEditingAny}
        >
          {busy === 'all' ? tr('Đang lưu...') : batchLabel(actionable)}
        </Button>
      ) : null}
    </div>
  );
}

export function MiloChatWorkspace({ displayName }: MiloChatWorkspaceProps) {
  const welcomeMessage = (): ChatMessage => ({
    id: 'welcome',
    role: 'assistant',
    text: tr(
      'Chào {0}! Mình là Milo. Bạn cứ nhắn khoản thu/chi, báo cáo tài chính hay sự kiện bằng câu tự nhiên, mình sẽ đề xuất để bạn duyệt trước khi lưu.',
      displayName,
    ),
    mood: 'welcome',
  });
  const [messages, setMessages] = useState<ChatMessage[]>([welcomeMessage()]);
  const [input, setInput] = useState('');
  const [isSending, setIsSending] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [clock, setClock] = useState(() => Date.now());
  const [mood, setMood] = useState<MiloMood>('welcome');
  const [historyOpen, setHistoryOpen] = useState(false);
  const [memoryOpen, setMemoryOpen] = useState(false);
  const [conversations, setConversations] = useState<ConversationSummaryDto[]>([]);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [listening, setListening] = useState(false);
  const [voiceError, setVoiceError] = useState<string | null>(null);
  const recognitionRef = useRef<{ stop: () => void } | null>(null);
  const conversationIdRef = useRef<string | undefined>(
    sessionStorage.getItem(CONVERSATION_STORAGE_KEY) ?? undefined,
  );
  // A stored conversation is restored below; until then the first-run examples stay hidden.
  const [restoring, setRestoring] = useState(
    () => sessionStorage.getItem(CONVERSATION_STORAGE_KEY) !== null,
  );
  const listRef = useRef<HTMLDivElement>(null);
  /** The turn being streamed; aborting it also stops the work on the server. */
  const streamRef = useRef<AbortController | null>(null);
  const inputId = useId();
  const showExamples = !restoring && !messages.some((message) => message.role === 'user');

  useEffect(() => {
    const list = listRef.current;
    // Keep the first-run examples in view; follow the newest message once the chat has started.
    if (list && !showExamples) list.scrollTop = list.scrollHeight;
  }, [messages, statusMessage, showExamples]);

  // Keeps pending proposal badges accurate when a restored/earlier proposal's
  // 15-minute TTL passes while the page stays open.
  useEffect(() => {
    if (
      !messages.some((message) =>
        message.proposals?.some((proposal) => proposal.status === 'PENDING'),
      )
    ) {
      return;
    }
    const timer = window.setInterval(() => setClock(Date.now()), 30_000);
    return () => window.clearInterval(timer);
  }, [messages]);

  // Restores history + any still-open proposal from the DB after a page refresh,
  // instead of silently continuing a server-side conversation the UI has forgotten.
  useEffect(() => {
    const existingId = conversationIdRef.current;
    if (!existingId) return;
    let cancelled = false;
    void (async () => {
      try {
        const conversation = await apiRequest<ConversationDetailDto>(
          `/ai/conversations/${existingId}`,
        );
        if (cancelled) return;
        if (conversation.messages.length > 0) {
          const unlinked = new Map(
            conversation.proposals.map((proposal) => [proposal.proposalId, proposal]),
          );
          const restored: ChatMessage[] = conversation.messages.map((message) => {
            const ids = message.proposalIds?.length
              ? message.proposalIds
              : message.proposalId
                ? [message.proposalId]
                : [];
            const proposals = ids.flatMap((id) => {
              const proposal = unlinked.get(id);
              unlinked.delete(id);
              return proposal ? [proposal] : [];
            });
            return {
              id: message.id,
              role: message.role,
              text: message.content,
              mood: message.miloMood ?? undefined,
              ...(Array.isArray(message.uiPayloads) && message.uiPayloads.length > 0
                ? { uiPayloads: message.uiPayloads }
                : {}),
              ...(proposals.length > 0 ? { proposals } : {}),
            };
          });
          // Rows saved before messages recorded their proposal ids: keep them reachable
          // under the latest reply instead of dropping them.
          const lastAssistant = restored.map((message) => message.role).lastIndexOf('assistant');
          if (unlinked.size > 0 && lastAssistant >= 0) {
            const target = restored[lastAssistant]!;
            restored[lastAssistant] = {
              ...target,
              proposals: [...(target.proposals ?? []), ...unlinked.values()],
            };
          }
          setMessages(restored);
        }
      } catch {
        sessionStorage.removeItem(CONVERSATION_STORAGE_KEY);
        conversationIdRef.current = undefined;
      } finally {
        if (!cancelled) setRestoring(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => () => streamRef.current?.abort(), []);

  const stopStream = () => {
    streamRef.current?.abort();
    streamRef.current = null;
    setIsSending(false);
    setStatusMessage(null);
  };

  const send = async (text: string) => {
    const trimmed = text.trim();
    if (!trimmed || isSending) return;
    stopStream();
    const stream = new AbortController();
    streamRef.current = stream;
    setInput('');
    setVoiceError(null);
    setIsSending(true);
    setStatusMessage(null);
    setMessages((current) => [...current, { id: newId(), role: 'user', text: trimmed }]);

    const assistantId = newId();
    let assistantText = '';
    // Local, not React state: setMood() below hasn't committed by the time
    // text_delta arrives in the same synchronous event loop turn.
    let currentMood: MiloMood = 'thinking';
    let currentUiPayloads: UiPayload[] = [];
    let currentProposals: ProposalHistoryDto[] = [];

    const upsertAssistant = () => {
      setMessages((current) => {
        const next: ChatMessage = {
          id: assistantId,
          role: 'assistant',
          text: assistantText,
          mood: currentMood,
          ...(currentUiPayloads.length > 0 ? { uiPayloads: currentUiPayloads } : {}),
          ...(currentProposals.length > 0 ? { proposals: currentProposals } : {}),
        };
        return current.some((message) => message.id === assistantId)
          ? current.map((message) => (message.id === assistantId ? next : message))
          : [...current, next];
      });
    };

    try {
      await streamChat({
        conversationId: conversationIdRef.current,
        message: trimmed,
        signal: stream.signal,
        onEvent: (event) => {
          if (event.event === 'status') {
            setStatusMessage(event.data.message);
          } else if (event.event === 'milo_mood') {
            currentMood = event.data.mood;
            setMood(event.data.mood);
          } else if (event.event === 'text_delta') {
            assistantText = event.data.delta;
            upsertAssistant();
          } else if (event.event === 'ui_payload') {
            currentUiPayloads = [...currentUiPayloads, event.data];
            upsertAssistant();
          } else if (event.event === 'proposal') {
            currentProposals = [...currentProposals, { ...event.data, status: 'PENDING' }];
            upsertAssistant();
          } else if (event.event === 'error') {
            setMessages((current) => [
              ...current,
              { id: newId(), role: 'assistant', text: event.data.message, mood: 'sad' },
            ]);
          } else if (event.event === 'done') {
            conversationIdRef.current = event.data.conversationId;
            sessionStorage.setItem(CONVERSATION_STORAGE_KEY, event.data.conversationId);
          }
        },
      });
    } catch (error) {
      // Stopped on purpose: there is no failure to report.
      if (stream.signal.aborted) return;
      setMessages((current) => [
        ...current,
        {
          id: newId(),
          role: 'assistant',
          text: getApiErrorMessage(error, tr('Không thể kết nối Milo lúc này.')),
          mood: 'sad',
        },
      ]);
    } finally {
      // A newer turn may already own the loader.
      if (streamRef.current === stream) stopStream();
    }
  };

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    void send(input);
  };

  // Examples fill the composer (never send), so the user can fix the amount first.
  const pickExample = (example: string) => {
    setInput(example);
    document.getElementById(inputId)?.focus();
  };

  const resolveProposals: ResolveProposals = (statuses, note) => {
    setMessages((current) => [
      ...current.map((message) =>
        message.proposals?.some((proposal) => statuses.has(proposal.proposalId))
          ? {
              ...message,
              proposals: message.proposals.map((proposal) => ({
                ...proposal,
                status: statuses.get(proposal.proposalId) ?? proposal.status,
              })),
            }
          : message,
      ),
      { id: newId(), role: 'assistant', ...note },
    ]);
  };

  /** Maps a persisted conversation into chat messages (proposals + uiPayloads hydrated). */
  const toChatMessages = (conversation: ConversationDetailDto): ChatMessage[] => {
    const unlinked = new Map(
      conversation.proposals.map((proposal) => [proposal.proposalId, proposal]),
    );
    const restored: ChatMessage[] = conversation.messages.map((message) => {
      const ids = message.proposalIds?.length
        ? message.proposalIds
        : message.proposalId
          ? [message.proposalId]
          : [];
      const proposals = ids.flatMap((id) => {
        const proposal = unlinked.get(id);
        unlinked.delete(id);
        return proposal ? [proposal] : [];
      });
      return {
        id: message.id,
        role: message.role,
        text: message.content,
        mood: message.miloMood ?? undefined,
        ...(Array.isArray(message.uiPayloads) && message.uiPayloads.length > 0
          ? { uiPayloads: message.uiPayloads }
          : {}),
        ...(proposals.length > 0 ? { proposals } : {}),
      };
    });
    const lastAssistant = restored.map((message) => message.role).lastIndexOf('assistant');
    if (unlinked.size > 0 && lastAssistant >= 0) {
      const target = restored[lastAssistant]!;
      restored[lastAssistant] = {
        ...target,
        proposals: [...(target.proposals ?? []), ...unlinked.values()],
      };
    }
    return restored;
  };

  const loadConversations = async () => {
    setHistoryLoading(true);
    try {
      const list = await apiRequest<ConversationSummaryDto[]>('/ai/conversations');
      setConversations(list);
    } catch {
      setConversations([]);
    } finally {
      setHistoryLoading(false);
    }
  };

  const toggleHistory = () => {
    const next = !historyOpen;
    setHistoryOpen(next);
    if (next) void loadConversations();
  };

  const openConversation = async (id: string) => {
    setHistoryOpen(false);
    try {
      const conversation = await apiRequest<ConversationDetailDto>(`/ai/conversations/${id}`);
      stopStream();
      conversationIdRef.current = id;
      sessionStorage.setItem(CONVERSATION_STORAGE_KEY, id);
      const restored = toChatMessages(conversation);
      setMessages(restored.length > 0 ? restored : [welcomeMessage()]);
    } catch {
      // Conversation missing or not owned: leave the current chat untouched.
    }
  };

  const deleteConversation = async (id: string) => {
    try {
      await apiRequest<void>(`/ai/conversations/${id}`, { method: 'DELETE' });
      setConversations((current) => current.filter((conversation) => conversation.id !== id));
      if (conversationIdRef.current === id) startNewConversation();
    } catch {
      // Ignore: the list simply stays as-is.
    }
  };

  const startNewConversation = () => {
    stopStream();
    conversationIdRef.current = undefined;
    sessionStorage.removeItem(CONVERSATION_STORAGE_KEY);
    setMessages([welcomeMessage()]);
    setInput('');
    setHistoryOpen(false);
  };

  // Voice input via the Web Speech API (vi-VN, free, browser-native). Hidden when unsupported.
  const speechSupported =
    typeof window !== 'undefined' &&
    Boolean(
      (window as unknown as { SpeechRecognition?: unknown; webkitSpeechRecognition?: unknown })
        .SpeechRecognition ||
      (window as unknown as { webkitSpeechRecognition?: unknown }).webkitSpeechRecognition,
    );

  const toggleVoice = () => {
    if (!speechSupported) return;
    if (listening) {
      recognitionRef.current?.stop();
      setListening(false);
      return;
    }
    const w = window as unknown as {
      SpeechRecognition?: new () => SpeechRecognitionLike;
      webkitSpeechRecognition?: new () => SpeechRecognitionLike;
    };
    const Ctor = w.SpeechRecognition ?? w.webkitSpeechRecognition;
    if (!Ctor) return;
    const recognition = new Ctor();
    recognition.lang = 'vi-VN';
    recognition.interimResults = false;
    recognition.maxAlternatives = 1;
    recognition.onresult = (event) => {
      const transcript = event.results?.[0]?.[0]?.transcript ?? '';
      if (transcript) setInput(transcript.slice(0, MAX_MESSAGE_LENGTH));
    };
    recognition.onend = () => setListening(false);
    recognition.onerror = (event) => {
      setListening(false);
      setVoiceError(voiceErrorText(event.error));
    };
    recognitionRef.current = recognition;
    setVoiceError(null);
    setListening(true);
    recognition.start();
  };

  return (
    <div className="flex h-full min-h-0 flex-col rounded-card border border-border bg-card">
      {/* Below sm the three labels only fit on one line without their icons. */}
      <div className="relative flex shrink-0 flex-wrap items-center gap-1 border-b border-border px-2 py-1.5 sm:px-3 max-sm:[&>button>svg]:hidden max-sm:[&>button]:px-2.5 max-sm:[&>button]:text-[12.5px]">
        <Button
          type="button"
          size="sm"
          variant="ghost"
          onClick={startNewConversation}
          className="gap-1.5"
        >
          <Plus className="size-3.5" aria-hidden="true" />
          {tr('Cuộc trò chuyện mới')}
        </Button>
        <Button
          type="button"
          size="sm"
          variant="ghost"
          onClick={() => setMemoryOpen(true)}
          aria-haspopup="dialog"
          className="ml-auto gap-1.5"
        >
          <Bookmark className="size-3.5" aria-hidden="true" />
          {tr('Ghi nhớ')}
        </Button>
        <Button
          type="button"
          size="sm"
          variant="ghost"
          onClick={toggleHistory}
          aria-expanded={historyOpen}
          className="gap-1.5"
        >
          <History className="size-3.5" aria-hidden="true" />
          {tr('Lịch sử')}
        </Button>

        {historyOpen ? (
          <div className="enter-popover absolute right-2 top-full z-20 mt-1 w-[min(320px,calc(100%-1rem))] rounded-card border border-border bg-card p-2 shadow-popover">
            <p className="px-2 pb-1 pt-1 text-[12.5px] font-semibold text-navy-950">
              {tr('Cuộc trò chuyện đã lưu')}
            </p>
            {historyLoading ? (
              <p className="px-2 py-2 text-[12.5px] text-text-secondary">{tr('Đang tải…')}</p>
            ) : conversations.length === 0 ? (
              <p className="px-2 py-2 text-[12.5px] text-text-secondary">
                {tr('Chưa có cuộc trò chuyện nào được lưu.')}
              </p>
            ) : (
              <ul className="max-h-64 divide-y divide-border overflow-y-auto">
                {conversations.map((conversation) => (
                  <li key={conversation.id} className="flex items-center gap-1 py-0.5">
                    <button
                      type="button"
                      onClick={() => void openConversation(conversation.id)}
                      className="min-h-11 min-w-0 flex-1 rounded-control px-2 py-1 text-left text-[12.5px] text-navy-950 hover:bg-surface-hover"
                    >
                      <span className="block truncate font-medium">
                        {conversation.title?.trim() || tr('Chưa có nội dung')}
                      </span>
                      <span className="block text-[11px] tabular-nums text-text-tertiary">
                        {formatIsoDatesVi(conversation.updatedAt.slice(0, 10))}
                      </span>
                    </button>
                    <button
                      type="button"
                      aria-label={tr(
                        'Xoá cuộc trò chuyện {0}',
                        conversation.title?.trim() || '',
                      ).trim()}
                      onClick={() => void deleteConversation(conversation.id)}
                      className="flex size-11 shrink-0 items-center justify-center rounded-control text-text-tertiary hover:bg-danger-bg hover:text-danger-text lg:size-10"
                    >
                      <Trash2 className="size-4" aria-hidden="true" />
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        ) : null}
      </div>

      {memoryOpen ? <MemoryDialog onClose={() => setMemoryOpen(false)} /> : null}

      <AiPrivacyBanner />

      <div ref={listRef} className="min-h-0 flex-1 overflow-y-auto px-4 py-5">
        <div className="mx-auto max-w-[720px] space-y-5">
          {/* Only the newest message moves, so reopening a long conversation stays calm. */}
          {messages.map((message, index) =>
            message.role === 'assistant' ? (
              <div
                key={message.id}
                className={cn('space-y-2.5', index === messages.length - 1 && 'enter-message')}
              >
                {/* A small avatar beside plain text on the page: no bubble, no tail. */}
                <MiloMascot
                  mood={message.mood ?? mood}
                  size="sm"
                  still={index !== messages.length - 1}
                  speechBubble={formatIsoDatesVi(message.text)}
                  className="flex flex-nowrap items-start [&>[data-slot=milo-figure]]:size-9"
                  speechBubbleClassName="min-w-0 max-w-[600px] flex-1 border-0 bg-transparent px-0 py-2 text-[14px] font-normal [&>span]:hidden"
                />
                {message.uiPayloads && message.uiPayloads.length > 0 ? (
                  <div className={cn('max-w-[486px] space-y-2.5', MILO_COLUMN_CLASS)}>
                    {message.uiPayloads.map((payload, index) => (
                      <MiloUiPayload key={index} payload={payload} />
                    ))}
                  </div>
                ) : null}
                {message.proposals && message.proposals.length > 0 ? (
                  <div className={MILO_COLUMN_CLASS}>
                    <ProposalGroup
                      proposals={message.proposals}
                      now={clock}
                      onResolve={resolveProposals}
                    />
                  </div>
                ) : null}
                {message.transactionId ? (
                  <div className={MILO_COLUMN_CLASS}>
                    <Link
                      to={`/transactions/${message.transactionId}`}
                      className="inline-flex min-h-11 items-center text-[13px] font-semibold text-primary hover:underline lg:min-h-10"
                    >
                      {tr('Xem giao dịch')}
                    </Link>
                  </div>
                ) : null}
              </div>
            ) : (
              <p
                key={message.id}
                className={cn(
                  'ml-auto w-fit max-w-[85%] break-words rounded-inner bg-surface-track px-3.5 py-2 text-[14px] leading-5 text-navy-950 sm:max-w-[440px]',
                  index === messages.length - 1 && 'enter-message',
                )}
              >
                {message.text}
              </p>
            ),
          )}
          {showExamples ? <ExamplePrompts onPick={pickExample} /> : null}
          {isSending ? (
            <MiloLoader
              variant="chat"
              message={statusMessage ?? tr('Milo đang soạn câu trả lời...')}
            />
          ) : null}
        </div>
      </div>

      <div className="border-t border-border p-3">
        {/* One scrolling row, so the prompts don't take height from the conversation. */}
        <div
          role="group"
          aria-labelledby={`${inputId}-quick`}
          className="scrollbar-none -mx-1.5 mb-0.5 flex items-center gap-1.5 overflow-x-auto p-1.5"
        >
          <span
            id={`${inputId}-quick`}
            className="shrink-0 text-[12px] font-medium text-text-secondary"
          >
            {tr('Hỏi nhanh:')}
          </span>
          {SUGGESTIONS.map((suggestion) => (
            <button
              key={suggestion}
              type="button"
              onClick={() => void send(suggestion)}
              className="h-11 shrink-0 whitespace-nowrap rounded-control border border-border bg-card px-3 text-[12.5px] text-text-secondary transition-colors hover:bg-surface-hover hover:text-navy-950 lg:h-10 lg:px-2.5"
            >
              {suggestion}
            </button>
          ))}
        </div>
        {voiceError ? (
          <AlertBanner tone="warning" role="alert" className="mb-2">
            {voiceError}
          </AlertBanner>
        ) : null}
        <form onSubmit={handleSubmit} className="flex gap-2">
          <label htmlFor={inputId} className="sr-only">
            {tr('Nhắn với Milo')}
          </label>
          <Input
            id={inputId}
            value={input}
            onChange={(event) => setInput(event.target.value.slice(0, MAX_MESSAGE_LENGTH))}
            placeholder={tr('Nhắn với Milo, ví dụ: cà phê 30 nghìn')}
            disabled={isSending}
          />
          {speechSupported ? (
            <Button
              type="button"
              size="icon"
              variant={listening ? 'default' : 'outline'}
              onClick={toggleVoice}
              disabled={isSending}
              aria-label={listening ? tr('Dừng nhập giọng nói') : tr('Nhập bằng giọng nói')}
              aria-pressed={listening}
              className={cn(listening && 'mic-listening')}
            >
              <Mic aria-hidden="true" />
            </Button>
          ) : null}
          <Button
            type="submit"
            size="icon"
            disabled={isSending || !input.trim()}
            aria-label={tr('Gửi')}
          >
            <SendHorizontal aria-hidden="true" />
          </Button>
        </form>
      </div>
    </div>
  );
}
