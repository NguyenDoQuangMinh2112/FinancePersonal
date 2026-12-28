import { tr } from '@/lib/i18n';
import type { ApiErrorEnvelope, ErrorIssue } from '@finmate/contracts';

/**
 * Thin fetch client for the FinMate API (docs/API_SPECIFICATION.md).
 *
 * - Base URL defaults to the same-origin `/api/v1` path (Vite dev proxy and
 *   nginx both forward `/api` to the NestJS server). Override with
 *   `VITE_API_BASE_URL` when the API lives on another origin.
 * - The short-lived access token is held in memory only; the HttpOnly
 *   `finmate_rt` cookie is sent with `credentials: 'include'` and exchanged at
 *   `POST /auth/refresh` on boot or after a 401.
 */
export const API_BASE_URL = (
  (import.meta.env.VITE_API_BASE_URL as string | undefined) ?? '/api/v1'
).replace(/\/+$/, '');

export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly details?: Record<string, unknown>;
  readonly issues: ErrorIssue[];
  readonly requestId?: string;

  constructor(
    status: number,
    code: string,
    message: string,
    options: {
      details?: Record<string, unknown>;
      issues?: ErrorIssue[];
      requestId?: string;
    } = {},
  ) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.details = options.details;
    this.issues = options.issues ?? [];
    this.requestId = options.requestId;
  }
}

let accessToken: string | null = null;
let refreshInFlight: Promise<string | null> | null = null;
const authFailureListeners = new Set<() => void>();

export function setAccessToken(token: string | null): void {
  accessToken = token;
}

export function getAccessToken(): string | null {
  return accessToken;
}

/** Subscribes to failed session renewal (e.g. revoked/expired refresh family). */
export function onAuthFailure(listener: () => void): () => void {
  authFailureListeners.add(listener);
  return () => {
    authFailureListeners.delete(listener);
  };
}

export function notifyAuthFailure(): void {
  for (const listener of authFailureListeners) listener();
}

export type QueryValue = string | number | boolean | null | undefined;

export interface ApiRequestOptions {
  method?: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE';
  body?: unknown;
  query?: Record<string, QueryValue>;
  /** Send the stored access token (default true). */
  auth?: boolean;
  /** Retry once after refreshing the session on 401 (default true). */
  retryOnAuthFailure?: boolean;
  /** `blob` reads a successful body as a file (authenticated downloads). */
  responseType?: 'json' | 'blob';
}

function buildUrl(path: string, query?: Record<string, QueryValue>): string {
  const normalizedPath = path.startsWith('/') ? path : `/${path}`;
  const search = new URLSearchParams();
  if (query) {
    for (const [key, value] of Object.entries(query)) {
      if (value === undefined || value === null || value === '') continue;
      search.set(key, String(value));
    }
  }
  const queryString = search.toString();
  return `${API_BASE_URL}${normalizedPath}${queryString ? `?${queryString}` : ''}`;
}

async function toApiError(response: Response): Promise<ApiError> {
  let envelope: ApiErrorEnvelope | null = null;
  try {
    envelope = (await response.json()) as ApiErrorEnvelope;
  } catch {
    envelope = null;
  }
  const error = envelope && typeof envelope === 'object' ? envelope.error : undefined;
  const details = error?.details;
  const rawIssues = details && Array.isArray(details.issues) ? details.issues : [];
  const issues: ErrorIssue[] = rawIssues.flatMap((entry): ErrorIssue[] => {
    if (!entry || typeof entry !== 'object') return [];
    const record = entry as Record<string, unknown>;
    return [
      {
        path: String(record.path ?? ''),
        message: String(record.message ?? ''),
        code: String(record.code ?? 'custom'),
      },
    ];
  });
  return new ApiError(
    response.status,
    error?.code ?? (response.status === 401 ? 'UNAUTHENTICATED' : 'UNKNOWN'),
    error?.message ?? (response.statusText || 'Request failed.'),
    { details, issues, requestId: error?.requestId },
  );
}

