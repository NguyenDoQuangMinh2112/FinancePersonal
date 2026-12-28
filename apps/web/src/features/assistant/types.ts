import { tr } from '@/lib/i18n';
export type DraftType = 'EXPENSE' | 'INCOME';
export type CaptureInputType = 'TEXT' | 'VOICE';
export type CaptureStatus = 'CONFIRMED' | 'DISCARDED';

export interface CategoryOption {
  id: string;
  name: string;
  kind: DraftType;
}

export interface AccountOption {
  id: string;
  name: string;
}

export const CATEGORY_OPTIONS: ReadonlyArray<CategoryOption> = [
  { id: 'food', name: tr('Ăn uống'), kind: 'EXPENSE' },
  { id: 'transport', name: tr('Di chuyển'), kind: 'EXPENSE' },
  { id: 'shopping', name: tr('Mua sắm'), kind: 'EXPENSE' },
  { id: 'fun', name: tr('Đi chơi'), kind: 'EXPENSE' },
  { id: 'bills', name: tr('Hóa đơn'), kind: 'EXPENSE' },
  { id: 'housing', name: tr('Tiền trọ / nhà ở'), kind: 'EXPENSE' },
  { id: 'health', name: tr('Sức khỏe'), kind: 'EXPENSE' },
  { id: 'education', name: tr('Giáo dục'), kind: 'EXPENSE' },
  { id: 'other', name: tr('Khác'), kind: 'EXPENSE' },
  { id: 'salary', name: tr('Lương'), kind: 'INCOME' },
  { id: 'bonus', name: tr('Thưởng'), kind: 'INCOME' },
  { id: 'other-income', name: tr('Thu nhập khác'), kind: 'INCOME' },
];

export const ACCOUNT_OPTIONS: ReadonlyArray<AccountOption> = [
  { id: 'cash', name: tr('Tiền mặt') },
  { id: 'bank', name: tr('Tài khoản ngân hàng') },
  { id: 'ewallet', name: tr('Ví điện tử') },
];

export function categoriesForKind(kind: DraftType): ReadonlyArray<CategoryOption> {
  return CATEGORY_OPTIONS.filter((category) => category.kind === kind);
}

export function defaultCategoryId(kind: DraftType): string {
  return kind === 'INCOME' ? 'other-income' : 'other';
}

export interface DraftItem {
  id: string;
  type: DraftType;
  amount: number;
  /** Local calendar date as YYYY-MM-DD. */
  transactionDate: string;
  description: string;
  categoryId: string;
  accountId: string;
  /** 0–1 advisory confidence; never written to any ledger. */
  confidence: number;
  needsReview: boolean;
  warnings: string[];
}

export interface ActiveDraft {
  id: string;
  createdAt: string;
  inputType: CaptureInputType;
  rawText: string;
  items: DraftItem[];
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  createdAt: string;
}

export interface CaptureHistoryEntry {
  id: string;
  createdAt: string;
  inputType: CaptureInputType;
  rawText: string;
  status: CaptureStatus;
  itemCount: number;
  totalAmount: number;
  resolvedAt: string;
}

export interface AssistantState {
  messages: ChatMessage[];
  draft: ActiveDraft | null;
  history: CaptureHistoryEntry[];
}

/** A locally persisted preview transaction created only after explicit confirmation. */
export interface PreviewTransaction {
  id: string;
  captureId: string;
  type: DraftType;
  amount: number;
  transactionDate: string;
  description: string;
  categoryId: string;
  accountId: string;
  createdAt: string;
}
