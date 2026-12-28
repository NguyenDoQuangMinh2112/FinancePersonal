import { DATE_LOCALE, tr } from '@/lib/i18n';
import type { ActivityEntityType, ActivityItemDto } from '@finmate/contracts';

/**
 * Vietnamese copy for activity rows. The API `summary` is English audit text,
 * so rows are labelled from `action` instead; unknown actions get a generic label.
 */
const ACTION_LABELS: Record<string, string> = {
  'transaction.created': tr('Thêm giao dịch'),
  'transaction.updated': tr('Sửa giao dịch'),
  'transaction.deleted': tr('Xoá giao dịch'),
  'transaction.refunded': tr('Ghi nhận hoàn tiền'),
  'recurring.generated': tr('Tự động ghi giao dịch định kỳ'),
  'transfer.created': tr('Chuyển khoản giữa tài khoản'),
  'transfer.updated': tr('Sửa chuyển khoản'),
  'transfer.deleted': tr('Xoá chuyển khoản'),
  'account.created': tr('Thêm tài khoản'),
  'account.deleted': tr('Xoá tài khoản'),
  'category.created': tr('Thêm danh mục'),
  'category.deleted': tr('Xoá danh mục'),
  'budget.created': tr('Tạo ngân sách tháng'),
  'budget.updated': tr('Cập nhật ngân sách tháng'),
  'budget.deleted': tr('Xoá ngân sách tháng'),
  'annual_goal.created': tr('Tạo mục tiêu năm'),
  'annual_goal.updated': tr('Cập nhật mục tiêu năm'),
  'annual_goal.deleted': tr('Xoá mục tiêu năm'),
  'goal.count_updated': tr('Cập nhật tiến độ mục tiêu năm'),
  'savings_goal.created': tr('Tạo quỹ tiết kiệm'),
  'savings_goal.updated': tr('Cập nhật quỹ tiết kiệm'),
  'savings_goal.deleted': tr('Xoá quỹ tiết kiệm'),
  'goal.contributed': tr('Nạp tiền vào quỹ'),
  'goal.withdrawn': tr('Rút tiền từ quỹ'),
  'goal.contribution_updated': tr('Sửa khoản nạp/rút quỹ'),
  'goal.contribution_deleted': tr('Xoá khoản nạp/rút quỹ'),
  'event.created': tr('Tạo sự kiện'),
  'event.updated': tr('Cập nhật sự kiện'),
  'event.deleted': tr('Xoá sự kiện'),
  'event.expense.created': tr('Thêm chi phí sự kiện'),
  'event.expense.deleted': tr('Xoá chi phí sự kiện'),
  'calendar.holidays_imported': tr('Thêm ngày lễ vào lịch'),
  'calendar.auto_events_added': tr('Milo tự thêm sự kiện vào lịch'),
  'attachment.uploaded': tr('Đính kèm tệp'),
  'attachment.deleted': tr('Xoá tệp đính kèm'),
  'shopping.created': tr('Thêm món cần mua'),
  'shopping.updated': tr('Cập nhật món cần mua'),
  'shopping.deleted': tr('Xoá món cần mua'),
  'shopping.purchased': tr('Đánh dấu đã mua'),
  'shopping.reverted': tr('Hoàn tác đã mua'),
  'recurring_rule.created': tr('Tạo giao dịch định kỳ'),
  'recurring_rule.updated': tr('Cập nhật giao dịch định kỳ'),
  'recurring_rule.deleted': tr('Xoá giao dịch định kỳ'),
  'recurring_rule.paused': tr('Tạm dừng giao dịch định kỳ'),
  'recurring_rule.resumed': tr('Tiếp tục giao dịch định kỳ'),
  'ai_proposal.approve': tr('Lưu giao dịch Milo đề xuất'),
  'ai_memory.saved': tr('Lưu một mục ghi nhớ cho Milo'),
  'ai_memory.deleted': tr('Xoá một mục ghi nhớ của Milo'),
  'assistant.event_draft.confirmed': tr('Xác nhận sự kiện từ trợ lý'),
  'assistant.event_draft.discarded': tr('Huỷ bản nháp sự kiện'),
  'notification.preferences_updated': tr('Cập nhật cài đặt thông báo'),
  'notification.web_push_subscribed': tr('Bật thông báo trên trình duyệt'),
  'notification.web_push_unsubscribed': tr('Tắt thông báo trên trình duyệt'),
  'notification.zalo_linked': tr('Liên kết Zalo'),
  'notification.zalo_unlinked': tr('Huỷ liên kết Zalo'),
  'notification.email_digest_updated': tr('Cập nhật báo cáo qua email'),
  'notification.email_digest_unsubscribed': tr('Huỷ nhận báo cáo qua email'),
};