const API_ERROR_MESSAGES: Record<string, string> = {
  INVALID_CREDENTIALS: tr('Email hoặc mật khẩu không đúng.'),
  EMAIL_TAKEN: tr('Email đã được sử dụng.'),
  RATE_LIMITED: tr('Bạn thao tác quá nhanh. Vui lòng thử lại sau ít phút.'),
  UNAUTHENTICATED: tr('Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.'),
  TOKEN_EXPIRED: tr('Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.'),
  FORBIDDEN: tr('Bạn không có quyền thực hiện thao tác này.'),
  NOT_FOUND: tr('Không tìm thấy dữ liệu. Có thể mục này đã bị xoá.'),
  VALIDATION_ERROR: tr('Dữ liệu chưa hợp lệ. Vui lòng kiểm tra lại các trường đã nhập.'),
  ACCOUNT_ARCHIVED: tr('Tài khoản đã bị lưu trữ và không thể sử dụng.'),
  ACCOUNT_IN_USE: tr('Tài khoản đang được sử dụng nên không thể lưu trữ.'),
  ACCOUNT_HAS_ACTIVITY: tr('Tài khoản đã có giao dịch nên không thể xoá.'),
  CATEGORY_KIND_MISMATCH: tr('Danh mục không đúng loại thu hoặc chi.'),
  CATEGORY_IN_USE: tr('Danh mục đang được sử dụng nên không thể xoá.'),
  CATEGORY_NAME_TAKEN: tr('Tên danh mục đã tồn tại.'),
  CATEGORY_SYSTEM_PROTECTED: tr('Không thể xoá danh mục mặc định của hệ thống.'),
  EVENT_TIME_INVALID: tr('Thời gian kết thúc phải sau thời gian bắt đầu.'),
  EVENT_LINK_INVALID: tr('Sự kiện liên kết không hợp lệ.'),
  HOLIDAY_KEY_INVALID: tr('Ngày lễ không có trong danh mục cho năm này.'),
  HOLIDAY_ALREADY_ADDED: tr('Ngày lễ này đã có trong lịch của bạn.'),
  EVENT_DRAFT_NOT_PENDING: tr('Bản nháp đã được xác nhận, huỷ hoặc hết hạn.'),
  EVENT_DRAFT_INVALID: tr('Bản nháp còn thiếu thông tin. Hãy kiểm tra tiêu đề và thời gian.'),
  AGENT_UNAVAILABLE: tr('Trợ lý đang bận. Vui lòng thử lại sau ít phút.'),
  EVENT_EXPENSE_LINKED: tr('Khoản chi đang gắn giao dịch nên chưa thể xoá.'),
  TRANSACTION_LINKED: tr('Giao dịch đang được liên kết nên chưa thể xoá.'),
  TRANSACTION_ALREADY_LINKED: tr('Giao dịch đã được liên kết với một khoản chi khác.'),
  TRANSACTION_LINKED_TO_SHOPPING_ITEM: tr('Giao dịch được tạo từ món đồ đã mua nên chưa thể xoá.'),
  EXPENSE_HAS_REFUNDS: tr('Khoản chi đã có hoàn tiền nên không thể thực hiện thao tác này.'),
  SHOPPING_ITEM_ALREADY_PURCHASED: tr('Món đồ này đã được đánh dấu là đã mua.'),
  SHOPPING_ITEM_NOT_PLANNED: tr('Chỉ có thể đánh dấu đã mua cho món đồ đang lên kế hoạch.'),
  SHOPPING_ITEM_NOT_PURCHASED: tr('Món đồ này chưa được đánh dấu là đã mua.'),
  SHOPPING_ITEM_HAS_REFUNDS: tr(
    'Khoản chi của món đồ đã có hoàn tiền nên không thể hoàn tác việc mua.',
  ),
  UNSUPPORTED_CURRENCY: tr('FinMate chỉ hỗ trợ tiền Việt Nam (VND).'),
  REFUND_ORIGINAL_INVALID: tr('Chỉ có thể hoàn tiền cho một khoản chi hợp lệ.'),
  REFUND_EXCEEDS_ORIGINAL: tr('Số tiền hoàn trả vượt quá số tiền còn có thể hoàn.'),
  TRANSFER_SAME_ACCOUNT: tr('Tài khoản nguồn và tài khoản đích phải khác nhau.'),
  TRANSFER_LINKED_TO_SAVINGS: tr(
    'Giao dịch chuyển khoản này gắn với quỹ tiết kiệm nên không thể sửa hoặc xoá trực tiếp.',
  ),
  BUDGET_EXISTS: tr('Tháng này đã có ngân sách. Hãy mở ngân sách hiện có để chỉnh sửa.'),
  SAVINGS_GOAL_HAS_CONTRIBUTIONS: tr('Quỹ tiết kiệm đã có giao dịch nạp/rút nên không thể xoá.'),
  SAVINGS_GOAL_ALREADY_LINKED: tr('Quỹ tiết kiệm này đã được gắn với một mục tiêu năm khác.'),
  GOAL_BALANCE_CONFLICT: tr('Số dư quỹ tiết kiệm đã thay đổi. Vui lòng tải lại và thử lại.'),
  INSUFFICIENT_GOAL_BALANCE: tr('Số tiền rút vượt quá số dư hiện tại của quỹ tiết kiệm.'),
  ANNUAL_GOAL_INVALID_DATES: tr(
    'Ngày bắt đầu và hạn chót phải nằm trong năm kế hoạch, ngày bắt đầu trước hoặc bằng hạn chót.',
  ),
  GOAL_INVALID_COUNT: tr('Số lần hiện tại phải nhỏ hơn hoặc bằng mục tiêu.'),
  RECURRING_HAS_OCCURRENCES: tr(
    'Quy tắc đã phát sinh giao dịch nên không thể xoá. Bạn có thể tạm dừng quy tắc.',
  ),
  RECURRING_ENDED: tr('Quy tắc này đã kết thúc nên không thể tiếp tục.'),
  RECURRING_RULE_LOCKED: tr('Không thể thay đổi trường này của quy tắc định kỳ.'),
  CONCURRENT_MODIFICATION: tr('Dữ liệu vừa được thay đổi ở nơi khác. Vui lòng tải lại và thử lại.'),
  PROPOSAL_EXPIRED: tr('Đề xuất này đã hết hạn. Hãy nhờ Milo tạo đề xuất mới.'),
  PROPOSAL_REJECTED: tr('Đề xuất này đã bị từ chối.'),
  REFRESH_TOKEN_INVALID: tr('Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.'),
  NOTIFICATION_CHANNEL_UNAVAILABLE: tr('Kênh này hiện chưa khả dụng. Vui lòng thử lại sau.'),
  NOTIFICATION_PROVIDER_UNAVAILABLE: tr(
    'Nhà cung cấp thông báo tạm thời không khả dụng. Vui lòng thử lại sau.',
  ),
  ATTACHMENT_TOO_LARGE: tr('Tệp vượt quá giới hạn 5 MB.'),
  ATTACHMENT_TYPE_NOT_ALLOWED: tr('Chỉ hỗ trợ tệp JPEG, PNG, WebP hoặc PDF.'),
  ATTACHMENT_LIMIT_REACHED: tr('Mỗi mục chỉ có tối đa 5 tệp đính kèm.'),
  MEMORY_LIMIT_REACHED: tr('Milo đã ghi nhớ tối đa 200 mục. Hãy xoá bớt rồi thử lại.'),
  MEMORY_SENSITIVE_DATA: tr(
    'Milo không ghi nhớ số thẻ, số CCCD, mật khẩu, mã PIN hay OTP. Hãy bỏ phần đó rồi lưu lại.',
  ),
  UNSUPPORTED_MEDIA_TYPE: tr('Nội dung tệp không khớp với định dạng cho phép.'),
  INTERNAL_ERROR: tr('Máy chủ gặp sự cố. Vui lòng thử lại sau ít phút.'),
};

