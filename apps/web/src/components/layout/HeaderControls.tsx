import { tr } from '@/lib/i18n';
import { useEffect, useRef, useState } from 'react';
import { ChevronDown } from 'lucide-react';
import { useNavigate } from 'react-router';
import { useAuth } from '@/features/auth/auth-context';
import type { DemoNotification } from '@/features/dashboard/types';
import { ConfirmDialog } from '@/features/goals/components/ConfirmDialog';
import { USE_PREVIEW_STORES } from '@/lib/runtime-mode';
import { cn } from '@/lib/utils';
import { GlobalSearch } from './GlobalSearch';
import { NotificationBell } from './NotificationBell';
import { QuickAddMenu } from './QuickAddMenu';
import { ThemeToggle } from '@/components/ui/theme-toggle';

interface HeaderControlsProps {
  displayName: string;
  notifications: DemoNotification[];
  notify: (message: string) => void;
}

type Panel = 'quick-add' | 'notifications' | 'account';

export function HeaderControls({ displayName, notifications, notify }: HeaderControlsProps) {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const [openPanel, setOpenPanel] = useState<Panel | null>(null);
  const [confirmSignOut, setConfirmSignOut] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const accountButtonRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!openPanel) return;

    function handlePointerDown(event: MouseEvent) {
      if (rootRef.current && !rootRef.current.contains(event.target as Node)) setOpenPanel(null);
    }

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') setOpenPanel(null);
    }

    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [openPanel]);

  const toggle = (panel: Panel) => setOpenPanel((current) => (current === panel ? null : panel));
  const closePanel = () => setOpenPanel(null);
  const initial = displayName.charAt(0).toUpperCase();
  const menuOpen = openPanel === 'account';

  const handleMenuNavigate = (to: string) => {
    closePanel();
    navigate(to);
  };

  const handleSignOut = () => {
    setConfirmSignOut(false);
    logout();
    navigate('/login', { replace: true });
  };

  return (
    <div ref={rootRef} className="relative flex items-center gap-2 sm:gap-2.5">
      <GlobalSearch />

      <QuickAddMenu
        open={openPanel === 'quick-add'}
        onToggle={() => toggle('quick-add')}
        onClose={closePanel}
      />

      <NotificationBell
        notifications={notifications}
        notify={notify}
        open={openPanel === 'notifications'}
        onToggle={() => toggle('notifications')}
        onClose={closePanel}
      />

      <ThemeToggle
        onSaveError={() =>
          notify(tr('Chưa lưu được giao diện vào tài khoản. Hãy thử đổi lại sau.'))
        }
      />

      <div className="relative">
        <button
          ref={accountButtonRef}
          type="button"
          aria-label={tr('Tài khoản của {0}', displayName)}
          aria-haspopup="menu"
          aria-expanded={menuOpen}
          onClick={() => toggle('account')}
          className="flex h-11 items-center gap-1 rounded-control border border-border bg-card p-1 pr-2 transition-colors hover:bg-surface-hover sm:h-10"
        >
          <span
            aria-hidden="true"
            className="avatar-tone-a flex size-8 items-center justify-center rounded-full text-[12px] font-bold"
          >
            {initial}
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
            aria-label={tr('Tài khoản')}
            className="enter-popover absolute right-0 top-12 z-50 w-60 rounded-card border border-border bg-card p-1.5 shadow-popover"
          >
            <div className="px-2.5 pb-1.5 pt-1">
              <p className="truncate text-[13px] font-semibold text-navy-950">{displayName}</p>
              {user?.email ? (
                <p className="mt-0.5 truncate text-[11.5px] text-text-secondary">{user.email}</p>
              ) : null}
              <p className="mt-0.5 text-[11px] text-text-tertiary">
                {USE_PREVIEW_STORES
                  ? tr('Tài khoản cá nhân · Bản xem trước')
                  : tr('Tài khoản cá nhân')}
              </p>
            </div>
            <div className="my-1 h-px bg-border" role="separator" />
            <button
              type="button"
              role="menuitem"
              onClick={() => handleMenuNavigate('/settings?tab=profile')}
              className="flex h-11 w-full items-center rounded-control px-2.5 text-left text-[13px] font-medium text-navy-900 transition-colors hover:bg-surface-subtle lg:h-9"
            >
              {tr('Hồ sơ cá nhân')}
            </button>
            <button
              type="button"
              role="menuitem"
              onClick={() => handleMenuNavigate('/settings')}
              className="flex h-11 w-full items-center rounded-control px-2.5 text-left text-[13px] font-medium text-navy-900 transition-colors hover:bg-surface-subtle lg:h-9"
            >
              {tr('Cài đặt')}
            </button>
            <div className="my-1 h-px bg-border" role="separator" />
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                closePanel();
                setConfirmSignOut(true);
              }}
              className="flex h-11 w-full items-center rounded-control px-2.5 text-left text-[13px] font-medium text-danger-text transition-colors hover:bg-danger-bg lg:h-9"
            >
              {tr('Đăng xuất')}
            </button>
          </div>
        )}
      </div>

      {confirmSignOut ? (
        <ConfirmDialog
          title={tr('Đăng xuất khỏi FinMate?')}
          description={tr(
            'Bạn sẽ cần đăng nhập lại để tiếp tục sử dụng FinMate trên thiết bị này.',
          )}
          confirmLabel={tr('Đăng xuất')}
          onConfirm={handleSignOut}
          onCancel={() => {
            setConfirmSignOut(false);
            // The menu item that opened the dialog is gone; return focus to the account button.
            accountButtonRef.current?.focus();
          }}
        />
      ) : null}
    </div>
  );
}
