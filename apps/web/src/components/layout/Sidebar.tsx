import { tr } from '@/lib/i18n';
import { useEffect, useState } from 'react';
import { NavLink } from 'react-router';
import {
  ArrowLeftRight,
  Boxes,
  CalendarDays,
  CalendarRange,
  ChartColumn,
  ChartPie,
  ChevronDown,
  HandCoins,
  History,
  House,
  Landmark,
  PanelLeftClose,
  PanelLeftOpen,
  PiggyBank,
  Plane,
  Settings,
  ShoppingBag,
  Target,
  TrendingUp,
  X,
  type LucideIcon,
} from 'lucide-react';
import { prefetchRoute } from '@/app/page-loaders';
import { BrandMark } from '@/components/brand/BrandMark';
import { MILO_IMAGES } from '@/components/milo/milo-images';
import { cn } from '@/lib/utils';

/** Warm a route chunk on hover, focus or touch intent; repeated calls dedupe. */
function prefetchHandlers(to: string) {
  return {
    onPointerEnter: () => {
      void prefetchRoute(to);
    },
    onPointerDown: () => {
      void prefetchRoute(to);
    },
    onFocus: () => {
      void prefetchRoute(to);
    },
    onTouchStart: () => {
      void prefetchRoute(to);
    },
  };
}

interface SidebarProps {
  open: boolean;
  onClose: () => void;
}

type GroupKey = 'finance' | 'plan' | 'insight' | 'soon';

const COLLAPSE_KEY = 'finmate:sidebar-collapsed';

function readCollapsed(): boolean {
  try {
    return window.localStorage.getItem(COLLAPSE_KEY) === 'true';
  } catch {
    return false;
  }
}