/**
 * Translates API/auth failures into user-facing Vietnamese copy. Never surfaces
 * raw server messages (which are English) or stack details.
 */
export function getApiErrorMessage(
  error: unknown,
  fallback = tr('Đã có lỗi xảy ra. Vui lòng thử lại.'),
): string {
  if (error && typeof error === 'object' && 'code' in error) {
    const record = error as { name?: unknown; code?: unknown };
    if (
      (error instanceof ApiError || record.name === 'AuthError') &&
      typeof record.code === 'string'
    ) {
      const mapped = API_ERROR_MESSAGES[record.code];
      if (mapped) return mapped;
      if (error instanceof ApiError && error.status >= 500) {
        return (
          API_ERROR_MESSAGES.INTERNAL_ERROR ??
          tr('Máy chủ gặp sự cố. Vui lòng thử lại sau ít phút.')
        );
      }
      return fallback;
    }
  }
  if (error instanceof TypeError) {
    return tr('Không thể kết nối máy chủ. Kiểm tra kết nối mạng và thử lại.');
  }
  return fallback;
}

/**
 * Exchanges the refresh cookie for a new access token. Concurrent callers share
 * one request so token rotation (and reuse detection) is never raced locally.
 */
export async function refreshAccessToken(): Promise<string | null> {
  if (!refreshInFlight) {
    refreshInFlight = (async () => {
      try {
        const response = await fetch(buildUrl('/auth/refresh'), {
          method: 'POST',
          credentials: 'include',
          headers: { Accept: 'application/json' },
        });
        if (!response.ok) {
          setAccessToken(null);
          return null;
        }
        const payload = (await response.json()) as { accessToken?: unknown };
        if (typeof payload.accessToken !== 'string' || !payload.accessToken) {
          setAccessToken(null);
          return null;
        }
        setAccessToken(payload.accessToken);
        return payload.accessToken;
      } catch {
        setAccessToken(null);
        return null;
      } finally {
        refreshInFlight = null;
      }
    })();
  }
  return refreshInFlight;
}

