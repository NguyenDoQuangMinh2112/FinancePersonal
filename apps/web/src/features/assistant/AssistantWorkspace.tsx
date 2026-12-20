import {
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
  type FormEvent,
  type KeyboardEvent,
} from 'react';
import { Info, Mic, SendHorizontal, ShieldCheck, Sparkles, Square, X } from 'lucide-react';
import { BrandMark } from '@/components/brand/BrandMark';
import { useAuth } from '@/features/auth/auth-context';
import { formatVnd } from '@/features/dashboard/format';
import { cn } from '@/lib/utils';
import { makeId, MAX_CAPTURE_LENGTH, parseCapture } from './capture-parser';
import {
  appendPreviewTransactions,
  createHistoryEntry,
  loadAssistantState,
  saveAssistantState,
} from './assistant-storage';
import { DraftReviewCard } from './DraftReviewCard';
import { useVoiceInput, VOICE_UNSUPPORTED_MESSAGE } from './speech';
import {
  ACCOUNT_OPTIONS,
  categoriesForKind,
  defaultCategoryId,
  type ActiveDraft,
  type AssistantState,
  type CaptureInputType,
  type ChatMessage,
  type DraftItem,
  type DraftType,
} from './types';

export interface AssistantWorkspaceProps {
  variant: 'panel' | 'page';
  displayName: string;
  onClose?: () => void;
  /** When true (voice dock action), start browser voice capture on mount. */
  autoStartVoice?: boolean;
}

const SUGGESTIONS = [
  { label: 'Cà phê 30 nghìn', value: 'cà phê 30 nghìn' },
  { label: 'Ăn phở 45k', value: 'ăn phở 45k' },
  { label: 'Grab 52k', value: 'grab 52k' },
  { label: 'Nhận lương 15 triệu', value: 'nhận lương 15 triệu' },
] as const;

const QUESTION_HINT =
  'Bản xem trước hiện hỗ trợ ghi khoản chi/thu bằng câu tự nhiên hoặc giọng nói. Phân tích số liệu sẽ khả dụng khi Trợ lý AI được kết nối dữ liệu thật. Bạn thử nhập: “cà phê 30 nghìn”.';

function validateDraftItems(items: ReadonlyArray<DraftItem>): string | null {
  if (items.length === 0) {
    return 'Không còn khoản nào để ghi. Hãy hủy bản nháp và thử báo cáo lại.';
  }
  for (const [index, item] of items.entries()) {
    const number = index + 1;
    if (!item.description.trim()) {
      return `Khoản ${number}: hãy nhập diễn giải.`;
    }
    if (!Number.isFinite(item.amount) || item.amount <= 0) {
      return `Khoản ${number}: số tiền phải lớn hơn 0.`;
    }
    if (!categoriesForKind(item.type).some((category) => category.id === item.categoryId)) {
      return `Khoản ${number}: danh mục không khớp loại thu/chi.`;
    }
    if (!ACCOUNT_OPTIONS.some((account) => account.id === item.accountId)) {
      return `Khoản ${number}: hãy chọn tài khoản hợp lệ.`;
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(item.transactionDate)) {
      return `Khoản ${number}: ngày không hợp lệ.`;
    }
  }
  return null;
}

function MessageBubble({ message }: { message: ChatMessage }) {
  if (message.role === 'assistant') {
    return (
      <div className="flex items-start gap-2.5">
        <span
          aria-hidden="true"
          className="mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-full bg-[linear-gradient(135deg,#a78bfa_0%,#4f7df3_100%)] text-white shadow-[0_4px_12px_rgba(79,125,243,0.26)]"
        >
          <Sparkles className="size-3.5" />
        </span>
        <p className="max-w-[86%] whitespace-pre-line rounded-[16px] rounded-tl-[5px] border border-border bg-white px-3.5 py-2.5 text-[13px] leading-5 text-navy-950 shadow-card">
          {message.text}
        </p>
      </div>
    );
  }

  return (
    <div className="flex justify-end">
      <p className="max-w-[86%] whitespace-pre-line rounded-[16px] rounded-br-[5px] bg-navy-950 px-3.5 py-2.5 text-[13px] leading-5 text-white shadow-card">
        {message.text}
      </p>
    </div>
  );
}

