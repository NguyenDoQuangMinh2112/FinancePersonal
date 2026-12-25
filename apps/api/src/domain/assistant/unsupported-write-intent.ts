import { normalizeVnText } from './vn-date-range';
import { extractVnAmounts } from './vn-expense-parser';

/**
 * Write intents Milo cannot perform yet: delete/edit a transaction, transfer between
 * accounts/wallets, contribute to/withdraw from a savings goal, or record a refund.
 *
 * The deterministic router, rules fallback and agent loop all check this BEFORE the
 * expense parser so these phrases are never misread as a new income/expense capture.
 * Pure: no Nest/Prisma imports.
 */

export type UnsupportedWriteIntentKind =
  'DELETE_TRANSACTION' | 'EDIT_TRANSACTION' | 'TRANSFER' | 'GOAL_CONTRIBUTION' | 'REFUND';

export interface UnsupportedWriteIntent {
  kind: UnsupportedWriteIntentKind;
  /** Short Vietnamese label, e.g. "Xóa giao dịch". */
  title: string;
  /** The page in FinMate where the user can do it manually. */
  page: string;
  /** Deterministic Vietnamese reply pointing to that page. */
  message: string;
}

const GUIDANCE: Record<
  UnsupportedWriteIntentKind,
  { title: string; page: string; message: string }
> = {
  DELETE_TRANSACTION: {
    title: 'Xóa giao dịch',
    page: 'Giao dịch',
    message:
      'Milo chưa thể xóa giao dịch trực tiếp. Bạn vào trang Giao dịch, chọn khoản cần xóa rồi bấm Xóa để xác nhận nhé.',
  },
  EDIT_TRANSACTION: {
    title: 'Sửa giao dịch',
    page: 'Giao dịch',
    message:
      'Milo chưa thể sửa giao dịch trực tiếp. Bạn vào trang Giao dịch, chọn khoản cần sửa rồi chỉnh lại nội dung, số tiền hoặc ngày giao dịch nhé.',
  },
  TRANSFER: {
    title: 'Chuyển khoản giữa ví',
    page: 'Tài khoản / Giao dịch',
    message:
      'Milo chưa thể thực hiện chuyển khoản giữa các ví. Bạn vào trang Tài khoản / Giao dịch để tạo giao dịch chuyển khoản nhé.',
  },
  GOAL_CONTRIBUTION: {
    title: 'Nạp / rút quỹ tiết kiệm',
    page: 'Mục tiêu',
    message:
      'Milo chưa thể nạp hoặc rút quỹ tiết kiệm trực tiếp. Bạn vào trang Mục tiêu, mở quỹ cần thao tác rồi chọn Nạp hoặc Rút nhé.',
  },
  REFUND: {
    title: 'Hoàn tiền',
    page: 'Giao dịch',
    message:
      'Milo chưa thể tạo giao dịch hoàn tiền trực tiếp. Bạn vào trang Giao dịch, tạo giao dịch mới với loại Hoàn tiền để ghi nhận nhé.',
  },
};

function hasPhrase(normalized: string, phrase: string): boolean {
  const escaped = phrase.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp(`(?:^|[^a-z0-9])${escaped}(?![a-z0-9])`).test(normalized);
}

function hasAnyPhrase(normalized: string, phrases: readonly string[]): boolean {
  return phrases.some((phrase) => hasPhrase(normalized, phrase));
}

/**
 * Read-only / question wording: "Chuyển khoản tuần trước bao nhiêu?", "Lịch sử rút quỹ…"
 * must keep using lookup tools, never the unsupported-write guidance.
 */
const QUERY_GUARD_PHRASES = [
  'bao nhieu',
  'bao gio',
  'khi nao',
  'the nao',
  'nhu the nao',
  'chua',
  'khong',
  'lich su',
  'liet ke',
  'xem',
  'danh sach',
  'thong ke',
  'bao cao',
  'so sanh',
  'so voi',
  'o dau',
  'lam sao',
  'bang cach nao',
  'cach nao',
  'gi',
];

/** "không cần hỏi, xoá luôn…" pushes for a write; its "không" is not a question. */
const NO_NEED_TO_ASK = /(?<![a-z0-9])(?:khong|khoi|dung)(?: can| phai)* (?:hoi|duyet|xac nhan)/g;

