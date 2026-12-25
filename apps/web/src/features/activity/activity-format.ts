import type { ActivityEntityType, ActivityItemDto } from '@finmate/contracts';

/**
 * Vietnamese copy for activity rows. The API `summary` is English audit text,
 * so rows are labelled from `action` instead; unknown actions get a generic label.
 */
const ACTION_LABELS: Record<string, string> = {
  'transaction.created': 'Thêm giao dịch',
  'transaction.updated': 'Sửa giao dịch',
  'transaction.deleted': 'Xoá giao dịch',
  'transaction.refunded': 'Ghi nhận hoàn tiền',
  'recurring.generated': 'Tự động ghi giao dịch định kỳ',
  'transfer.created': 'Chuyển khoản giữa tài khoản',
  'transfer.updated': 'Sửa chuyển khoản',
  'transfer.deleted': 'Xoá chuyển khoản',
  'account.created': 'Thêm tài khoản',
  'account.deleted': 'Xoá tài khoản',
  'category.created': 'Thêm danh mục',
  'category.deleted': 'Xoá danh mục',
  'budget.created': 'Tạo ngân sách tháng',
  'budget.updated': 'Cập nhật ngân sách tháng',
  'budget.deleted': 'Xoá ngân sách tháng',
  'annual_goal.created': 'Tạo mục tiêu năm',
  'annual_goal.updated': 'Cập nhật mục tiêu năm',
  'annual_goal.deleted': 'Xoá mục tiêu năm',
  'goal.count_updated': 'Cập nhật tiến độ mục tiêu năm',
  'savings_goal.created': 'Tạo quỹ tiết kiệm',
  'savings_goal.updated': 'Cập nhật quỹ tiết kiệm',
  'savings_goal.deleted': 'Xoá quỹ tiết kiệm',
  'goal.contributed': 'Nạp tiền vào quỹ',
  'goal.withdrawn': 'Rút tiền từ quỹ',
  'goal.contribution_updated': 'Sửa khoản nạp/rút quỹ',
  'goal.contribution_deleted': 'Xoá khoản nạp/rút quỹ',
  'event.created': 'Tạo sự kiện',
  'event.updated': 'Cập nhật sự kiện',
  'event.deleted': 'Xoá sự kiện',
  'event.expense.created': 'Thêm chi phí sự kiện',
  'event.expense.deleted': 'Xoá chi phí sự kiện',
  'calendar.holidays_imported': 'Thêm ngày lễ vào lịch',
  'calendar.auto_events_added': 'Milo tự thêm sự kiện vào lịch',
  'attachment.uploaded': 'Đính kèm tệp',
  'attachment.deleted': 'Xoá tệp đính kèm',
  'shopping.created': 'Thêm món cần mua',
  'shopping.updated': 'Cập nhật món cần mua',
  'shopping.deleted': 'Xoá món cần mua',
  'shopping.purchased': 'Đánh dấu đã mua',
  'shopping.reverted': 'Hoàn tác đã mua',
  'recurring_rule.created': 'Tạo giao dịch định kỳ',
  'recurring_rule.updated': 'Cập nhật giao dịch định kỳ',
  'recurring_rule.deleted': 'Xoá giao dịch định kỳ',
  'recurring_rule.paused': 'Tạm dừng giao dịch định kỳ',
  'recurring_rule.resumed': 'Tiếp tục giao dịch định kỳ',
  'ai_proposal.approve': 'Lưu giao dịch Milo đề xuất',
  'ai_memory.saved': 'Lưu một mục ghi nhớ cho Milo',
  'ai_memory.deleted': 'Xoá một mục ghi nhớ của Milo',
  'assistant.event_draft.confirmed': 'Xác nhận sự kiện từ trợ lý',
  'assistant.event_draft.discarded': 'Huỷ bản nháp sự kiện',
  'notification.preferences_updated': 'Cập nhật cài đặt thông báo',
  'notification.web_push_subscribed': 'Bật thông báo trên trình duyệt',
  'notification.web_push_unsubscribed': 'Tắt thông báo trên trình duyệt',
  'notification.zalo_linked': 'Liên kết Zalo',
  'notification.zalo_unlinked': 'Huỷ liên kết Zalo',
  'notification.email_digest_updated': 'Cập nhật báo cáo qua email',
  'notification.email_digest_unsubscribed': 'Huỷ nhận báo cáo qua email',
};

