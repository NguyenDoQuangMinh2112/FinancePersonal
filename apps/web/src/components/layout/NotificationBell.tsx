import { useState } from 'react';
import { Bell } from 'lucide-react';
import { useNavigate } from 'react-router';
import type { NotificationType } from '@finmate/contracts';
import { formatActivityTime } from '@/features/activity/activity-format';
import { useAuth } from '@/features/auth/auth-context';
import type { DemoNotification } from '@/features/dashboard/types';
import {
  useMarkAllNotificationsRead,
  useMarkNotificationRead,
  useNotificationBell,
} from '@/features/notifications/hooks';
import { getApiErrorMessage } from '@/lib/api-client';
import { USE_PREVIEW_STORES } from '@/lib/runtime-mode';
import { cn } from '@/lib/utils';

type Tone = 'warning' | 'info' | 'success' | 'danger' | 'neutral';

const TONE_DOTS: Record<Tone, string> = {
  warning: 'bg-warning',
  info: 'bg-primary',
  success: 'bg-success',
  danger: 'bg-danger',
  neutral: 'bg-text-tertiary',
};

// Keyed by string, not exhaustive: types added server-side later fall back to `neutral`.
const TYPE_TONES: Partial<Record<NotificationType | 'REPORT_DIGEST', Tone>> = {
  BUDGET_EXCEEDED: 'danger',
  BUDGET_NEAR_LIMIT: 'warning',
  SHOPPING_DUE: 'warning',
  EVENT_REMINDER: 'info',
  GOAL_DEADLINE: 'info',
  REPORT_DIGEST: 'info',
  SYSTEM: 'neutral',
};

interface BellItem {
  id: string;
  title: string;
  body: string;
  timeLabel: string;
  tone: Tone;
  linkPath: string | null;
  unread: boolean;
}

interface NotificationBellProps {
  /** Demo items, used only in preview/test mode. */
  notifications: DemoNotification[];
  notify: (message: string) => void;
  open: boolean;
  onToggle: () => void;
  onClose: () => void;
}

const isInAppPath = (path: string | null): path is string =>
  Boolean(path?.startsWith('/') && !path.startsWith('//'));

