import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { SendHorizontal } from 'lucide-react';
import { MiloLoader } from '@/components/milo/MiloLoader';
import { MiloMascot } from '@/components/milo/MiloMascot';
import type { MiloMood } from '@/components/milo/milo-images';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { MoneyInput } from '@/components/ui/money-input';
import { Select } from '@/components/ui/select';
import { FieldError } from '@/features/goals/components/FieldError';
import { apiRequest, getApiErrorMessage } from '@/lib/api-client';
import { cn } from '@/lib/utils';
import { streamChat } from './sse-client';
import { useProposalEditOptions } from './useProposalEditOptions';
import type {
  ActionProposalDto,
  ConversationDetailDto,
  TransactionCreateType,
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
}

const CONVERSATION_STORAGE_KEY = 'finmate.milo-chat.conversationId';
const MAX_MESSAGE_LENGTH = 2000;

const SUGGESTIONS = [
  'Hôm qua ăn lẩu hết 450k',
  'Cà phê 30 nghìn',
  'Đổ xăng 50k',
  'Nhận lương 15 triệu',
] as const;

function newId(): string {
  return crypto.randomUUID();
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
  onResolved: (outcome: 'approved' | 'rejected', message?: string) => void;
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
      await apiRequest(`/ai/proposals/${proposal.proposalId}/${action}`, { method: 'POST', body });
      if (action === 'approve') {
        void queryClient.invalidateQueries({ queryKey: ['accounts'] });
        void queryClient.invalidateQueries({ queryKey: ['dashboard'] });
      }
      onResolved(action === 'approve' ? 'approved' : 'rejected');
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
  const [pendingProposal, setPendingProposal] = useState<ActionProposalDto | null>(null);
  const [input, setInput] = useState('');
  const [isSending, setIsSending] = useState(false);
  const [mood, setMood] = useState<MiloMood>('welcome');
  const conversationIdRef = useRef<string | undefined>(
    sessionStorage.getItem(CONVERSATION_STORAGE_KEY) ?? undefined,
  );
  const listRef = useRef<HTMLDivElement>(null);
  const inputId = useId();

  useEffect(() => {
    const list = listRef.current;
    if (list) list.scrollTop = list.scrollHeight;
  }, [messages, pendingProposal]);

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
          setMessages(
            conversation.messages.map((message) => ({
              id: message.id,
              role: message.role,
              text: message.content,
              mood: message.miloMood ?? undefined,
            })),
          );
        }
        const pending = conversation.proposals.find(
          (proposal) => proposal.status === 'PENDING' && new Date(proposal.expiresAt) > new Date(),
        );
        if (pending) setPendingProposal(pending);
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
    setPendingProposal(null);
    setMessages((current) => [...current, { id: newId(), role: 'user', text: trimmed }]);

    const assistantId = newId();
    let assistantText = '';
    // Local, not React state: setMood() below hasn't committed by the time
    // text_delta arrives in the same synchronous event loop turn.
    let currentMood: MiloMood = 'thinking';

    try {
      await streamChat({
        conversationId: conversationIdRef.current,
        message: trimmed,
        onEvent: (event) => {
          if (event.event === 'milo_mood') {
            currentMood = event.data.mood;
            setMood(event.data.mood);
          } else if (event.event === 'text_delta') {
            assistantText = event.data.delta;
            setMessages((current) => {
              const withoutAssistant = current.filter((message) => message.id !== assistantId);
              return [
                ...withoutAssistant,
                { id: assistantId, role: 'assistant', text: assistantText, mood: currentMood },
              ];
            });
          } else if (event.event === 'proposal') {
            setPendingProposal(event.data);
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
    }
  };

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    void send(input);
  };

  const handleProposalResolved = (outcome: 'approved' | 'rejected', errorMessage?: string) => {
    setPendingProposal(null);
    setMessages((current) => [
      ...current,
      {
        id: newId(),
        role: 'assistant',
        text:
          errorMessage ??
          (outcome === 'approved' ? 'Đã lưu vào sổ giao dịch!' : 'Đã hủy đề xuất này.'),
        mood: errorMessage ? 'sad' : outcome === 'approved' ? 'celebration' : 'thinking',
      },
    ]);
  };

  return (
    <div className="flex h-full min-h-0 flex-col rounded-card border border-border bg-[#fafbff] shadow-card">
      <div ref={listRef} className="min-h-0 flex-1 space-y-3 overflow-y-auto p-4">
        {messages.map((message) => (
          <div
            key={message.id}
            className={cn('flex', message.role === 'user' ? 'justify-end' : 'justify-start')}
          >
            {message.role === 'assistant' ? (
              <MiloMascot mood={message.mood ?? mood} size="sm" speechBubble={message.text} />
            ) : (
              <p className="max-w-[320px] rounded-[18px] bg-primary px-3.5 py-2.5 text-[12.5px] font-medium leading-5 text-primary-foreground">
                {message.text}
              </p>
            )}
          </div>
        ))}
        {pendingProposal ? (
          <ApprovalCard proposal={pendingProposal} onResolved={handleProposalResolved} />
        ) : null}
        {isSending && !pendingProposal ? (
          <MiloLoader variant="chat" message="Milo đang soạn câu trả lời..." />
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
