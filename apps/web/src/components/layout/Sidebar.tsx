import { useState } from 'react';
import { NavLink } from 'react-router';
import {
  ArrowLeftRight,
  Boxes,
  CalendarDays,
  CalendarRange,
  ChartColumn,
  ChevronDown,
  ClipboardList,
  HandCoins,
  Heart,
  House,
  Landmark,
  LayoutGrid,
  PiggyBank,
  Plane,
  Settings,
  ShoppingBag,
  Sparkles,
  Target,
  Wallet,
  X,
  type LucideIcon,
} from 'lucide-react';
import { prefetchRoute } from '@/app/page-loaders';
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
  notify: (message: string) => void;
}

type GroupKey = 'finance' | 'plan' | 'goals' | 'other';

function BrandMark() {
  return (
    <svg viewBox="0 0 40 40" className="h-10 w-10" aria-hidden="true" focusable="false">
      <defs>
        <linearGradient id="brand-finmate" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#4f7df3" />
          <stop offset="55%" stopColor="#7c8cf8" />
          <stop offset="100%" stopColor="#35b997" />
        </linearGradient>
      </defs>
      <rect x="2" y="2" width="36" height="36" rx="12" fill="url(#brand-finmate)" />
      <path
        d="M13 28V13.5C13 12.67 13.67 12 14.5 12H26"
        fill="none"
        stroke="#ffffff"
        strokeWidth="3.2"
        strokeLinecap="round"
      />
      <path
        d="M15 20.2H23.5"
        fill="none"
        stroke="#ffffff"
        strokeWidth="3.2"
        strokeLinecap="round"
      />
      <circle cx="27.2" cy="26.6" r="3.1" fill="#e8f8f2" />
    </svg>
  );
}

function SidebarArt() {
  return (
    <div className="relative mt-auto h-[132px] shrink-0 overflow-hidden">
      <svg
        viewBox="0 0 264 132"
        preserveAspectRatio="xMidYMax slice"
        className="absolute inset-0 h-full w-full"
        aria-hidden="true"
        focusable="false"
      >
        <defs>
          <linearGradient id="sidebar-glow" x1="0" y1="1" x2="1" y2="0">
            <stop offset="0%" stopColor="#3f5f9f" stopOpacity="0" />
            <stop offset="100%" stopColor="#6d8fd8" stopOpacity="0.5" />
          </linearGradient>
        </defs>
        <ellipse cx="140" cy="108" rx="160" ry="62" fill="url(#sidebar-glow)" opacity="0.55" />
        <path
          d="M0 100 L30 80 L56 92 L92 64 L122 86 L154 66 L188 88 L222 70 L264 92 L264 132 L0 132 Z"
          fill="#2c4678"
          opacity="0.8"
        />
        <path
          d="M0 112 L42 92 L78 108 L116 84 L152 104 L190 88 L228 106 L264 92 L264 132 L0 132 Z"
          fill="#21365f"
        />
        <path
          d="M0 124 L50 106 L94 120 L140 102 L186 120 L230 108 L264 120 L264 132 L0 132 Z"
          fill="#16274a"
        />
        <path d="M226 84 L236 104 L230 104 L243 124 L209 124 L222 104 L216 104 Z" fill="#0f1f3d" />
        <path
          d="M58 96 L66 112 L61 112 L71 128 L45 128 L55 112 L50 112 Z"
          fill="#0f1f3d"
          opacity="0.9"
        />
      </svg>
      <div className="absolute inset-x-0 bottom-3.5 text-center font-display text-[14.5px] font-semibold italic leading-snug text-white/90 drop-shadow-[0_2px_6px_rgba(10,18,40,0.55)]">
        Hiểu tiền của bạn,
        <br />
        sống chủ động hơn ✦
      </div>
    </div>
  );
}