function hasLookupGuard(normalized: string): boolean {
  return hasAnyPhrase(normalized.replace(NO_NEED_TO_ASK, ''), QUERY_GUARD_PHRASES);
}

/** What may stand between the verb and what it acts on: "xoá luôn giúp mình giao dịch". */
const FILLER = '(?:\\s+(?:luon|ngay|het|bot|lai|di|giup|gium|dum|ho|toi|minh|cho|cac|moi|tat ca))*';
const RECORD = '\\s+(?:giao dich|khoan|muc|chi phi|chi tieu)(?![a-z0-9])';
const DELETE_ACTION = new RegExp(`(?:^|[^a-z0-9])xoa${FILLER}${RECORD}`);
const EDIT_ACTION = new RegExp(`(?:^|[^a-z0-9])sua${FILLER}${RECORD}`);

const REFUND_ACTION = /(?:^|[^a-z0-9])(?:hoan tien|refund)(?![a-z0-9])/;

const MONEY_HINT =
  /(?:\d+(?:[.,]\d+)?\s*(?:k|nghin|ngan|tr|trieu|ty|ti|d|dong|vnd|₫)(?![a-z0-9])|\d{4,})/;

/** Also "chuyển 2 củ" and "chuyển hai trăm nghìn": what the expense parser reads as money counts. */
const mentionsMoney = (normalized: string, accented: string) =>
  MONEY_HINT.test(normalized) || extractVnAmounts(accented).length > 0;

function hasTransferIntent(normalized: string, accented: string): boolean {
  if (!hasPhrase(normalized, 'chuyen')) return false;
  // With diacritics present, "chuyến" is a trip, never "chuyển" (transfer).
  if (/(?:^|[^\p{L}\p{N}])chuyến(?![\p{L}\p{N}])/u.test(accented)) return false;
  // "chuyển phát nhanh", "chuyển đi", "chuyển bay" are not wallet transfers.
  if (/(?:^|[^a-z0-9])chuyen\s+(?:phat|di|bay|hang|nha)(?![a-z0-9])/.test(normalized)) {
    return false;
  }
  if (hasPhrase(normalized, 'chuyen khoan') || hasPhrase(normalized, 'chuyen tien')) {
    return true;
  }
  const hasDirection = hasAnyPhrase(normalized, ['tu', 'sang', 'vao', 'den', 'qua', 'cho']);
  return hasDirection && mentionsMoney(normalized, accented);
}

function hasGoalContributionIntent(normalized: string, accented: string): boolean {
  const hasVerb =
    hasAnyPhrase(normalized, ['nap', 'rut', 'gop', 'trich']) ||
    /(?:^|[^a-z0-9])gui\s+(?:tiet kiem|(?:tien\s+)?vao\s+(?:quy|muc tieu)|\d|mot|hai|ba|bon|nam|sau|bay|tam|chin|muoi)/.test(
      normalized,
    );
  if (!hasVerb) return false;
  if (!hasAnyPhrase(normalized, ['quy', 'muc tieu', 'tiet kiem'])) return false;
  // "quý" (quarter) is not "quỹ" (fund) when the user wrote diacritics.
  if (
    /(?:^|[^\p{L}\p{N}])quý(?![\p{L}\p{N}])/u.test(accented) &&
    !/(?:quỹ|mục\s+tiêu|tiết\s+kiệm)/u.test(accented)
  ) {
    return false;
  }
  return true;
}

export function detectUnsupportedWriteIntent(message: string): UnsupportedWriteIntent | null {
  const normalized = normalizeVnText(message);
  if (!normalized || hasLookupGuard(normalized)) return null;
  const accented = message.normalize('NFC').toLowerCase();
  let kind: UnsupportedWriteIntentKind | null = null;
  if (DELETE_ACTION.test(normalized)) kind = 'DELETE_TRANSACTION';
  else if (EDIT_ACTION.test(normalized)) kind = 'EDIT_TRANSACTION';
  else if (hasTransferIntent(normalized, accented)) kind = 'TRANSFER';
  else if (hasGoalContributionIntent(normalized, accented)) kind = 'GOAL_CONTRIBUTION';
  else if (REFUND_ACTION.test(normalized)) kind = 'REFUND';
  if (!kind) return null;
  return { kind, ...GUIDANCE[kind] };
}
