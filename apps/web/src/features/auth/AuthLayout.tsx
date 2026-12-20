import type { ReactNode } from 'react';
import { useId } from 'react';
import {
  BadgeCheck,
  ChartNoAxesColumnIncreasing,
  Mic,
  PieChart,
  ShieldCheck,
  Sparkles,
  Tags,
  UserPlus,
  UserRound,
} from 'lucide-react';
import { Link } from 'react-router';
import { BrandMark } from '@/components/brand/BrandMark';
import { cn } from '@/lib/utils';
import { AuthSunriseBackdrop } from './AuthSunriseBackdrop';

export type AuthTab = 'login' | 'register';

interface AuthLayoutProps {
  activeTab: AuthTab;
  title: string;
  subtitle: string;
  children: ReactNode;
}

const FEATURES = [
  { icon: Mic, label: 'Ghi chi tiêu bằng giọng nói và trợ lý AI' },
  { icon: PieChart, label: 'Ngân sách, mục tiêu và dự báo rõ ràng' },
  { icon: ChartNoAxesColumnIncreasing, label: 'Theo dõi dòng tiền và tài sản mỗi ngày' },
  { icon: ShieldCheck, label: 'Dữ liệu tài chính cá nhân của riêng bạn' },
] as const;

const STATS = [
  { icon: ShieldCheck, value: '100%', label: 'Dữ liệu riêng tư' },
  { icon: Tags, value: '15', label: 'Danh mục chi tiêu' },
  { icon: Sparkles, value: '24/7', label: 'Trợ lý AI' },
] as const;

const AUTH_TABS = [
  { id: 'login', to: '/login', label: 'Đăng nhập', icon: UserRound },
  { id: 'register', to: '/register', label: 'Đăng ký', icon: UserPlus },
] as const;

/**
 * Auth layout — follows the supplied visual reference (sunrise valley scene,
 * statement + feature bullets + glass stats on the left, floating white auth
 * card on the right) while keeping FinMate's personal, non-couple positioning.
 */
