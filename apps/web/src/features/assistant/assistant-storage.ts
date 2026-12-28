import { tr } from '@/lib/i18n';
import type {
  ActiveDraft,
  AssistantState,
  CaptureHistoryEntry,
  ChatMessage,
  DraftItem,
  PreviewTransaction,
} from './types';

const ASSISTANT_STATE_PREFIX = 'finmate.preview.assistant.v1:';
export const PREVIEW_TRANSACTIONS_KEY_PREFIX = 'finmate.preview.transactions.v1:';
export const PREVIEW_LEDGER_UPDATED_EVENT = 'finmate:preview-ledger-updated';

function makeId(prefix: string): string {
  const cryptoApi = globalThis.crypto as Crypto | undefined;
  const suffix =
    typeof cryptoApi?.randomUUID === 'function'
      ? cryptoApi.randomUUID()
      : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
  return `${prefix}-${suffix}`;
}

export function assistantStorageKey(userId: string): string {
  return `${ASSISTANT_STATE_PREFIX}${userId}`;
}

export function previewTransactionsKey(userId: string): string {
  return `${PREVIEW_TRANSACTIONS_KEY_PREFIX}${userId}`;
}

export function createWelcomeMessage(displayName: string): ChatMessage {
  return {
    id: makeId('msg'),
    role: 'assistant',
    text: tr(
      'Chào {0}! Mình là Trợ lý FinMate. Hãy nhắn hoặc nói khoản chi/thu, ví dụ “cà phê 30 nghìn”. Mình sẽ tạo bản nháp để bạn xem lại trước khi ghi sổ.',
      displayName,
    ),
    createdAt: new Date().toISOString(),
  };
}

export function createInitialAssistantState(displayName: string): AssistantState {
  return {
    messages: [createWelcomeMessage(displayName)],
    draft: null,
    history: [],
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function isChatMessage(value: unknown): value is ChatMessage {
  return (
    isRecord(value) &&
    typeof value.id === 'string' &&
    (value.role === 'user' || value.role === 'assistant') &&
    typeof value.text === 'string' &&
    typeof value.createdAt === 'string'
  );
}

function isDraftItem(value: unknown): value is DraftItem {
  return (
    isRecord(value) &&
    typeof value.id === 'string' &&
    (value.type === 'EXPENSE' || value.type === 'INCOME') &&
    typeof value.amount === 'number' &&
    typeof value.transactionDate === 'string' &&
    typeof value.description === 'string' &&
    typeof value.categoryId === 'string' &&
    typeof value.accountId === 'string'
  );
}

function isActiveDraft(value: unknown): value is ActiveDraft {
  return (
    isRecord(value) &&
    typeof value.id === 'string' &&
    typeof value.createdAt === 'string' &&
    (value.inputType === 'TEXT' || value.inputType === 'VOICE') &&
    typeof value.rawText === 'string' &&
    Array.isArray(value.items) &&
    value.items.every(isDraftItem)
  );
}

function isHistoryEntry(value: unknown): value is CaptureHistoryEntry {
  return (
    isRecord(value) &&
    typeof value.id === 'string' &&
    typeof value.createdAt === 'string' &&
    (value.inputType === 'TEXT' || value.inputType === 'VOICE') &&
    typeof value.rawText === 'string' &&
    (value.status === 'CONFIRMED' || value.status === 'DISCARDED') &&
    typeof value.itemCount === 'number' &&
    typeof value.totalAmount === 'number' &&
    typeof value.resolvedAt === 'string'
  );
}

/** Loads the user's preview assistant state; falls back to a fresh welcome on corruption. */
export function loadAssistantState(userId: string, displayName: string): AssistantState {
  try {
    const raw = window.localStorage.getItem(assistantStorageKey(userId));
    if (!raw) return createInitialAssistantState(displayName);
    const parsed = JSON.parse(raw) as unknown;
    if (!isRecord(parsed)) return createInitialAssistantState(displayName);
    const messages = Array.isArray(parsed.messages) ? parsed.messages.filter(isChatMessage) : [];
    const history = Array.isArray(parsed.history) ? parsed.history.filter(isHistoryEntry) : [];
    return {
      messages: messages.length > 0 ? messages : [createWelcomeMessage(displayName)],
      draft: isActiveDraft(parsed.draft) ? parsed.draft : null,
      history,
    };
  } catch {
    return createInitialAssistantState(displayName);
  }
}

export function saveAssistantState(userId: string, state: AssistantState): void {
  try {
    window.localStorage.setItem(assistantStorageKey(userId), JSON.stringify(state));
  } catch {
    // Storage can be unavailable (private mode/quota); the in-memory chat still works.
  }
}

export function createHistoryEntry(
  draft: ActiveDraft,
  status: CaptureHistoryEntry['status'],
): CaptureHistoryEntry {
  return {
    id: draft.id,
    createdAt: draft.createdAt,
    inputType: draft.inputType,
    rawText: draft.rawText,
    status,
    itemCount: draft.items.length,
    totalAmount: draft.items.reduce((sum, item) => sum + item.amount, 0),
    resolvedAt: new Date().toISOString(),
  };
}

/**
 * Appends confirmed preview transactions to the user's browser-local preview
 * ledger. Only called from explicit user confirmation; a draft on its own
 * never writes here.
 */
export function appendPreviewTransactions(
  userId: string,
  captureId: string,
  items: ReadonlyArray<DraftItem>,
): PreviewTransaction[] {
  const createdAt = new Date().toISOString();
  const created: PreviewTransaction[] = items.map((item) => ({
    id: makeId('txn'),
    captureId,
    type: item.type,
    amount: item.amount,
    transactionDate: item.transactionDate,
    description: item.description.trim(),
    categoryId: item.categoryId,
    accountId: item.accountId,
    createdAt,
  }));

  let existing: PreviewTransaction[] = [];
  try {
    const raw = window.localStorage.getItem(previewTransactionsKey(userId));
    const parsed = raw ? (JSON.parse(raw) as unknown) : [];
    if (Array.isArray(parsed)) {
      existing = parsed.filter(
        (entry): entry is PreviewTransaction =>
          isRecord(entry) && typeof entry.id === 'string' && typeof entry.amount === 'number',
      );
    }
  } catch {
    existing = [];
  }

  try {
    window.localStorage.setItem(
      previewTransactionsKey(userId),
      JSON.stringify([...existing, ...created]),
    );
    window.dispatchEvent(new Event(PREVIEW_LEDGER_UPDATED_EVENT));
  } catch {
    // Keep the returned transactions for in-memory confirmation feedback.
  }

  return created;
}