export function Sidebar({ open, onClose }: SidebarProps) {
  const [openGroups, setOpenGroups] = useState<Record<GroupKey, boolean>>({
    finance: true,
    plan: true,
    insight: true,
    // Nothing in here can be used yet, so it starts folded.
    soon: false,
  });
  const [collapsed, setCollapsed] = useState(readCollapsed);

  useEffect(() => {
    try {
      window.localStorage.setItem(COLLAPSE_KEY, String(collapsed));
    } catch {
      // Preference is best-effort only.
    }
  }, [collapsed]);

  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (event: globalThis.KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [open, onClose]);

  const toggleGroup = (key: GroupKey) =>
    setOpenGroups((current) => ({ ...current, [key]: !current[key] }));

  const itemClass =
    'group flex h-11 w-full items-center gap-2.5 rounded-control px-2.5 text-[13.5px] font-medium transition-colors lg:h-8';
  const idleClass = 'text-sidebar-text hover:bg-sidebar-hover hover:text-sidebar-strong';
  const iconSlotClass = 'flex size-7 shrink-0 items-center justify-center';

  const renderNavLink = (to: string, label: string, Icon: LucideIcon, end = true) => (
    <NavLink
      key={to}
      to={to}
      end={end}
      aria-label={label}
      title={label}
      onClick={onClose}
      {...prefetchHandlers(to)}
      className={({ isActive }) =>
        cn(
          itemClass,
          isActive ? 'nav-active text-sidebar-strong' : idleClass,
          collapsed && 'lg:justify-center lg:px-0',
        )
      }
    >
      {({ isActive }) => (
        <>
          <span className={cn(iconSlotClass, isActive && 'nav-active-icon')}>
            <Icon className="size-[18px]" strokeWidth={1.8} aria-hidden="true" />
          </span>
          <span className={cn('min-w-0 flex-1 truncate text-left', collapsed && 'lg:sr-only')}>
            {label}
          </span>
        </>
      )}
    </NavLink>
  );

  const renderSoon = (label: string, Icon: LucideIcon) => (
    <button
      key={label}
      type="button"
      disabled
      title={tr('Sắp ra mắt')}
      aria-label={tr('{0}, sắp ra mắt', label)}
      className={cn(itemClass, 'text-sidebar-muted', collapsed && 'lg:justify-center lg:px-0')}
    >
      <span className={iconSlotClass}>
        <Icon className="size-[18px]" strokeWidth={1.8} aria-hidden="true" />
      </span>
      <span className={cn('min-w-0 flex-1 truncate text-left', collapsed && 'lg:sr-only')}>
        {label}
      </span>
    </button>
  );

  const renderGroupHeader = (key: GroupKey, label: string) => (
    <button
      type="button"
      onClick={() => toggleGroup(key)}
      aria-expanded={openGroups[key]}
      className={cn(
        'mt-1.5 flex h-11 w-full items-center gap-1 rounded-control px-2.5 text-[11.5px] font-semibold text-sidebar-muted transition-colors hover:text-sidebar-strong lg:h-7',
        collapsed && 'lg:hidden',
      )}
    >
      <span className="min-w-0 flex-1 truncate text-left">{label}</span>
      <ChevronDown
        className={cn(
          'size-3.5 shrink-0 transition-transform duration-150',
          !openGroups[key] && '-rotate-90',
        )}
        aria-hidden="true"
      />
    </button>
  );

  const groupItemsClass = cn('mt-0.5 space-y-0.5 pl-1');

  return (
    <>
      {open && (
        <div
          className="fixed inset-0 z-30 bg-[var(--scrim)] lg:hidden"
          onClick={onClose}
          aria-hidden="true"
        />
      )}

      <aside
        aria-label={tr('Điều hướng chính')}
        className={cn(
          'sidebar-surface fixed inset-y-0 left-0 z-40 flex w-[280px] max-w-[84vw] flex-col overflow-hidden text-sidebar-strong transition-transform duration-200 ease-out lg:sticky lg:inset-y-auto lg:left-auto lg:top-0 lg:z-auto lg:h-screen lg:max-w-none lg:shrink-0 lg:translate-x-0 lg:rounded-none',
          collapsed ? 'lg:w-[76px]' : 'lg:w-[264px]',
          open ? 'translate-x-0' : '-translate-x-full',
        )}
      >
        <button
          type="button"
          onClick={onClose}
          aria-label={tr('Đóng menu')}
          className="absolute right-2.5 top-4 z-10 flex size-11 items-center justify-center rounded-control text-sidebar-text hover:bg-sidebar-hover hover:text-sidebar-strong lg:hidden"
        >
          <X className="size-5" aria-hidden="true" />
        </button>

        <div
          className={cn(
            'flex items-center gap-2.5 px-5 pb-3 pt-4',
            collapsed && 'lg:flex-col lg:gap-2.5 lg:px-2',
          )}
        >
          <BrandMark className="size-9 shrink-0" />
          <div className={cn('min-w-0 flex-1', collapsed && 'lg:hidden')}>
            <p className="font-display text-[19px] font-bold leading-6 tracking-[-0.01em] text-sidebar-strong">
              FinMate
            </p>
            <p className="whitespace-nowrap text-[11px] leading-4 text-sidebar-muted">
              {tr('Tài chính cá nhân của bạn')}
            </p>
          </div>
          <button
            type="button"
            onClick={() => setCollapsed((value) => !value)}
            aria-label={collapsed ? tr('Mở rộng thanh điều hướng') : tr('Thu gọn thanh điều hướng')}
            aria-expanded={!collapsed}
            title={collapsed ? tr('Mở rộng thanh điều hướng') : tr('Thu gọn thanh điều hướng')}
            className="hidden size-9 shrink-0 items-center justify-center rounded-control text-sidebar-muted transition-colors hover:bg-sidebar-hover hover:text-sidebar-strong lg:flex"
          >
            {collapsed ? (
              <PanelLeftOpen className="size-[18px]" aria-hidden="true" />
            ) : (
              <PanelLeftClose className="size-[18px]" aria-hidden="true" />
            )}
          </button>
        </div>

        <nav
          aria-label={tr('Menu chính')}
          className={cn('scrollbar-none flex-1 overflow-y-auto px-3 pb-3', collapsed && 'lg:px-2')}
        >
          <NavLink
            to="/dashboard"
            end
            aria-label="Dashboard"
            title="Dashboard"
            onClick={onClose}
            {...prefetchHandlers('/dashboard')}
            className={({ isActive }) =>
              cn(
                itemClass,
                isActive ? 'nav-active text-sidebar-strong' : idleClass,
                collapsed && 'lg:justify-center lg:px-0',
              )
            }
          >
            {({ isActive }) => (
              <>
                <span className={cn(iconSlotClass, isActive && 'nav-active-icon')}>
                  <House className="size-[18px]" strokeWidth={1.8} aria-hidden="true" />
                </span>
                <span
                  className={cn('min-w-0 flex-1 truncate text-left', collapsed && 'lg:sr-only')}
                >
                  Dashboard
                </span>
              </>
            )}
          </NavLink>

          <NavLink
            to="/assistant"
            end
            onClick={onClose}
            {...prefetchHandlers('/assistant')}
            aria-label={tr('Trợ lý AI')}
            title={tr('Trợ lý AI')}
            className={({ isActive }) =>
              cn(
                'assistant-sidebar-card group mt-1.5 flex items-center gap-2.5 rounded-inner px-2.5 py-1.5',
                isActive && 'assistant-sidebar-card--active',
                collapsed && 'lg:justify-center lg:px-0',
              )
            }
          >
            <img
              src={MILO_IMAGES.welcome}
              alt=""
              aria-hidden="true"
              width={36}
              height={42}
              draggable={false}
              decoding="async"
              className="pointer-events-none h-[42px] w-9 shrink-0 select-none object-contain object-bottom"
            />
            <span className={cn('min-w-0 flex-1', collapsed && 'lg:sr-only')}>
              <span className="block font-display text-[14px] font-bold leading-5 text-sidebar-strong">
                {tr('Trợ lý AI')}
              </span>
              <span className="mt-0.5 block truncate text-[11.5px] leading-4 text-sidebar-text">
                {tr('Người bạn đồng hành tài chính')}
              </span>
            </span>
          </NavLink>

          <div>
            {renderGroupHeader('finance', tr('Tài chính'))}
            {openGroups.finance && (
              <div className={groupItemsClass}>
                {renderNavLink('/transactions', tr('Giao dịch'), ArrowLeftRight, false)}
                {renderNavLink('/budgets', tr('Ngân sách'), CalendarRange)}
                {renderNavLink('/accounts', tr('Tài khoản'), Landmark, false)}
              </div>
            )}
          </div>

          <div>
            {renderGroupHeader('plan', tr('Kế hoạch'))}
            {openGroups.plan && (
              <div className={groupItemsClass}>
                {renderNavLink('/calendar', tr('Lịch & Sự kiện'), CalendarDays)}
                {renderNavLink('/shopping', tr('Mua sắm'), ShoppingBag)}
                {renderNavLink('/goals', tr('Mục tiêu năm'), Target)}
                {renderNavLink('/savings', tr('Tiết kiệm'), PiggyBank, false)}
              </div>
            )}
          </div>

          <div>
            {renderGroupHeader('insight', tr('Phân tích'))}
            {openGroups.insight && (
              <div className={groupItemsClass}>
                {renderNavLink('/reports', tr('Báo cáo'), ChartColumn, false)}
                {renderNavLink('/financial', tr('Tổng quan tài chính'), ChartPie)}
                {renderNavLink('/forecast', tr('Dự báo'), TrendingUp)}
              </div>
            )}
          </div>

          <div>
            {renderGroupHeader('soon', tr('Sắp ra mắt'))}
            {openGroups.soon && (
              <div className={groupItemsClass}>
                {renderSoon(tr('Du lịch'), Plane)}
                {renderSoon(tr('Công nợ & Quỹ'), HandCoins)}
                {renderSoon(tr('Khoản khác'), Boxes)}
              </div>
            )}
          </div>
        </nav>

        {/* Outside the scroll area: always reachable, however short the window is. */}
        <nav
          aria-label={tr('Hoạt động và cài đặt')}
          className={cn(
            'space-y-0.5 border-t border-sidebar-border px-3 py-2',
            collapsed && 'lg:px-2',
          )}
        >
          {renderNavLink('/activity', tr('Hoạt động'), History)}
          {renderNavLink('/settings', tr('Cài đặt'), Settings)}
        </nav>
      </aside>
    </>
  );
}