/**
 * FinMate Assistant preview workspace shared by the global quick launcher
 * panel and the `/assistant` page. Text or browser voice input becomes
 * editable draft items; preview ledger storage is touched only on explicit
 * confirmation, and voice never uploads audio anywhere.
 */
export function AssistantWorkspace({
  variant,
  displayName,
  onClose,
  autoStartVoice = false,
}: AssistantWorkspaceProps) {
  const { user } = useAuth();
  const userId = user?.id ?? 'preview-guest';
  const baseId = useId().replace(/:/g, '');
  const composerId = `assistant-composer-${baseId}`;
  const noteId = `assistant-voice-note-${baseId}`;

  const [state, setState] = useState<AssistantState>(() => loadAssistantState(userId, displayName));
  const { messages, draft } = state;
  const [input, setInput] = useState('');
  const [draftError, setDraftError] = useState<string | null>(null);
  const inputSourceRef = useRef<CaptureInputType>('TEXT');
  const composerRef = useRef<HTMLTextAreaElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const hadDraftRef = useRef(false);
  const autoStartHandledRef = useRef(false);

  const handleTranscript = useCallback((text: string) => {
    setInput(text);
    inputSourceRef.current = 'VOICE';
  }, []);

  const voice = useVoiceInput({ onTranscript: handleTranscript });
  const {
    supported: voiceSupported,
    listening: voiceListening,
    interim: voiceInterim,
    error: voiceError,
    start: startVoice,
    stop: stopVoice,
    clearError: clearVoiceError,
  } = voice;

  const voiceNotice = voiceError ?? (!voiceSupported ? VOICE_UNSUPPORTED_MESSAGE : null);

  useEffect(() => {
    saveAssistantState(userId, state);
  }, [state, userId]);

  useEffect(() => {
    const element = scrollRef.current;
    if (element) element.scrollTop = element.scrollHeight;
  }, [messages, draft, voiceListening, voiceInterim]);

  useEffect(() => {
    if (hadDraftRef.current && !draft) {
      composerRef.current?.focus();
    }
    hadDraftRef.current = Boolean(draft);
  }, [draft]);

  useEffect(() => {
    if (autoStartHandledRef.current) return;
    autoStartHandledRef.current = true;

    if (autoStartVoice) {
      const started = startVoice('');
      if (!started) composerRef.current?.focus();
    } else if (variant === 'panel') {
      composerRef.current?.focus();
    }
  }, [autoStartVoice, startVoice, variant]);

  useEffect(() => {
    if (!onClose) return;
    function handleKeyDown(event: globalThis.KeyboardEvent) {
      if (event.key === 'Escape') onClose?.();
    }
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [onClose]);

  const submitMessage = (rawInput?: string) => {
    const composed = rawInput ?? input;
    const text = composed.replace(/\s+/g, ' ').trim();
    if (!text || draft) return;

    const source: CaptureInputType = rawInput !== undefined ? 'TEXT' : inputSourceRef.current;
    const now = new Date();
    const userMessage: ChatMessage = {
      id: makeId('msg'),
      role: 'user',
      text,
      createdAt: now.toISOString(),
    };
    const parsed = parseCapture(text, { now });

    setDraftError(null);
    setInput('');
    inputSourceRef.current = 'TEXT';

    if (parsed.drafts.length > 0) {
      const total = parsed.drafts.reduce((sum, item) => sum + item.amount, 0);
      const activeDraft: ActiveDraft = {
        id: makeId('cap'),
        createdAt: now.toISOString(),
        inputType: source,
        rawText: text,
        items: parsed.drafts,
      };
      const truncationNote = parsed.warnings.length > 0 ? ` ${parsed.warnings.join(' ')}` : '';
      const assistantMessage: ChatMessage = {
        id: makeId('msg'),
        role: 'assistant',
        text: `Mình đã tách được ${parsed.drafts.length} khoản (tổng ${formatVnd(total)}) từ ${source === 'VOICE' ? 'giọng nói' : 'tin nhắn'} của bạn. Bạn kiểm tra lại và bấm “Xác nhận ghi sổ” nhé — chưa có gì được ghi trước khi bạn xác nhận.${truncationNote}`,
        createdAt: new Date().toISOString(),
      };
      setState((current) => ({
        ...current,
        messages: [...current.messages, userMessage, assistantMessage],
        draft: activeDraft,
      }));
      return;
    }

    const lookedLikeQuestion =
      /[?]|bao nhieu|bao nhiêu|the nao|thế nào|tu van|tư vấn|phan tich|phân tích|goi y|gợi ý|tong chi|tổng chi|chi tieu thang|chi tiêu tháng|giup gi|giúp gì/i.test(
        text,
      );
    const assistantMessage: ChatMessage = {
      id: makeId('msg'),
      role: 'assistant',
      text: lookedLikeQuestion
        ? QUESTION_HINT
        : (parsed.clarifyingMessage ?? 'Mình chưa hiểu khoản nào. Bạn thử nhập lại nhé.'),
      createdAt: new Date().toISOString(),
    };
    setState((current) => ({
      ...current,
      messages: [...current.messages, userMessage, assistantMessage],
    }));
    composerRef.current?.focus();
  };

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    submitMessage();
  };

  const handleComposerKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
      event.preventDefault();
      submitMessage();
    }
  };

  const applySuggestion = (value: string) => {
    if (draft) return;
    setInput(value);
    inputSourceRef.current = 'TEXT';
    clearVoiceError();
    composerRef.current?.focus();
  };

  const toggleVoice = () => {
    if (draft || !voiceSupported) return;
    if (voiceListening) {
      stopVoice();
      return;
    }
    const started = startVoice(input);
    composerRef.current?.focus();
    if (!started) return;
  };

  const updateDraftItem = (id: string, patch: Partial<DraftItem>) => {
    setDraftError(null);
    setState((current) => {
      if (!current.draft) return current;
      return {
        ...current,
        draft: {
          ...current.draft,
          items: current.draft.items.map((item) => (item.id === id ? { ...item, ...patch } : item)),
        },
      };
    });
  };

  const removeDraftItem = (id: string) => {
    setDraftError(null);
    setState((current) => {
      if (!current.draft) return current;
      return {
        ...current,
        draft: {
          ...current.draft,
          items: current.draft.items.filter((item) => item.id !== id),
        },
      };
    });
  };

  const changeDraftItemType = (id: string, type: DraftType) => {
    setDraftError(null);
    setState((current) => {
      if (!current.draft) return current;
      return {
        ...current,
        draft: {
          ...current.draft,
          items: current.draft.items.map((item) => {
            if (item.id !== id) return item;
            const categoryStillValid = categoriesForKind(type).some(
              (category) => category.id === item.categoryId,
            );
            return {
              ...item,
              type,
              categoryId: categoryStillValid ? item.categoryId : defaultCategoryId(type),
            };
          }),
        },
      };
    });
  };

  const confirmDraft = () => {
    if (!draft) return;
    const validationError = validateDraftItems(draft.items);
    if (validationError) {
      setDraftError(validationError);
      return;
    }

    const normalizedItems = draft.items.map((item) => ({
      ...item,
      description: item.description.trim(),
    }));
    const normalizedDraft: ActiveDraft = { ...draft, items: normalizedItems };
    const created = appendPreviewTransactions(userId, draft.id, normalizedItems);
    const total = created.reduce((sum, item) => sum + item.amount, 0);
    const historyEntry = createHistoryEntry(normalizedDraft, 'CONFIRMED');
    const confirmationMessage: ChatMessage = {
      id: makeId('msg'),
      role: 'assistant',
      text: `Đã lưu ${created.length} khoản vào sổ xem trước trên trình duyệt này (tổng ${formatVnd(total)}). Bạn có thể báo cáo tiếp khoản khác bất cứ lúc nào.`,
      createdAt: new Date().toISOString(),
    };

    setDraftError(null);
    setState((current) => ({
      ...current,
      draft: null,
      history: [historyEntry, ...current.history],
      messages: [...current.messages, confirmationMessage],
    }));
  };

  const discardDraft = () => {
    if (!draft) return;
    const historyEntry = createHistoryEntry(draft, 'DISCARDED');
    const discardMessage: ChatMessage = {
      id: makeId('msg'),
      role: 'assistant',
      text: 'Mình đã hủy bản nháp. Chưa có khoản nào được ghi vào sổ.',
      createdAt: new Date().toISOString(),
    };
    setDraftError(null);
    setState((current) => ({
      ...current,
      draft: null,
      history: [historyEntry, ...current.history],
      messages: [...current.messages, discardMessage],
    }));
  };

  const composerDisabled = Boolean(draft);
  const micLabel = !voiceSupported
    ? 'Nhập giọng nói không được hỗ trợ trên trình duyệt này'
    : voiceListening
      ? 'Dừng nhập giọng nói'
      : 'Báo cáo bằng giọng nói';

  return (
    <section
      aria-label="Trợ lý FinMate"
      className={cn(
        'flex h-full min-h-0 flex-col overflow-hidden bg-[#fafbff]',
        variant === 'page' && 'rounded-modal border border-border shadow-card',
      )}
    >
      <header className="flex items-center gap-3 border-b border-border/80 bg-white/95 px-4 py-3.5 sm:px-5">
        <BrandMark className="size-10 shrink-0 rounded-[13px] shadow-[0_8px_18px_rgba(79,125,243,0.24)]" />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <h2 className="font-display text-[16px] font-bold leading-5 tracking-[-0.01em] text-navy-950">
              Trợ lý FinMate
            </h2>
            <span className="rounded-pill bg-info-bg px-2 py-0.5 text-[10px] font-semibold leading-4 text-info-text">
              Bản xem trước
            </span>
          </div>
          <p className="mt-0.5 flex items-center gap-1 text-[11px] leading-4 text-text-secondary">
            <ShieldCheck className="size-3 shrink-0 text-success" aria-hidden="true" />
            Riêng tư · Không tự ghi sổ
          </p>
        </div>
        {onClose && (
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng trợ lý"
            className="flex size-9 shrink-0 items-center justify-center rounded-full text-text-secondary transition-colors hover:bg-surface-hover hover:text-navy-950"
          >
            <X className="size-[18px]" aria-hidden="true" />
          </button>
        )}
      </header>

      <div
        ref={scrollRef}
        role="log"
        aria-label="Hội thoại với Trợ lý FinMate"
        aria-live="polite"
        className="min-h-0 flex-1 space-y-3 overflow-y-auto px-4 py-4 sm:px-5"
      >
        {messages.map((message) => (
          <MessageBubble key={message.id} message={message} />
        ))}

        {draft && (
          <DraftReviewCard
            draft={draft}
            error={draftError}
            onUpdateItem={updateDraftItem}
            onRemoveItem={removeDraftItem}
            onChangeType={changeDraftItemType}
            onConfirm={confirmDraft}
            onDiscard={discardDraft}
          />
        )}
      </div>

      <div className="border-t border-border/80 bg-white px-4 pb-4 pt-3 sm:px-5">
        {!draft && (
          <div
            role="group"
            aria-label="Gợi ý báo cáo nhanh"
            className="scrollbar-none mb-2 flex gap-1.5 overflow-x-auto pb-0.5"
          >
            {SUGGESTIONS.map((suggestion) => (
              <button
                key={suggestion.value}
                type="button"
                onClick={() => applySuggestion(suggestion.value)}
                className="shrink-0 rounded-pill border border-[#dfe4f3] bg-white px-3 py-1.5 text-[11.5px] font-medium leading-4 text-text-secondary transition-colors hover:border-primary/40 hover:bg-info-bg hover:text-navy-950"
              >
                {suggestion.label}
              </button>
            ))}
          </div>
        )}

        {voiceListening && (
          <div
            role="status"
            className="mb-2 flex items-center gap-2 rounded-[12px] border border-[#f5d0d6] bg-danger-bg px-3 py-2 text-[12px] font-medium text-danger-text"
          >
            <span className="relative flex size-2 shrink-0" aria-hidden="true">
              <span className="absolute inline-flex size-full animate-ping rounded-full bg-danger opacity-60" />
              <span className="relative inline-flex size-2 rounded-full bg-danger" />
            </span>
            <span className="min-w-0 flex-1 truncate">
              Đang nghe… {voiceInterim || 'Hãy nói khoản chi hoặc khoản thu của bạn'}
            </span>
            <button
              type="button"
              onClick={stopVoice}
              className="shrink-0 rounded-pill bg-white px-2.5 py-1 text-[11px] font-bold text-danger-text shadow-card transition-colors hover:bg-danger hover:text-white"
            >
              Dừng
            </button>
          </div>
        )}

        {voiceNotice && (
          <p
            id={noteId}
            className="mb-2 flex items-start gap-1.5 rounded-[11px] bg-surface-subtle px-3 py-2 text-[11px] leading-4 text-text-secondary"
          >
            <Info className="mt-0.5 size-3.5 shrink-0 text-primary" aria-hidden="true" />
            <span>{voiceNotice}</span>
          </p>
        )}

        {draft && (
          <p className="mb-2 text-[11.5px] leading-4 text-text-secondary">
            Xác nhận hoặc hủy bản nháp bên trên để tiếp tục báo cáo khoản mới.
          </p>
        )}

        <form onSubmit={handleSubmit} className="flex items-end gap-2">
          <div className="relative min-w-0 flex-1">
            <label htmlFor={composerId} className="sr-only">
              Tin nhắn cho Trợ lý FinMate
            </label>
            <textarea
              id={composerId}
              ref={composerRef}
              rows={1}
              value={input}
              onChange={(event) => {
                setInput(event.target.value);
                // Editing a voice transcript keeps VOICE provenance; clearing it starts fresh.
                if (!event.target.value) inputSourceRef.current = 'TEXT';
                if (voiceError) clearVoiceError();
              }}
              onKeyDown={handleComposerKeyDown}
              placeholder={
                draft
                  ? 'Xác nhận hoặc hủy bản nháp để tiếp tục…'
                  : 'Nhập khoản chi, ví dụ: “cà phê 30 nghìn”'
              }
              maxLength={MAX_CAPTURE_LENGTH}
              disabled={composerDisabled}
              aria-describedby={voiceNotice ? noteId : undefined}
              className="block min-h-[46px] w-full resize-none rounded-[15px] border border-[#dfe4f3] bg-[#f8f9ff] px-3.5 py-3 text-[13px] leading-5 text-navy-950 placeholder:text-text-tertiary focus-visible:border-primary focus-visible:bg-white focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-[rgba(79,125,243,0.18)] disabled:cursor-not-allowed disabled:bg-surface-subtle disabled:text-text-tertiary"
            />
          </div>

          <button
            type="button"
            onClick={toggleVoice}
            disabled={composerDisabled || !voiceSupported}
            aria-label={micLabel}
            title={!voiceSupported ? VOICE_UNSUPPORTED_MESSAGE : micLabel}
            aria-pressed={voiceSupported ? voiceListening : undefined}
            className={cn(
              'flex size-[46px] shrink-0 items-center justify-center rounded-[15px] border transition-all',
              voiceListening
                ? 'border-danger/40 bg-danger text-white shadow-[0_8px_18px_rgba(241,107,120,0.32)]'
                : 'border-[#dfe4f3] bg-white text-primary hover:border-primary/40 hover:bg-info-bg',
              'disabled:cursor-not-allowed disabled:opacity-45',
            )}
          >
            {voiceListening ? (
              <Square className="size-4 fill-current" aria-hidden="true" />
            ) : (
              <Mic className="size-[19px]" aria-hidden="true" />
            )}
          </button>

          <button
            type="submit"
            disabled={composerDisabled || !input.trim()}
            aria-label="Gửi báo cáo"
            className="flex size-[46px] shrink-0 items-center justify-center rounded-[15px] bg-[linear-gradient(135deg,#7c8cf8_0%,#4f7df3_100%)] text-white shadow-[0_10px_22px_rgba(79,125,243,0.34)] transition-all hover:brightness-105 active:scale-95 disabled:cursor-not-allowed disabled:opacity-40 disabled:shadow-none"
          >
            <SendHorizontal className="size-[18px]" aria-hidden="true" />
          </button>
        </form>

        <div className="mt-2 flex items-center justify-between gap-2 text-[10.5px] leading-4 text-text-tertiary">
          <span className="flex items-start gap-1">
            <ShieldCheck className="mt-0.5 size-3 shrink-0 text-success" aria-hidden="true" />
            Giọng nói được xử lý trên trình duyệt, không tải âm thanh lên máy chủ.
          </span>
          {input.length > 1800 && (
            <span className="shrink-0 tabular-nums">
              {input.length}/{MAX_CAPTURE_LENGTH}
            </span>
          )}
        </div>
      </div>
    </section>
  );
}
