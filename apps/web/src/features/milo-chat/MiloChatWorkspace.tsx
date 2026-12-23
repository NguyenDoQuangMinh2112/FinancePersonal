import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { SendHorizontal } from 'lucide-react';
import { Link } from 'react-router';
import { Bar, BarChart, CartesianGrid, Cell, Pie, PieChart, Tooltip, XAxis, YAxis } from 'recharts';
import { MiloLoader } from '@/components/milo/MiloLoader';
import { MiloMascot } from '@/components/milo/MiloMascot';
import type { MiloMood } from '@/components/milo/milo-images';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { MoneyInput } from '@/components/ui/money-input';
import { Select } from '@/components/ui/select';
import { FieldError } from '@/features/goals/components/FieldError';
import { TRANSACTION_INVALIDATION_PREFIXES } from '@/features/transactions/api';
import { apiRequest, getApiErrorMessage } from '@/lib/api-client';
import { cn } from '@/lib/utils';
import { streamChat } from './sse-client';
import { useProposalEditOptions } from './useProposalEditOptions';
import type {
  ActionProposalDto,
  ChartData,
  ChartDataPoint,
  ConversationDetailDto,
  ProposalStatus,
  SummaryCard,
  TransactionCreateType,
  UiPayload,
} from '@finmate/contracts';

export interface MiloChatWorkspaceProps {
  variant: 'page';
  displayName: string;
}

interface ChatProposalState {
  proposalId: string;
  status: ProposalStatus;
  expiresAt: string;
}

interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  mood?: MiloMood;
  uiPayloads?: UiPayload[];
  /** One per item: "ăn trưa 30k, nước 35k" proposes each expense separately. */
  proposals?: ChatProposalState[];
  /** Ledger entry created by an approved proposal, linked so the user can review it. */
  transactionId?: string;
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

/** Milo palette shared by the chat summary card and Recharts charts. */
const MILO_CHART_PALETTE = ['#72CDB1', '#A78BFA', '#F5A9C7', '#172541', '#FFF8EC'] as const;

const APPROVE_INVALIDATED_QUERIES: ReadonlyArray<ReadonlyArray<string>> = [
  ...TRANSACTION_INVALIDATION_PREFIXES,
  ['daily-budget-config'],
  ['categories'],
];

const BUDGET_STATUS_META: Record<
  'OK' | 'WARNING' | 'OVER',
  { label: string; color: string; badgeClassName: string }
> = {
  OK: {
    label: 'Ổn định',
    color: '#72CDB1',
    badgeClassName: 'border-[#72CDB1]/60 bg-[#72CDB1]/20 text-[#172541]',
  },
  WARNING: {
    label: 'Sắp chạm giới hạn',
    color: '#A78BFA',
    badgeClassName: 'border-[#A78BFA]/60 bg-[#A78BFA]/15 text-[#172541]',
  },
  OVER: {
    label: 'Vượt ngân sách',
    color: '#F5A9C7',
    badgeClassName: 'border-[#F5A9C7]/70 bg-[#F5A9C7]/25 text-[#172541]',
  },
};

const BADGE_TONES = {
  saved: 'border-[#72CDB1]/60 bg-[#72CDB1]/20 text-[#172541]',
  cancelled: 'border-[#A78BFA]/60 bg-[#A78BFA]/15 text-[#172541]',
  expired: 'border-[#F5A9C7]/70 bg-[#F5A9C7]/25 text-[#172541]',
} as const;

const vndFormatter = new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 0 });

function newId(): string {
  return crypto.randomUUID();
}

function formatWholeVnd(value: number): string {
  return `${vndFormatter.format(value)}đ`;
}

/** Formats a canonical money string (e.g. "500000.00") as whole Vietnamese VND. */
function formatMoney(value: string | null | undefined): string {
  if (value === null || value === undefined || value === '') return '0đ';
  const numeric = Number(value);
  if (!Number.isFinite(numeric)) return value;
  return formatWholeVnd(Math.round(numeric));
}

function formatDateVi(value: string): string {
  const [year, month, day] = value.split('-');
  if (!year || !month || !day) return value;
  return `${day}/${month}/${year}`;
}

