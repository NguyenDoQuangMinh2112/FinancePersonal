import { tr } from '@/lib/i18n';
import { useState } from 'react';
import { Bell } from 'lucide-react';
import { useNavigate } from 'react-router';
import type { MiloMood } from '@finmate/contracts';
import { MiloMascot } from '@/components/milo/MiloMascot';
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

interface BellItem {
  id: string;
  title: string;
  body: string;
  timeLabel: string;
  miloMood: MiloMood;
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
        miloMood: 'happy' as MiloMood,
        linkPath: item.linkPath ?? null,
        unread: !previewReadIds.has(item.id),
      }))
    : (bell.data?.data ?? []).map((item) => ({
        id: item.id,
        title: item.title,
        body: item.body,
        timeLabel: formatActivityTime(item.createdAt, timeZone),
        miloMood: item.miloMood,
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
    const done = tr('Đã đánh dấu tất cả thông báo là đã đọc.');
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
        aria-label={tr('Thông báo, {0} chưa đọc', unreadCount)}
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={onToggle}
        className="relative flex size-11 items-center justify-center rounded-control border border-border bg-card text-navy-900 transition-colors hover:bg-surface-hover sm:size-10"
      >
        <Bell className="size-[18px]" aria-hidden="true" />
        {unreadCount > 0 && (
          <span
            aria-hidden="true"
            className="absolute -right-1 -top-1 flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-danger px-1 text-[11px] font-bold leading-none text-danger-foreground ring-2 ring-card"
          >
            {unreadCount > 99 ? '99+' : unreadCount}
          </span>
        )}
      </button>

      {open && (
        <div
          role="dialog"
          aria-label={tr('Thông báo')}
          className="enter-popover absolute right-0 top-12 z-50 w-[min(22rem,calc(100vw-2rem))] rounded-card border border-border bg-card p-2 shadow-popover"
        >
          <div className="flex items-center justify-between gap-2 px-2 pb-1.5 pt-1">
            <p className="font-display text-sm font-bold text-navy-950">{tr('Thông báo')}</p>
            <span className="text-[12px] font-medium text-text-secondary tabular-nums">
              {tr('{0} mới', unreadCount)}
            </span>
          </div>

          {loading ? (
            <p className="px-2 py-3 text-[12.5px] text-text-secondary">
              {tr('Đang tải thông báo…')}
            </p>
          ) : loadFailed ? (
            <div className="px-2 py-3">
              <p className="text-[12.5px] text-danger-text">{tr('Không thể tải thông báo.')}</p>
              <button
                type="button"
                onClick={() => void bell.refetch()}
                className="mt-1 text-[12px] font-semibold text-primary hover:underline"
              >
                {tr('Thử lại')}
              </button>
            </div>
          ) : items.length === 0 ? (
            <p className="px-2 py-3 text-[12.5px] text-text-secondary">
              {tr('Chưa có thông báo nào.')}
            </p>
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
                      className={cn('mt-0.5 shrink-0', !item.unread && 'opacity-60')}
                    >
                      <MiloMascot mood={item.miloMood} size="sm" still />
                    </span>
                    <span className="min-w-0 flex-1">
                      {item.unread ? (
                        <>
                          <span className="sr-only">{tr('Chưa đọc.')}</span>{' '}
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
                      <span className="mt-1 block text-[11px] text-text-tertiary">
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
              className="w-full rounded-inner px-2 py-2 text-left text-[12px] font-semibold text-primary transition-colors hover:bg-info-bg disabled:bg-transparent disabled:text-text-disabled"
            >
              {tr('Đánh dấu tất cả đã đọc')}
            </button>
            <div className="flex gap-1">
              <button
                type="button"
                onClick={() => go('/activity')}
                className="flex-1 rounded-inner px-2 py-2 text-left text-[12px] font-semibold text-navy-900 transition-colors hover:bg-surface-subtle"
              >
                {tr('Xem tất cả hoạt động')}
              </button>
              <button
                type="button"
                onClick={() => go('/settings?tab=notifications')}
                className="flex-1 rounded-inner px-2 py-2 text-right text-[12px] font-semibold text-navy-900 transition-colors hover:bg-surface-subtle"
              >
                {tr('Cài đặt thông báo')}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