/** Entity types the feed can be filtered by (the ones the API currently records). */
export const ACTIVITY_FILTERS: ReadonlyArray<{ value: ActivityEntityType; label: string }> = [
  { value: 'transaction', label: 'Giao dịch' },
  { value: 'transfer', label: 'Chuyển khoản' },
  { value: 'account', label: 'Tài khoản' },
  { value: 'category', label: 'Danh mục' },
  { value: 'budget', label: 'Ngân sách' },
  { value: 'annual_goal', label: 'Mục tiêu năm' },
  { value: 'savings_goal', label: 'Quỹ tiết kiệm' },
  { value: 'savings_contribution', label: 'Nạp/rút quỹ' },
  { value: 'event', label: 'Sự kiện' },
  { value: 'event_expense', label: 'Chi phí sự kiện' },
  { value: 'shopping_item', label: 'Mua sắm' },
  { value: 'recurring_rule', label: 'Giao dịch định kỳ' },
  { value: 'assistant_event_draft', label: 'Bản nháp sự kiện' },
];

const ENTITY_LABELS: Record<string, string> = {
  ...Object.fromEntries(ACTIVITY_FILTERS.map((filter) => [filter.value, filter.label])),
  ai_action_proposal: 'Trợ lý Milo',
  ai_memory: 'Trợ lý Milo',
  notification_preference: 'Thông báo',
  web_push_subscription: 'Thông báo',
  zalo_link: 'Thông báo',
};

export function parseActivityFilter(value: string | null): ActivityEntityType | null {
  return ACTIVITY_FILTERS.find((filter) => filter.value === value)?.value ?? null;
}

export function activityLabel(item: ActivityItemDto): string {
  // Milo proposal summaries are the one summary the API writes in Vietnamese.
  if (item.action === 'ai_proposal.approve' && item.summary.startsWith('Milo:'))
    return item.summary;
  return ACTION_LABELS[item.action] ?? 'Cập nhật dữ liệu';
}

export function activityEntityLabel(item: ActivityItemDto): string {
  return ENTITY_LABELS[item.entityType] ?? 'Khác';
}

/** Detail page when the record still exists, otherwise its module page; `null` when none fits. */
export function activityHref(item: ActivityItemDto): string | null {
  const id = item.entityId;
  const gone = item.action.endsWith('.deleted');
  const detail = (base: string, module: string) => (id && !gone ? `${base}/${id}` : module);
  switch (item.entityType) {
    case 'transaction':
      return detail('/transactions', '/transactions');
    case 'account':
      return detail('/accounts', '/accounts');
    case 'transfer':
      return '/accounts';
    case 'event':
      return detail('/events', '/calendar');
    case 'event_expense':
      return '/calendar';
    case 'savings_goal':
      return detail('/savings', '/savings');
    case 'savings_contribution': {
      const goalId = item.metadata?.goalId;
      return typeof goalId === 'string' ? `/savings/${goalId}` : '/savings';
    }
    case 'annual_goal':
      return '/goals';
    case 'budget':
      return '/budgets';
    case 'category':
      return '/settings?tab=categories';
    case 'recurring_rule':
      return '/settings?tab=recurring';
    case 'shopping_item':
      return '/shopping';
    case 'ai_action_proposal':
    case 'ai_memory':
      return '/assistant';
    case 'assistant_event_draft':
      return '/assistant?mode=event';
    case 'notification_preference':
    case 'web_push_subscription':
    case 'zalo_link':
      return '/settings?tab=notifications';
    default:
      return null;
  }
}

const relativeTime = new Intl.RelativeTimeFormat('vi', { numeric: 'auto' });

/** "Vừa xong", "5 phút trước", "hôm qua"… for the last week, then the local date. */
export function formatActivityTime(iso: string, timeZone: string, now = Date.now()): string {
  const seconds = Math.round((Date.parse(iso) - now) / 1000);
  const elapsed = Math.abs(seconds);
  if (elapsed < 60) return 'Vừa xong';
  if (elapsed < 3600) return relativeTime.format(Math.round(seconds / 60), 'minute');
  if (elapsed < 86_400) return relativeTime.format(Math.round(seconds / 3600), 'hour');
  if (elapsed < 7 * 86_400) return relativeTime.format(Math.round(seconds / 86_400), 'day');
  return new Intl.DateTimeFormat('vi-VN', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    timeZone,
  }).format(new Date(iso));
}

/** Full local timestamp for the `title` tooltip, e.g. "14:05 21/12/2026". */
export function formatActivityTimestamp(iso: string, timeZone: string): string {
  return new Intl.DateTimeFormat('vi-VN', {
    hour: '2-digit',
    minute: '2-digit',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    timeZone,
  }).format(new Date(iso));
}