export function Sidebar({ open, onClose, notify }: SidebarProps) {
  const [openGroups, setOpenGroups] = useState<Record<GroupKey, boolean>>({
    finance: true,
    plan: true,
    goals: true,
    other: true,
  });

  const toggleGroup = (key: GroupKey) =>
    setOpenGroups((current) => ({ ...current, [key]: !current[key] }));

  const comingSoon = (label: string) => notify(`Màn hình ${label} sẽ ra mắt ở bước tiếp theo.`);

  const itemClass =
    'group flex h-10 w-full items-center gap-2.5 rounded-inner px-2.5 text-[13px] font-medium transition-colors';
  const idleClass = 'text-sidebar-text hover:bg-sidebar-hover hover:text-white';
  const iconSlotClass = 'flex size-7 shrink-0 items-center justify-center rounded-control';

  const renderLink = (label: string, Icon: LucideIcon) => (
    <button
      key={label}
      type="button"
      onClick={() => comingSoon(label)}
      className={cn(itemClass, idleClass)}
    >
      <span className={iconSlotClass}>
        <Icon className="size-[18px]" strokeWidth={1.9} aria-hidden="true" />
      </span>
      <span className="min-w-0 flex-1 truncate text-left">{label}</span>
    </button>
  );

  const renderNavLink = (to: string, label: string, Icon: LucideIcon, end = true) => (
    <NavLink
      key={to}
      to={to}
      end={end}
      onClick={onClose}
      {...prefetchHandlers(to)}
      className={({ isActive }) => cn(itemClass, isActive ? 'nav-active text-white' : idleClass)}
    >
      {({ isActive }) => (
        <>
          <span className={cn(iconSlotClass, isActive && 'nav-active-icon')}>
            <Icon className="size-[18px]" strokeWidth={1.9} aria-hidden="true" />
          </span>
          <span className="min-w-0 flex-1 truncate text-left">{label}</span>
        </>
      )}
    </NavLink>
  );

  const renderSoon = (label: string, Icon: LucideIcon) => (
    <button
      key={label}
      type="button"
      disabled
      title="Sắp ra mắt"
      className={cn(itemClass, 'cursor-default text-sidebar-muted')}
    >
      <span className={iconSlotClass}>
        <Icon className="size-[18px]" strokeWidth={1.9} aria-hidden="true" />
      </span>
      <span className="min-w-0 flex-1 truncate text-left">{label}</span>
      <span className="shrink-0 rounded-pill bg-white/10 px-1.5 py-0.5 text-[9px] font-semibold leading-none text-white/60">
        Sắp ra mắt
      </span>
    </button>
  );

  const renderGroupHeader = (key: GroupKey, label: string, Icon: LucideIcon) => (
    <button
      type="button"
      onClick={() => toggleGroup(key)}
      aria-expanded={openGroups[key]}
      className={cn(itemClass, idleClass)}
    >
      <span className={iconSlotClass}>
        <Icon className="size-[18px]" strokeWidth={1.9} aria-hidden="true" />
      </span>
      <span className="min-w-0 flex-1 truncate text-left">{label}</span>
      <ChevronDown
        className={cn(
          'size-4 shrink-0 text-sidebar-muted transition-transform duration-200',
          !openGroups[key] && '-rotate-90',
        )}
        aria-hidden="true"
      />
    </button>
  );

  return (
    <>
      {open && (
        <div
          className="fixed inset-0 z-30 bg-navy-950/45 backdrop-blur-[2px] lg:hidden"
          onClick={onClose}
          aria-hidden="true"
        />
      )}

      <aside
        aria-label="Điều hướng chính"
        className={cn(
          'sidebar-surface fixed inset-y-0 left-0 z-40 flex w-[264px] max-w-[84vw] flex-col overflow-hidden rounded-r-modal text-white transition-transform duration-300 ease-out lg:sticky lg:inset-y-auto lg:left-auto lg:top-0 lg:z-auto lg:h-screen lg:shrink-0 lg:translate-x-0',
          open ? 'translate-x-0' : '-translate-x-full',
        )}
      >
        <button
          type="button"
          onClick={onClose}
          aria-label="Đóng menu"
          className="absolute right-3 top-5 z-10 flex size-9 items-center justify-center rounded-control text-white/80 hover:bg-sidebar-hover hover:text-white lg:hidden"
        >
          <X className="size-5" aria-hidden="true" />
        </button>

        <div className="flex flex-col items-center px-4 pb-4 pt-6">
          <BrandMark />
          <p className="mt-1.5 font-display text-[22px] font-bold leading-7 tracking-[-0.01em] text-white">
            FinMate
          </p>
          <p className="mt-0.5 text-[11px] font-medium text-white/60">Tài chính cá nhân của bạn</p>
        </div>

        <nav aria-label="Menu chính" className="scrollbar-none flex-1 overflow-y-auto px-3.5 pb-2">
          <NavLink
            to="/dashboard"
            end
            onClick={onClose}
            {...prefetchHandlers('/dashboard')}
            className={({ isActive }) =>
              cn(itemClass, isActive ? 'nav-active text-white' : idleClass)
            }
          >
            {({ isActive }) => (
              <>
                <span className={cn(iconSlotClass, isActive && 'nav-active-icon')}>
                  <House className="size-[18px]" strokeWidth={2} aria-hidden="true" />
                </span>
                <span className="min-w-0 flex-1 truncate text-left">Dashboard</span>
              </>
            )}
          </NavLink>

          <NavLink
            to="/assistant"
            end
            onClick={onClose}
            {...prefetchHandlers('/assistant')}
            className={({ isActive }) =>
              cn(itemClass, isActive ? 'nav-active text-white' : idleClass)
            }
          >
            {({ isActive }) => (
              <>
                <span className={cn(iconSlotClass, isActive && 'nav-active-icon')}>
                  <Sparkles className="size-[18px]" strokeWidth={2} aria-hidden="true" />
                </span>
                <span className="min-w-0 flex-1 truncate text-left">Trợ lý AI</span>
                <span className="shrink-0 rounded-pill bg-white/10 px-1.5 py-0.5 text-[9px] font-semibold leading-none text-white/70">
                  Mới
                </span>
              </>
            )}
          </NavLink>

          <div className="mt-2">
            {renderGroupHeader('finance', 'Tài chính', Wallet)}
            {openGroups.finance && (
              <div className="mt-0.5 space-y-0.5 pl-3">
                {renderLink('Giao dịch', ArrowLeftRight)}
                <NavLink
                  to="/budgets"
                  end
                  onClick={onClose}
                  {...prefetchHandlers('/budgets')}
                  className={({ isActive }) =>
                    cn(itemClass, isActive ? 'nav-active text-white' : idleClass)
                  }
                >
                  {({ isActive }) => (
                    <>
                      <span className={cn(iconSlotClass, isActive && 'nav-active-icon')}>
                        <CalendarRange
                          className="size-[18px]"
                          strokeWidth={1.9}
                          aria-hidden="true"
                        />
                      </span>
                      <span className="min-w-0 flex-1 truncate text-left">Ngân sách</span>
                    </>
                  )}
                </NavLink>
                {renderLink('Tài khoản', Landmark)}
                {renderLink('Báo cáo', ChartColumn)}
              </div>
            )}
          </div>

          <div className="mt-2">
            {renderGroupHeader('plan', 'Kế hoạch', ClipboardList)}
            {openGroups.plan && (
              <div className="mt-0.5 space-y-0.5 pl-3">
                {renderNavLink('/calendar', 'Lịch & Sự kiện', CalendarDays)}
                {renderNavLink('/shopping', 'Mua sắm', ShoppingBag)}
                {renderSoon('Du lịch', Plane)}
                <div className="pt-0.5">
                  {renderGroupHeader('goals', 'Mục tiêu', Heart)}
                  {openGroups.goals && (
                    <div className="mt-0.5 space-y-0.5 pl-3">
                      {renderNavLink('/goals', 'Mục tiêu năm', Target)}
                      {renderNavLink('/savings', 'Tiết kiệm', PiggyBank, false)}
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>

          <div className="mt-2">
            {renderGroupHeader('other', 'Khác', LayoutGrid)}
            {openGroups.other && (
              <div className="mt-0.5 space-y-0.5 pl-3">
                {renderSoon('Công nợ & Quỹ', HandCoins)}
                {renderSoon('Khoản khác', Boxes)}
              </div>
            )}
          </div>

          <NavLink
            to="/settings"
            onClick={onClose}
            {...prefetchHandlers('/settings')}
            className={({ isActive }) =>
              cn(itemClass, isActive ? 'nav-active text-white' : idleClass)
            }
          >
            {({ isActive }) => (
              <>
                <span className={cn(iconSlotClass, isActive && 'nav-active-icon')}>
                  <Settings className="size-[18px]" strokeWidth={2} aria-hidden="true" />
                </span>
                <span className="min-w-0 flex-1 truncate text-left">Cài đặt</span>
              </>
            )}
          </NavLink>
        </nav>

        <SidebarArt />
      </aside>
    </>
  );
}