export async function apiRequest<T>(path: string, options: ApiRequestOptions = {}): Promise<T> {
  const {
    method = 'GET',
    body,
    query,
    auth = true,
    retryOnAuthFailure = true,
    responseType = 'json',
  } = options;
  // FormData goes as-is so fetch sets the multipart boundary itself.
  const isForm = body instanceof FormData;

  const perform = (token: string | null) => {
    const headers: Record<string, string> = { Accept: 'application/json' };
    if (body !== undefined && !isForm) headers['Content-Type'] = 'application/json';
    if (auth && token) headers.Authorization = `Bearer ${token}`;

    return fetch(buildUrl(path, query), {
      method,
      headers,
      credentials: 'include',
      body: body === undefined ? undefined : isForm ? body : JSON.stringify(body),
    });
  };

  let response = await perform(auth ? accessToken : null);

  if (response.status === 401 && auth && retryOnAuthFailure) {
    const nextToken = await refreshAccessToken();
    if (nextToken) {
      response = await perform(nextToken);
    }
    if (response.status === 401) notifyAuthFailure();
  } else if (response.status === 401 && auth) {
    notifyAuthFailure();
  }

  if (!response.ok) throw await toApiError(response);
  if (response.status === 204) return undefined as T;
  if (responseType === 'blob') return (await response.blob()) as T;

  const text = await response.text();
  if (!text) return undefined as T;
  try {
    return JSON.parse(text) as T;
  } catch {
    return text as unknown as T;
  }
}
