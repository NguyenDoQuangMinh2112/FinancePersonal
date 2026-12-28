import { LanguageSwitch } from '@/components/ui/language-switch';
import { tr } from '@/lib/i18n';
import type { ReactNode } from 'react';
import {
  BadgeCheck,
  ChartNoAxesColumnIncreasing,
  Mic,
  PieChart,
  ShieldCheck,
  UserPlus,
  UserRound,
} from 'lucide-react';
import { Link } from 'react-router';
import { BrandLogo, BrandMark } from '@/components/brand/BrandMark';
import { USE_PREVIEW_STORES } from '@/lib/runtime-mode';
import { cn } from '@/lib/utils';

export type AuthTab = 'login' | 'register';

interface AuthLayoutProps {
  activeTab: AuthTab;
  title: string;
  subtitle: string;
  children: ReactNode;
}

const FEATURES = [
  { icon: Mic, label: tr('Ghi chi tiêu bằng giọng nói và trợ lý AI') },
  { icon: PieChart, label: tr('Ngân sách, mục tiêu và dự báo rõ ràng') },
  { icon: ChartNoAxesColumnIncreasing, label: tr('Theo dõi dòng tiền và tài sản mỗi ngày') },
  { icon: ShieldCheck, label: tr('Dữ liệu tài chính cá nhân của riêng bạn') },
] as const;

const AUTH_TABS = [
  { id: 'login', to: '/login', label: tr('Đăng nhập'), icon: UserRound },
  { id: 'register', to: '/register', label: tr('Đăng ký'), icon: UserPlus },
] as const;

/**
 * Auth layout: a flat editorial-ledger split screen. The navy left panel reads
 * like a ledger cover listing what the app does, and the right side
 * holds the paper auth card. No decorative backdrop, gradients or glass.
 */
export function AuthLayout({ activeTab, title, subtitle, children }: AuthLayoutProps) {
  return (
    <div className="app-canvas min-h-screen lg:grid lg:grid-cols-[minmax(0,1fr)_minmax(460px,0.84fr)]">
      <aside className="on-navy relative hidden flex-col justify-between gap-10 bg-[var(--sidebar-bg)] px-12 py-12 text-sidebar-strong lg:flex xl:px-16 xl:py-14 2xl:px-20">
        <div className="flex items-center gap-3">
          <BrandMark className="size-11 shrink-0" />
          <div>
            <p className="font-display text-[22px] font-bold leading-6 tracking-[-0.02em] text-sidebar-strong">
              FinMate
            </p>
            <p className="mt-1 text-[12.5px] leading-4 text-sidebar-strong/75">
              {tr('Tài chính cá nhân, an tâm mỗi ngày')}
            </p>
          </div>
        </div>

        <div className="max-w-[560px]">
          <h2 className="font-display text-[32px] font-bold leading-[1.2] tracking-[-0.025em] text-sidebar-strong xl:text-[38px]">
            {tr('Quản lý chi tiêu thông minh, sống chủ động mỗi ngày.')}
          </h2>
          <p className="mt-5 max-w-[500px] text-[14.5px] leading-6 text-sidebar-strong/80">
            {tr(
              'Ghi chi tiêu, lập ngân sách và biến mục tiêu tài chính thành kế hoạch rõ ràng. Mọi đề xuất từ Milo đều chờ bạn kiểm tra trước khi lưu.',
            )}
          </p>

          <ul className="mt-8 divide-y divide-sidebar-border border-y border-sidebar-border">
            {FEATURES.map(({ icon: Icon, label }) => (
              <li key={label} className="flex items-center gap-3.5 py-3.5">
                <Icon
                  className="size-5 shrink-0 text-sidebar-strong/80"
                  strokeWidth={1.8}
                  aria-hidden="true"
                />
                <span className="text-[14px] font-medium leading-5 text-sidebar-strong/90">
                  {label}
                </span>
              </li>
            ))}
          </ul>
        </div>

        <p className="max-w-[560px] text-[13px] leading-5 text-sidebar-strong/75">
          {tr('Có sẵn 15 danh mục thu chi. Mọi số tiền tính bằng VND.')}
        </p>
      </aside>

      <main className="flex min-h-screen items-center justify-center bg-background px-4 py-8 sm:px-8 lg:px-10">
        <div className="w-full max-w-[460px]">
          <div className="rounded-card border border-border bg-card p-6 sm:p-8">
            <div className="flex justify-center">
              <BrandLogo className="w-[220px]" />
            </div>

            <div className="mt-5 text-center">
              <h1 className="font-display text-[25px] font-bold leading-8 tracking-[-0.02em] text-navy-950 sm:text-[27px]">
                {title}
              </h1>
              <p className="mx-auto mt-1.5 max-w-[360px] text-[13.5px] leading-5 text-text-secondary">
                {subtitle}
              </p>
            </div>

            <div className="mt-4 flex justify-center">
              <LanguageSwitch />
            </div>

            <nav
              aria-label={tr('Chuyển giữa đăng nhập và đăng ký')}
              className="mt-6 grid grid-cols-2 gap-1 rounded-control border border-border bg-surface-subtle p-1"
            >
              {AUTH_TABS.map((tab) => {
                const isActive = activeTab === tab.id;
                const Icon = tab.icon;
                return (
                  <Link
                    key={tab.id}
                    to={tab.to}
                    aria-current={isActive ? 'page' : undefined}
                    className={cn(
                      'flex h-11 items-center justify-center gap-2 rounded-control text-sm font-semibold transition-colors',
                      isActive
                        ? 'bg-primary text-primary-foreground'
                        : 'text-text-secondary hover:bg-surface-hover hover:text-text-primary',
                    )}
                  >
                    <Icon className="size-4" strokeWidth={2} aria-hidden="true" />
                    {tab.label}
                  </Link>
                );
              })}
            </nav>

            <div className="mt-5">{children}</div>

            <div className="mt-6 flex items-start gap-2 rounded-control border border-border bg-surface-subtle px-3.5 py-3 text-[12px] leading-[18px] text-text-secondary">
              <BadgeCheck className="mt-px size-4 shrink-0 text-primary" aria-hidden="true" />
              <p>
                {USE_PREVIEW_STORES
                  ? tr('Bản xem trước · Dữ liệu demo chỉ lưu trên trình duyệt này')
                  : tr('Dữ liệu được đồng bộ với máy chủ FinMate')}
              </p>
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}