export function AuthLayout({ activeTab, title, subtitle, children }: AuthLayoutProps) {
  const underlineId = useId().replace(/:/g, '');

  return (
    <div className="relative isolate min-h-screen overflow-hidden bg-[#1d2256]">
      <AuthSunriseBackdrop className="absolute inset-0 -z-20 h-full w-full" />
      <div
        aria-hidden="true"
        className="absolute inset-0 -z-10 bg-[linear-gradient(90deg,rgba(20,24,70,0.58)_0%,rgba(20,24,70,0.4)_30%,rgba(20,24,70,0.12)_55%,rgba(20,24,70,0.02)_72%,rgba(20,24,70,0.2)_100%)]"
      />
      <div
        aria-hidden="true"
        className="absolute inset-x-0 bottom-0 -z-10 h-1/3 bg-gradient-to-t from-[#11173f]/45 to-transparent lg:hidden"
      />

      <div className="mx-auto flex min-h-screen w-full max-w-[1800px] flex-col lg:grid lg:grid-cols-[minmax(0,1.1fr)_minmax(430px,0.9fr)]">
        <aside className="relative hidden min-h-screen flex-col justify-between gap-8 px-12 py-11 text-white lg:flex xl:px-16 xl:py-14 2xl:px-20">
          <div className="flex items-start gap-3.5">
            <BrandMark className="size-[58px] shrink-0 rounded-[17px] shadow-[0_12px_32px_rgba(17,24,64,0.35)]" />
            <div>
              <p className="font-display text-[34px] font-extrabold leading-none tracking-[-0.03em] text-white [text-shadow:0_2px_18px_rgba(18,22,62,0.4)]">
                FinMate
              </p>
              <p className="mt-2 text-[13px] font-medium leading-5 text-white/85 [text-shadow:0_1px_10px_rgba(18,22,62,0.45)]">
                Tài chính cá nhân, an tâm mỗi ngày
              </p>
            </div>
          </div>

          <div className="relative max-w-[660px]">
            <h2 className="font-display text-[32px] font-extrabold italic leading-[1.18] tracking-[-0.02em] text-white [text-shadow:0_3px_24px_rgba(18,22,62,0.52)] xl:text-[40px] 2xl:text-[46px]">
              <span className="block">Quản lý chi tiêu thông minh,</span>{' '}
              <span className="relative inline-block">
                sống chủ động mỗi ngày.
                <svg
                  viewBox="0 0 360 18"
                  preserveAspectRatio="none"
                  className="absolute -bottom-2.5 left-0 h-3 w-[88%]"
                  aria-hidden="true"
                  focusable="false"
                >
                  <defs>
                    <linearGradient id={`underline-${underlineId}`} x1="0" y1="0" x2="1" y2="0">
                      <stop offset="0%" stopColor="#ffd2a8" />
                      <stop offset="55%" stopColor="#ffb7d2" />
                      <stop offset="100%" stopColor="#c7b3ff" />
                    </linearGradient>
                  </defs>
                  <path
                    d="M4 11 C94 3 236 3 350 8 C362 9 340 14 318 13"
                    fill="none"
                    stroke={`url(#underline-${underlineId})`}
                    strokeWidth="4"
                    strokeLinecap="round"
                    opacity="0.95"
                  />
                  <path
                    d="M18 16 C108 10 204 10 286 13"
                    fill="none"
                    stroke="#ffe3c2"
                    strokeWidth="2"
                    strokeLinecap="round"
                    opacity="0.55"
                  />
                </svg>
              </span>
            </h2>

            <p className="mt-6 max-w-[540px] text-[14.5px] leading-6 text-white/90 [text-shadow:0_1px_12px_rgba(18,22,62,0.55)]">
              Ghi chi tiêu, lập ngân sách và biến mục tiêu tài chính thành hiện thực — tất cả trong
              một ứng dụng của riêng bạn.
            </p>

            <ul className="mt-7 space-y-3.5">
              {FEATURES.map(({ icon: Icon, label }) => (
                <li key={label} className="flex items-center gap-3.5">
                  <span
                    aria-hidden="true"
                    className="flex size-10 shrink-0 items-center justify-center rounded-full border border-white/20 bg-[#4f7df3]/45 text-white shadow-[0_6px_18px_rgba(26,34,96,0.28)] backdrop-blur-md"
                  >
                    <Icon className="size-[19px]" strokeWidth={2.1} />
                  </span>
                  <span className="text-[14.5px] font-semibold leading-5 text-white/95 [text-shadow:0_1px_12px_rgba(18,22,62,0.6)]">
                    {label}
                  </span>
                </li>
              ))}
            </ul>
          </div>

          <div className="grid max-w-[580px] grid-cols-3 divide-x divide-white/15 rounded-[22px] border border-white/15 bg-[#1b2555]/35 px-2 py-4 shadow-[0_18px_50px_rgba(12,18,48,0.28)] backdrop-blur-md">
            {STATS.map(({ icon: Icon, value, label }) => (
              <div key={label} className="flex flex-col items-center gap-1 px-3 text-center">
                <div className="flex items-center gap-2">
                  <Icon
                    className="size-[18px] shrink-0 text-white/90"
                    strokeWidth={2.2}
                    aria-hidden="true"
                  />
                  <span className="font-display text-[20px] font-bold leading-6 tracking-[-0.01em] text-white">
                    {value}
                  </span>
                </div>
                <span className="text-[11.5px] leading-4 text-white/72">{label}</span>
              </div>
            ))}
          </div>
        </aside>

        <main className="flex min-h-screen items-center justify-center px-4 py-6 sm:px-6 sm:py-10 lg:px-8 xl:px-12">
          <div className="w-full max-w-[500px]">
            <div className="rounded-[30px] border border-white/70 bg-[linear-gradient(180deg,rgba(255,255,255,0.98)_0%,rgba(248,247,255,0.97)_100%)] p-6 shadow-[0_28px_80px_rgba(13,19,58,0.34)] backdrop-blur-xl sm:p-8 lg:p-9">
              <div className="flex flex-col items-center text-center">
                <div className="relative">
                  <span
                    aria-hidden="true"
                    className="absolute inset-1 -z-10 rounded-[20px] bg-primary/25 blur-xl"
                  />
                  <BrandMark className="size-[60px] drop-shadow-[0_8px_18px_rgba(79,125,243,0.28)]" />
                </div>
                <p className="mt-2.5 font-display text-[29px] font-extrabold leading-9 tracking-[-0.03em] text-navy-950">
                  FinMate
                </p>
              </div>

              <div className="mt-3 text-center">
                <h1 className="font-display text-[25px] font-bold leading-8 tracking-[-0.02em] text-navy-950 sm:text-[27px]">
                  {title}
                </h1>
                <p className="mx-auto mt-1.5 max-w-[370px] text-[13.5px] leading-5 text-text-secondary">
                  {subtitle}
                </p>
              </div>

              <nav
                aria-label="Chuyển giữa đăng nhập và đăng ký"
                className="mt-5 grid grid-cols-2 gap-1.5 rounded-[18px] bg-[#eef0fb] p-1.5"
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
                        'flex h-11 items-center justify-center gap-2 rounded-[14px] text-sm font-bold transition-all duration-150',
                        isActive
                          ? tab.id === 'login'
                            ? 'bg-[linear-gradient(135deg,#4f7df3_0%,#7c5cf0_100%)] text-white shadow-[0_8px_20px_rgba(79,125,243,0.32)]'
                            : 'bg-[linear-gradient(135deg,#16a779_0%,#0e9384_100%)] text-white shadow-[0_8px_20px_rgba(14,147,132,0.3)]'
                          : 'text-text-secondary hover:bg-white/75 hover:text-navy-950',
                      )}
                    >
                      <Icon className="size-[17px]" strokeWidth={2.2} aria-hidden="true" />
                      {tab.label}
                    </Link>
                  );
                })}
              </nav>

              <div className="mt-5">{children}</div>

              <div className="mt-6 flex items-center justify-center gap-2 rounded-[14px] border border-[#e5e8f6] bg-[#f3f5fd] px-3.5 py-2.5 text-center text-[11.5px] font-medium leading-4 text-text-secondary">
                <BadgeCheck className="size-4 shrink-0 text-primary" aria-hidden="true" />
                Bản xem trước · Dữ liệu demo chỉ lưu trên trình duyệt này
              </div>
            </div>
          </div>
        </main>
      </div>
    </div>
  );
}