/** Header bell (D14): unread badge, newest notifications, mark read and open their link. */
export function NotificationBell({
  notifications,
  notify,
  open,
  onToggle,
  onClose,
}: NotificationBellProps) {
  const { user } = useAuth();
  const navigate = useNavigate();
  const bell = useNotificationBell(Boolean(user));
  const markRead = useMarkNotificationRead();
  const markAll = useMarkAllNotificationsRead();
  const [previewReadIds, setPreviewReadIds] = useState<ReadonlySet<string>>(() => new Set());
  const timeZone = user?.timezone ?? 'Asia/Ho_Chi_Minh';

  const items: BellItem[] = USE_PREVIEW_STORES
    ? notifications.map((item) => ({
        ...item,
        linkPath: item.linkPath ?? null,
        unread: !previewReadIds.has(item.id),
      }))
    : (bell.data?.data ?? []).map((item) => ({
        id: item.id,
        title: item.title,
        body: item.body,
        timeLabel: formatActivityTime(item.createdAt, timeZone),
        tone: TYPE_TONES[item.type] ?? 'neutral',
        linkPath: item.linkPath,
        unread: item.readAt === null,
      }));
  const unreadCount = USE_PREVIEW_STORES
    ? items.filter((item) => item.unread).length
    : (bell.data?.unreadCount ?? 0);

  const go = (to: string) => {
    onClose();
    navigate(to);
  };

  const openItem = (item: BellItem) => {
    onClose();
    if (item.unread) {
      if (USE_PREVIEW_STORES) setPreviewReadIds((ids) => new Set(ids).add(item.id));
      else markRead.mutate(item.id);
    }
    if (isInAppPath(item.linkPath)) navigate(item.linkPath);
  };

  const readAll = () => {
    const done = 'Đã đánh dấu tất cả thông báo là đã đọc.';
    if (USE_PREVIEW_STORES) {
      setPreviewReadIds(new Set(items.map((item) => item.id)));
      notify(done);
      return;
    }
    markAll.mutate(undefined, {
      onSuccess: () => notify(done),
      onError: (error) => notify(getApiErrorMessage(error)),
    });
  };

  const loading = !USE_PREVIEW_STORES && bell.isPending;
  const loadFailed = !USE_PREVIEW_STORES && bell.isError && !bell.data;

  return (
    // Phones anchor the popover to the whole header row so it stays on-screen.
    <div className="sm:relative">
      <button
        type="button"
        aria-label={`Thông báo, ${unreadCount} chưa đọc`}
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={onToggle}
        className="relative flex size-10 items-center justify-center rounded-full bg-white/85 text-navy-900 shadow-card backdrop-blur-sm transition-colors hover:bg-white"
      >
        <Bell className="size-[18px]" aria-hidden="true" />
        {unreadCount > 0 && (
          <span
            aria-hidden="true"
            className="absolute -right-1 -top-1 flex h-[18px] min-w-[18px] items-center justify-center rounded-pill bg-danger px-1 text-[10px] font-bold leading-none text-white ring-2 ring-white"
          >
            {unreadCount > 99 ? '99+' : unreadCount}
          </span>
        )}
      </button>

      {open && (
        <div
          role="dialog"
          aria-label="Thông báo"
          className="absolute right-0 top-12 z-50 w-[min(22rem,calc(100vw-2rem))] rounded-card border border-border bg-card p-2 shadow-popover"
        >
          <div className="flex items-center justify-between gap-2 px-2 pb-1.5 pt-1">
            <p className="font-display text-sm font-bold text-navy-950">Thông báo</p>
            <span className="rounded-pill bg-info-bg px-2 py-0.5 text-[10.5px] font-semibold text-info-text">
              {unreadCount} mới
            </span>
          </div>

          {loading ? (
            <p className="px-2 py-3 text-[12.5px] text-text-secondary">Đang tải thông báo…</p>
          ) : loadFailed ? (
            <div className="px-2 py-3">
              <p className="text-[12.5px] text-danger-text">Không thể tải thông báo.</p>
              <button
                type="button"
                onClick={() => void bell.refetch()}
                className="mt-1 text-[12px] font-semibold text-primary hover:underline"
              >
                Thử lại
              </button>
            </div>
          ) : items.length === 0 ? (
            <p className="px-2 py-3 text-[12.5px] text-text-secondary">Chưa có thông báo nào.</p>
          ) : (
            <ul className="max-h-[min(24rem,60vh)] space-y-0.5 overflow-y-auto">
              {items.map((item) => (
                <li key={item.id}>
                  <button
                    type="button"
                    onClick={() => openItem(item)}
                    className={cn(
                      'flex w-full items-start gap-2.5 rounded-inner px-2 py-2 text-left transition-colors hover:bg-surface-hover',
                      item.unread && 'bg-surface-subtle',
                    )}
                  >
                    <span
                      aria-hidden="true"
                      className={cn(
                        'mt-1.5 size-2 shrink-0 rounded-full',
                        TONE_DOTS[item.tone],
                        !item.unread && 'opacity-40',
                      )}
                    />
                    <span className="min-w-0 flex-1">
                      {item.unread ? (
                        <>
                          <span className="sr-only">Chưa đọc.</span>{' '}
                        </>
                      ) : null}
                      <span
                        className={cn(
                          'block text-[12.5px] text-navy-950',
                          item.unread ? 'font-semibold' : 'font-medium',
                        )}
                      >
                        {item.title}
                      </span>
                      <span className="mt-0.5 block text-[11.5px] leading-4 text-text-secondary">
                        {item.body}
                      </span>
                      <span className="mt-1 block text-[10.5px] text-text-tertiary">
                        {item.timeLabel}
                      </span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}

          <div className="mt-1 border-t border-border pt-1">
            <button
              type="button"
              onClick={readAll}
              disabled={unreadCount === 0 || markAll.isPending}
              className="w-full rounded-inner px-2 py-2 text-left text-[12px] font-semibold text-primary transition-colors hover:bg-info-bg disabled:pointer-events-none disabled:text-text-disabled"
            >
              Đánh dấu tất cả đã đọc
            </button>
            <div className="flex gap-1">
              <button
                type="button"
                onClick={() => go('/activity')}
                className="flex-1 rounded-inner px-2 py-2 text-left text-[12px] font-semibold text-navy-900 transition-colors hover:bg-surface-subtle"
              >
                Xem tất cả hoạt động
              </button>
              <button
                type="button"
                onClick={() => go('/settings?tab=notifications')}
                className="flex-1 rounded-inner px-2 py-2 text-right text-[12px] font-semibold text-navy-900 transition-colors hover:bg-surface-subtle"
              >
                Cài đặt thông báo
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