function chartPointColor(point: ChartDataPoint, index: number): string {
  return point.color ?? MILO_CHART_PALETTE[index % MILO_CHART_PALETTE.length]!;
}

function proposalBadge(
  proposal: ChatProposalState,
  now: number,
): { label: string; tone: keyof typeof BADGE_TONES } | null {
  switch (proposal.status) {
    case 'APPROVED':
      return { label: 'Đã lưu', tone: 'saved' };
    case 'REJECTED':
      return { label: 'Đã huỷ', tone: 'cancelled' };
    case 'EXPIRED':
      return { label: 'Hết hạn', tone: 'expired' };
    case 'PENDING':
      return new Date(proposal.expiresAt).getTime() <= now
        ? { label: 'Hết hạn', tone: 'expired' }
        : null;
    case 'FAILED':
      return null;
  }
}

function SummaryStat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-[10px] bg-white/70 px-2 py-1">
      <p className="text-[10px] font-medium text-[#172541]/60">{label}</p>
      <p className="font-semibold tabular-nums text-[#172541]">{value}</p>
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
  const dateRangeText = `${formatDateVi(card.fromDate)} – ${formatDateVi(card.toDate)}`;
  const titleHasDateRange = card.title.includes(dateRangeText);

  return (
    <div className="rounded-[16px] border border-[#72CDB1]/40 bg-[#FFF8EC] p-3.5 text-[12px] text-[#172541] shadow-[0_6px_18px_rgba(23,37,65,0.08)]">
      <div className="flex flex-wrap items-baseline justify-between gap-x-2 gap-y-0.5">
        <p className="text-[12.5px] font-bold">{card.title}</p>
        {!titleHasDateRange ? (
          <p className="shrink-0 text-[10.5px] font-medium tabular-nums text-[#172541]/60">
            {dateRangeText}
          </p>
        ) : null}
      </div>

      {hasStats ? (
        <div className="mt-2 grid grid-cols-2 gap-1.5 text-[11.5px]">
          {card.totalExpense !== undefined ? (
            <SummaryStat label="Chi tiêu" value={formatMoney(card.totalExpense)} />
          ) : null}
          {card.totalIncome !== undefined ? (
            <SummaryStat label="Thu nhập" value={formatMoney(card.totalIncome)} />
          ) : null}
          {card.net !== undefined ? (
            <SummaryStat label="Chênh lệch" value={formatMoney(card.net)} />
          ) : null}
          {card.transactionCount !== undefined ? (
            <SummaryStat label="Giao dịch" value={String(card.transactionCount)} />
          ) : null}
        </div>
      ) : null}

      {progress && statusMeta ? (
        <div className="mt-2.5">
          <div className="flex items-center justify-between gap-2 text-[11px] font-medium">
            <span>
              Đã dùng {formatMoney(progress.actual)} / {formatMoney(progress.planned)}
            </span>
            <span className="shrink-0 font-semibold tabular-nums">
              {progress.utilizationPercent ? `${progress.utilizationPercent}%` : '—'}
            </span>
          </div>
          <div className="mt-1 h-2 overflow-hidden rounded-full bg-[#172541]/10">
            <div
              className="h-full rounded-full"
              style={{ width: `${barWidth}%`, backgroundColor: statusMeta.color }}
            />
          </div>
          <div className="mt-1 flex flex-wrap items-center justify-between gap-1 text-[11px] text-[#172541]/70">
            <span>Còn lại {formatMoney(progress.remaining)}</span>
            <span
              className={cn(
                'rounded-pill border px-2 py-0.5 text-[10px] font-semibold',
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
      <figure className="rounded-[16px] border border-[#72CDB1]/40 bg-white/85 p-3">
        <figcaption className="text-[11.5px] font-semibold text-[#172541]">
          {chart.title}
        </figcaption>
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
                className="flex items-start gap-2 text-[11px] leading-snug text-[#172541]"
              >
                <span
                  className="mt-[5px] size-2 shrink-0 rounded-full"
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
  const [primaryLabel, secondaryLabel] = chart.seriesLabels ?? ['Giá trị', 'So sánh'];

  return (
    <figure className="rounded-[16px] border border-[#72CDB1]/40 bg-white/85 p-3">
      <figcaption className="text-[11.5px] font-semibold text-[#172541]">{chart.title}</figcaption>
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
          <CartesianGrid
            vertical={false}
            stroke="#172541"
            strokeOpacity={0.1}
            strokeDasharray="3 5"
          />
          <XAxis
            dataKey="label"
            axisLine={false}
            tickLine={false}
            interval={0}
            tick={{ fill: '#172541', fontSize: 10.5 }}
          />
          <YAxis hide />
          <Tooltip
            formatter={(value) => formatWholeVnd(Number(value))}
            labelStyle={{ color: '#172541', fontSize: 11, fontWeight: 600 }}
            contentStyle={{
              borderRadius: 12,
              border: '1px solid rgba(114, 205, 177, 0.5)',
              background: '#FFF8EC',
              fontSize: 11,
              color: '#172541',
            }}
          />
          <Bar
            dataKey="value"
            name={primaryLabel}
            fill="#72CDB1"
            radius={[4, 4, 0, 0]}
            maxBarSize={26}
            isAnimationActive={false}
          />
          {hasSecondary ? (
            <Bar
              dataKey="secondaryValue"
              name={secondaryLabel}
              fill="#A78BFA"
              radius={[4, 4, 0, 0]}
              maxBarSize={26}
              isAnimationActive={false}
            />
          ) : null}
        </BarChart>
      </div>
      {hasSecondary ? (
        <div className="mt-1 flex flex-wrap items-center gap-3 text-[10.5px] text-[#172541]/75">
          <ChartLegendDot color="#72CDB1" label={primaryLabel} />
          <ChartLegendDot color="#A78BFA" label={secondaryLabel} />
        </div>
      ) : null}
    </figure>
  );
}

function MiloUiPayload({ payload }: { payload: UiPayload }) {
  if (!payload.summary_card && !payload.chart_data) return null;
  return (
    <div className="mt-1 space-y-2">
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
}

function ApprovalCard({
  proposal,
  onResolved,
}: {
  proposal: ActionProposalDto;
  onResolved: (outcome: 'approved' | 'rejected', message?: string, transactionId?: string) => void;
}) {
  const [busy, setBusy] = useState<'approve' | 'reject' | null>(null);
  // Synchronous guard: setBusy()'s re-render hasn't committed yet when a second
  // click fires in the same tick, so `disabled` alone can't be trusted to block it.
  const busyRef = useRef(false);
  const queryClient = useQueryClient();
  const payload = proposal.payload as ProposalPayloadFields;
  const kind: TransactionCreateType = payload.type === 'INCOME' ? 'INCOME' : 'EXPENSE';

  const [isEditing, setIsEditing] = useState(false);
  const [amountDigits, setAmountDigits] = useState(() => payload.amount?.split('.')[0] ?? '');
  const [description, setDescription] = useState(payload.description ?? '');
  const [transactionDate, setTransactionDate] = useState(payload.transactionDate ?? '');
  const [accountId, setAccountId] = useState(payload.accountId ?? '');
  const [categoryId, setCategoryId] = useState(payload.categoryId ?? '');
  const [editError, setEditError] = useState<string | null>(null);
  const {
    accounts,
    categories,
    isLoading: optionsLoading,
  } = useProposalEditOptions(kind, isEditing);

  const respond = async (action: 'approve' | 'reject') => {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(action);
    setEditError(null);
    try {
      const body =
        action === 'approve' && isEditing
          ? {
              payload: {
                amount: amountDigits,
                description,
                transactionDate,
                accountId,
                categoryId,
              },
            }
          : undefined;
      const result = await apiRequest<{ transaction?: { id?: string } } | undefined>(
        `/ai/proposals/${proposal.proposalId}/${action}`,
        { method: 'POST', body },
      );
      if (action === 'approve') {
        for (const queryKey of APPROVE_INVALIDATED_QUERIES) {
          void queryClient.invalidateQueries({ queryKey });
        }
      }
      onResolved(
        action === 'approve' ? 'approved' : 'rejected',
        undefined,
        result?.transaction?.id,
      );
    } catch (error) {
      const message = getApiErrorMessage(error);
      if (action === 'approve' && isEditing) {
        setEditError(message);
      } else {
        onResolved(action === 'approve' ? 'approved' : 'rejected', message);
      }
    } finally {
      busyRef.current = false;
      setBusy(null);
    }
  };

  return (
    <div className="mt-2 max-w-[420px] rounded-card border border-border bg-card p-3.5 shadow-card">
      <p className="text-[12.5px] font-semibold text-navy-950">{proposal.summaryVi}</p>
      {!isEditing && payload.amount ? (
        <p className="mt-1 text-[12px] text-text-secondary">
          {payload.description} · {payload.transactionDate}
        </p>
      ) : null}

      {isEditing ? (
        <div className="mt-3 space-y-2.5">
          <div className="space-y-1">
            <Label htmlFor={`${proposal.proposalId}-amount`}>Số tiền</Label>
            <MoneyInput
              id={`${proposal.proposalId}-amount`}
              value={amountDigits}
              onValueChange={setAmountDigits}
            />
          </div>
          <div className="space-y-1">
            <Label htmlFor={`${proposal.proposalId}-date`}>Ngày</Label>
            <Input
              id={`${proposal.proposalId}-date`}
              type="date"
              value={transactionDate}
              onChange={(event) => setTransactionDate(event.target.value)}
            />
          </div>
          <div className="space-y-1">
            <Label htmlFor={`${proposal.proposalId}-desc`}>Ghi chú</Label>
            <Input
              id={`${proposal.proposalId}-desc`}
              value={description}
              onChange={(event) => setDescription(event.target.value)}
            />
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div className="space-y-1">
              <Label htmlFor={`${proposal.proposalId}-account`}>Tài khoản</Label>
              <Select
                id={`${proposal.proposalId}-account`}
                value={accountId}
                disabled={optionsLoading || accounts.length === 0}
                onChange={(event) => setAccountId(event.target.value)}
              >
                {accounts.length === 0 ? <option value="">Đang tải…</option> : null}
                {accounts.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </Select>
            </div>
            <div className="space-y-1">
              <Label htmlFor={`${proposal.proposalId}-category`}>Danh mục</Label>
              <Select
                id={`${proposal.proposalId}-category`}
                value={categoryId}
                disabled={optionsLoading || categories.length === 0}
                onChange={(event) => setCategoryId(event.target.value)}
              >
                {categories.length === 0 ? <option value="">Đang tải…</option> : null}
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
        </div>
      ) : null}

      <div className="mt-3 flex items-center gap-2">
        <Button size="sm" onClick={() => respond('approve')} disabled={busy !== null}>
          {busy === 'approve' ? 'Đang lưu...' : 'Lưu'}
        </Button>
        <Button
          size="sm"
          variant="outline"
          onClick={() => respond('reject')}
          disabled={busy !== null}
        >
          {busy === 'reject' ? 'Đang hủy...' : 'Hủy'}
        </Button>
        <button
          type="button"
          className="ml-auto text-[11.5px] font-medium text-primary hover:underline disabled:opacity-50"
          onClick={() => setIsEditing((value) => !value)}
          disabled={busy !== null}
        >
          {isEditing ? 'Thu gọn' : 'Chỉnh sửa'}
        </button>
      </div>
    </div>
  );
}

export function MiloChatWorkspace({ displayName }: MiloChatWorkspaceProps) {
  const [messages, setMessages] = useState<ChatMessage[]>([
    {
      id: 'welcome',
      role: 'assistant',
      text: `Chào ${displayName}! Mình là Milo. Bạn cứ nhắn khoản thu/chi bằng câu tự nhiên, mình sẽ đề xuất để bạn duyệt trước khi lưu.`,
      mood: 'welcome',
    },
  ]);
  const [pendingProposals, setPendingProposals] = useState<ActionProposalDto[]>([]);
  const [input, setInput] = useState('');
  const [isSending, setIsSending] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [clock, setClock] = useState(() => Date.now());
  const [mood, setMood] = useState<MiloMood>('welcome');
  const conversationIdRef = useRef<string | undefined>(
    sessionStorage.getItem(CONVERSATION_STORAGE_KEY) ?? undefined,
  );
  const listRef = useRef<HTMLDivElement>(null);
  const inputId = useId();

  useEffect(() => {
    const list = listRef.current;
    if (list) list.scrollTop = list.scrollHeight;
  }, [messages, pendingProposals, statusMessage]);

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
          const proposalsById = new Map(
            conversation.proposals.map((proposal) => [proposal.proposalId, proposal]),
          );
          setMessages(
            conversation.messages.map((message) => {
              const ids = message.proposalIds?.length
                ? message.proposalIds
                : message.proposalId
                  ? [message.proposalId]
                  : [];
              const proposals = ids.flatMap((id) => {
                const proposal = proposalsById.get(id);
                return proposal
                  ? [
                      {
                        proposalId: proposal.proposalId,
                        status: proposal.status,
                        expiresAt: proposal.expiresAt,
                      },
                    ]
                  : [];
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
            }),
          );
        }
        setPendingProposals(
          conversation.proposals.filter(
            (proposal) =>
              proposal.status === 'PENDING' && new Date(proposal.expiresAt) > new Date(),
          ),
        );
      } catch {
        sessionStorage.removeItem(CONVERSATION_STORAGE_KEY);
        conversationIdRef.current = undefined;
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const send = async (text: string) => {
    const trimmed = text.trim();
    if (!trimmed || isSending) return;
    setInput('');
    setIsSending(true);
    setPendingProposals([]);
    setStatusMessage(null);
    setMessages((current) => [...current, { id: newId(), role: 'user', text: trimmed }]);

    const assistantId = newId();
    let assistantText = '';
    // Local, not React state: setMood() below hasn't committed by the time
    // text_delta arrives in the same synchronous event loop turn.
    let currentMood: MiloMood = 'thinking';
    let currentUiPayloads: UiPayload[] = [];
    let currentProposals: ChatProposalState[] = [];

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
            const proposal = event.data;
            setPendingProposals((current) => [...current, proposal]);
            currentProposals = [
              ...currentProposals,
              { proposalId: proposal.proposalId, status: 'PENDING', expiresAt: proposal.expiresAt },
            ];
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
      setMessages((current) => [
        ...current,
        {
          id: newId(),
          role: 'assistant',
          text: getApiErrorMessage(error, 'Không thể kết nối Milo lúc này.'),
          mood: 'sad',
        },
      ]);
    } finally {
      setIsSending(false);
      setStatusMessage(null);
    }
  };

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    void send(input);
  };

  const handleProposalResolved = (
    resolved: ActionProposalDto,
    outcome: 'approved' | 'rejected',
    errorMessage?: string,
    transactionId?: string,
  ) => {
    const proposalId = resolved.proposalId;
    const locallyExpired = new Date(resolved.expiresAt).getTime() <= Date.now();
    const resolvedStatus: ProposalStatus | null = errorMessage
      ? locallyExpired || /expired|hết hạn/i.test(errorMessage)
        ? 'EXPIRED'
        : null
      : outcome === 'approved'
        ? 'APPROVED'
        : 'REJECTED';
    if (resolvedStatus) {
      setMessages((current) =>
        current.map((message) =>
          message.proposals?.some((proposal) => proposal.proposalId === proposalId)
            ? {
                ...message,
                proposals: message.proposals.map((proposal) =>
                  proposal.proposalId === proposalId
                    ? { ...proposal, status: resolvedStatus }
                    : proposal,
                ),
              }
            : message,
        ),
      );
    }
    setPendingProposals((current) =>
      current.filter((proposal) => proposal.proposalId !== proposalId),
    );
    setMessages((current) => [
      ...current,
      {
        id: newId(),
        role: 'assistant',
        text:
          errorMessage ??
          (outcome === 'approved' ? 'Đã lưu vào sổ giao dịch!' : 'Đã hủy đề xuất này.'),
        mood: errorMessage ? 'sad' : outcome === 'approved' ? 'celebration' : 'thinking',
        ...(transactionId && !errorMessage ? { transactionId } : {}),
      },
    ]);
  };

  return (
    <div className="flex h-full min-h-0 flex-col rounded-card border border-border bg-[#fafbff] shadow-card">
      <div ref={listRef} className="min-h-0 flex-1 space-y-3 overflow-y-auto p-4">
        {messages.map((message) => {
          const badges = (message.proposals ?? []).flatMap((proposal) => {
            const badge = proposalBadge(proposal, clock);
            return badge ? [{ ...badge, key: proposal.proposalId }] : [];
          });
          return (
            <div
              key={message.id}
              className={cn('flex', message.role === 'user' ? 'justify-end' : 'justify-start')}
            >
              {message.role === 'assistant' ? (
                <div className="flex min-w-0 max-w-full flex-col gap-1.5">
                  <MiloMascot
                    mood={message.mood ?? mood}
                    size="sm"
                    speechBubble={message.text}
                    speechBubbleClassName="max-w-[min(78vw,420px)]"
                  />
                  {message.uiPayloads && message.uiPayloads.length > 0 ? (
                    <div className="w-full max-w-[440px] space-y-2 pl-0 sm:pl-[74px]">
                      {message.uiPayloads.map((payload, index) => (
                        <MiloUiPayload key={index} payload={payload} />
                      ))}
                    </div>
                  ) : null}
                  {badges.length > 0 ? (
                    <div className="ml-0 flex flex-wrap gap-1 sm:ml-[74px]">
                      {badges.map((badge) => (
                        <span
                          key={badge.key}
                          className={cn(
                            'inline-flex w-fit items-center rounded-pill border px-2 py-0.5 text-[10.5px] font-semibold',
                            BADGE_TONES[badge.tone],
                          )}
                        >
                          {badge.label}
                        </span>
                      ))}
                    </div>
                  ) : null}
                  {message.transactionId ? (
                    <Link
                      to={`/transactions/${message.transactionId}`}
                      className="ml-0 w-fit text-[12px] font-semibold text-primary hover:underline sm:ml-[74px]"
                    >
                      Xem giao dịch
                    </Link>
                  ) : null}
                </div>
              ) : (
                <p className="max-w-[320px] rounded-[18px] bg-primary px-3.5 py-2.5 text-[12.5px] font-medium leading-5 text-primary-foreground">
                  {message.text}
                </p>
              )}
            </div>
          );
        })}
        {pendingProposals.map((proposal) => (
          <ApprovalCard
            key={proposal.proposalId}
            proposal={proposal}
            onResolved={(outcome, errorMessage, transactionId) =>
              handleProposalResolved(proposal, outcome, errorMessage, transactionId)
            }
          />
        ))}
        {isSending && pendingProposals.length === 0 ? (
          <MiloLoader variant="chat" message={statusMessage ?? 'Milo đang soạn câu trả lời...'} />
        ) : null}
      </div>

      <div className="border-t border-border p-3">
        <div className="mb-2 flex flex-wrap gap-1.5">
          {SUGGESTIONS.map((suggestion) => (
            <button
              key={suggestion}
              type="button"
              onClick={() => void send(suggestion)}
              className="rounded-pill border border-border bg-card px-2.5 py-1 text-[11.5px] text-text-secondary hover:bg-surface-hover"
            >
              {suggestion}
            </button>
          ))}
        </div>
        <form onSubmit={handleSubmit} className="flex gap-2">
          <label htmlFor={inputId} className="sr-only">
            Nhắn với Milo
          </label>
          <Input
            id={inputId}
            value={input}
            onChange={(event) => setInput(event.target.value.slice(0, MAX_MESSAGE_LENGTH))}
            placeholder="Nhắn với Milo, ví dụ: cà phê 30 nghìn"
            disabled={isSending}
          />
          <Button type="submit" size="icon" disabled={isSending || !input.trim()} aria-label="Gửi">
            <SendHorizontal />
          </Button>
        </form>
      </div>
    </div>
  );
}
