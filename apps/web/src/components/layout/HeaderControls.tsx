import { useEffect, useRef, useState } from 'react';
import { Bell, ChevronDown, Search } from 'lucide-react';
import type { DemoNotification } from '@/features/dashboard/types';
import { cn } from '@/lib/utils';

interface HeaderControlsProps {
  memberNames: [string, string];
  notifications: DemoNotification[];
  notify: (message: string) => void;
}

const AVATAR_TONES = ['avatar-tone-a', 'avatar-tone-b'];

const NOTIFICATION_TONES: Record<DemoNotification['tone'], string> = {
  warning: 'bg-warning',
  info: 'bg-primary',
  success: 'bg-success',
};

export function HeaderControls({ memberNames, notifications, notify }: HeaderControlsProps) {
  const [menuOpen, setMenuOpen] = useState(false);
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  const notificationsRef = useRef<HTMLDivElement>(null);
  const unreadCount = notifications.length;

  useEffect(() => {
    if (!menuOpen && !notificationsOpen) return;

    function handlePointerDown(event: MouseEvent) {
      const target = event.target as Node;
      if (menuRef.current && !menuRef.current.contains(target)) setMenuOpen(false);
      if (notificationsRef.current && !notificationsRef.current.contains(target)) {
        setNotificationsOpen(false);
      }
    }

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        setMenuOpen(false);
        setNotificationsOpen(false);
      }
    }

    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [menuOpen, notificationsOpen]);

  const initials = memberNames.map((name) => name.charAt(0).toUpperCase());

  const handleMenuAction = (label: string) => {
    setMenuOpen(false);
    notify(`${label} sẽ khả dụng sau khi có đăng nhập (Increment 1).`);
  };

  return (
    <div className="flex items-center gap-2 sm:gap-2.5">
      <button
        type="button"
        aria-label="Tìm kiếm"
        onClick={() => notify('Tìm kiếm sẽ hoạt động khi có dữ liệu giao dịch.')}
        className="flex size-10 items-center justify-center rounded-full bg-white/85 text-navy-900 shadow-card backdrop-blur-sm transition-colors hover:bg-white"
      >
        <Search className="size-[18px]" aria-hidden="true" />
      </button>

      <div className="relative" ref={notificationsRef}>
        <button
          type="button"
          aria-label={`Thông báo, ${unreadCount} chưa đọc`}
          aria-haspopup="true"
          aria-expanded={notificationsOpen}
          onClick={() => {
            setNotificationsOpen((value) => !value);
            setMenuOpen(false);
          }}
          className="relative flex size-10 items-center justify-center rounded-full bg-white/85 text-navy-900 shadow-card backdrop-blur-sm transition-colors hover:bg-white"
        >
          <Bell className="size-[18px]" aria-hidden="true" />
          {unreadCount > 0 && (
            <span
              aria-hidden="true"
              className="absolute -right-0.5 -top-0.5 flex size-[18px] items-center justify-center rounded-full bg-danger text-[10px] font-bold leading-none text-white ring-2 ring-white"
            >
              {unreadCount}
            </span>
          )}
        </button>

        {notificationsOpen && (
          <div
            role="dialog"
            aria-label="Thông báo"
            className="absolute right-0 top-12 z-50 w-[min(21rem,calc(100vw-2rem))] rounded-card border border-border bg-card p-2 shadow-popover"
          >
            <div className="flex items-center justify-between px-2 pb-1.5 pt-1">
              <p className="font-display text-sm font-bold text-navy-950">Thông báo</p>
              <span className="rounded-pill bg-info-bg px-2 py-0.5 text-[10.5px] font-semibold text-info-text">
                {unreadCount} mới
              </span>
            </div>
            <ul className="space-y-0.5">
              {notifications.map((item) => (
                <li key={item.id}>
                  <button
                    type="button"
                    onClick={() => {
                      setNotificationsOpen(false);
                      notify('Chi tiết thông báo sẽ ra mắt cùng module tương ứng.');
                    }}
                    className="flex w-full items-start gap-2.5 rounded-inner px-2 py-2 text-left transition-colors hover:bg-surface-subtle"
                  >
                    <span
                      aria-hidden="true"
                      className={cn(
                        'mt-1.5 size-2 shrink-0 rounded-full',
                        NOTIFICATION_TONES[item.tone],
                      )}
                    />
                    <span className="min-w-0 flex-1">
                      <span className="block text-[12.5px] font-semibold text-navy-950">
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
            <button
              type="button"
              onClick={() => {
                setNotificationsOpen(false);
                notify('Trung tâm thông báo đầy đủ sẽ ra mắt ở Increment 13.');
              }}
              className="mt-1 w-full rounded-inner px-2 py-2 text-center text-[12px] font-semibold text-primary transition-colors hover:bg-info-bg"
            >
              Xem tất cả thông báo
            </button>
          </div>
        )}
      </div>

      <div className="relative" ref={menuRef}>
        <button
          type="button"
          aria-label={`Tài khoản của ${memberNames[0]} và ${memberNames[1]}`}
          aria-haspopup="menu"
          aria-expanded={menuOpen}
          onClick={() => {
            setMenuOpen((value) => !value);
            setNotificationsOpen(false);
          }}
          className="flex h-10 items-center gap-1 rounded-pill bg-white/85 p-1 pr-2 shadow-card backdrop-blur-sm transition-colors hover:bg-white"
        >
          <span className="flex items-center" aria-hidden="true">
            {memberNames.map((name, index) => (
              <span
                key={name}
                className={cn(
                  'flex size-8 items-center justify-center rounded-full text-[11.5px] font-bold text-white ring-2 ring-white',
                  AVATAR_TONES[index % AVATAR_TONES.length],
                  index > 0 && '-ml-2',
                )}
              >
                {initials[index]}
              </span>
            ))}
          </span>
          <ChevronDown
            className={cn(
              'size-4 text-text-secondary transition-transform',
              menuOpen && 'rotate-180',
            )}
            aria-hidden="true"
          />
        </button>

        {menuOpen && (
          <div
            role="menu"
            aria-label="Tài khoản"
            className="absolute right-0 top-12 z-50 w-56 rounded-card border border-border bg-card p-1.5 shadow-popover"
          >
            <div className="px-2.5 pb-1.5 pt-1">
              <p className="text-[13px] font-semibold text-navy-950">
                {memberNames[0]} & {memberNames[1]}
              </p>
              <p className="mt-0.5 text-[11px] text-text-secondary">
                Không gian chung · Bản xem trước
              </p>
            </div>
            <div className="my-1 h-px bg-border" role="separator" />
            <button
              type="button"
              role="menuitem"
              onClick={() => handleMenuAction('Hồ sơ cá nhân')}
              className="flex h-9 w-full items-center rounded-inner px-2.5 text-left text-[13px] font-medium text-navy-900 transition-colors hover:bg-surface-subtle"
            >
              Hồ sơ cá nhân
            </button>
            <button
              type="button"
              role="menuitem"
              onClick={() => handleMenuAction('Cài đặt')}
              className="flex h-9 w-full items-center rounded-inner px-2.5 text-left text-[13px] font-medium text-navy-900 transition-colors hover:bg-surface-subtle"
            >
              Cài đặt
            </button>
            <div className="my-1 h-px bg-border" role="separator" />
            <button
              type="button"
              role="menuitem"
              onClick={() => handleMenuAction('Đăng xuất')}
              className="flex h-9 w-full items-center rounded-inner px-2.5 text-left text-[13px] font-medium text-danger-text transition-colors hover:bg-danger-bg"
            >
              Đăng xuất
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