/** Entity types the feed can be filtered by (the ones the API currently records). */
export const ACTIVITY_FILTERS: ReadonlyArray<{ value: ActivityEntityType; label: string }> = [
  { value: 'transaction', label: tr('Giao dịch') },
  { value: 'transfer', label: tr('Chuyển khoản') },
  { value: 'account', label: tr('Tài khoản') },
  { value: 'category', label: tr('Danh mục') },
  { value: 'budget', label: tr('Ngân sách') },
  { value: 'annual_goal', label: tr('Mục tiêu năm') },
  { value: 'savings_goal', label: tr('Quỹ tiết kiệm') },
  { value: 'savings_contribution', label: tr('Nạp/rút quỹ') },
  { value: 'event', label: tr('Sự kiện') },
  { value: 'event_expense', label: tr('Chi phí sự kiện') },
  { value: 'shopping_item', label: tr('Mua sắm') },
  { value: 'recurring_rule', label: tr('Giao dịch định kỳ') },
  { value: 'assistant_event_draft', label: tr('Bản nháp sự kiện') },
];

const ENTITY_LABELS: Record<string, string> = {
  ...Object.fromEntries(ACTIVITY_FILTERS.map((filter) => [filter.value, filter.label])),
  ai_action_proposal: tr('Trợ lý Milo'),
  ai_memory: tr('Trợ lý Milo'),
  notification_preference: tr('Thông báo'),
  web_push_subscription: tr('Thông báo'),
  zalo_link: tr('Thông báo'),
};

export function parseActivityFilter(value: string | null): ActivityEntityType | null {
  return ACTIVITY_FILTERS.find((filter) => filter.value === value)?.value ?? null;
}

export function activityLabel(item: ActivityItemDto): string {
  // Milo proposal summaries are the one summary the API writes in Vietnamese.
  if (item.action === 'ai_proposal.approve' && item.summary.startsWith('Milo:'))
    return item.summary;
  return ACTION_LABELS[item.action] ?? tr('Cập nhật dữ liệu');
}

export function activityEntityLabel(item: ActivityItemDto): string {
  return ENTITY_LABELS[item.entityType] ?? tr('Khác');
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

const relativeTime = new Intl.RelativeTimeFormat(DATE_LOCALE, { numeric: 'auto' });

/** "Vừa xong", "5 phút trước", "hôm qua"… for the last week, then the local date. */
export function formatActivityTime(iso: string, timeZone: string, now = Date.now()): string {
  const seconds = Math.round((Date.parse(iso) - now) / 1000);
  const elapsed = Math.abs(seconds);
  if (elapsed < 60) return tr('Vừa xong');
  if (elapsed < 3600) return relativeTime.format(Math.round(seconds / 60), 'minute');
  if (elapsed < 86_400) return relativeTime.format(Math.round(seconds / 3600), 'hour');
  if (elapsed < 7 * 86_400) return relativeTime.format(Math.round(seconds / 86_400), 'day');
  return new Intl.DateTimeFormat(DATE_LOCALE, {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    timeZone,
  }).format(new Date(iso));
}

/** Full local timestamp for the `title` tooltip, e.g. "14:05 21/12/2026". */
export function formatActivityTimestamp(iso: string, timeZone: string): string {
  return new Intl.DateTimeFormat(DATE_LOCALE, {
    hour: '2-digit',
    minute: '2-digit',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    timeZone,
  }).format(new Date(iso));
}
