import { useEffect, useRef, useState } from 'react';
import { zodResolver } from '@hookform/resolvers/zod';
import { CircleAlert, ClipboardList, LoaderCircle, Sparkles, Wallet } from 'lucide-react';
import { Controller, useForm } from 'react-hook-form';
import { Navigate, useNavigate } from 'react-router';
import { BrandMark } from '@/components/brand/BrandMark';
import { AlertBanner } from '@/components/ui/alert-banner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { MoneyInput } from '@/components/ui/money-input';
import { Select } from '@/components/ui/select';
import { useAuth } from './auth-context';
import { getAuthErrorDisplay, type AuthErrorDisplay } from './errors';
import {
  ACCOUNT_TYPE_OPTIONS,
  onboardingSchema,
  type OnboardingFormValues,
} from './onboarding-schema';
import { detectBrowserTimezone, timezoneOptionsWith } from './timezones';

const NEXT_STEPS = [
  { icon: Wallet, label: 'Ghi giao dịch đầu tiên' },
  { icon: ClipboardList, label: 'Đặt ngân sách tháng' },
  { icon: Sparkles, label: 'Thử Trợ lý AI' },
] as const;

/**
 * Onboarding — docs/DESIGN_SYSTEM.md §9.16: confirm profile, optionally add the
 * first account, then start at `/dashboard`. Already-onboarded users are sent
 * straight to the Dashboard.
 */
export function OnboardingPage() {
  const { user, completeOnboarding } = useAuth();
  const navigate = useNavigate();
  const [serverError, setServerError] = useState<AuthErrorDisplay | null>(null);
  const [skipping, setSkipping] = useState(false);
  const errorRef = useRef<HTMLDivElement>(null);

  const initialTimezone = user?.timezone ?? detectBrowserTimezone();
  const timezoneOptions = timezoneOptionsWith(initialTimezone);

  const {
    register,
    control,
    handleSubmit,
    trigger,
    getValues,
    formState: { errors, isSubmitting },
  } = useForm<OnboardingFormValues>({
    resolver: zodResolver(onboardingSchema),
    mode: 'onTouched',
    defaultValues: {
      displayName: user?.displayName ?? '',
      timezone: initialTimezone,
      accountName: '',
      accountType: 'CASH',
      openingBalance: '',
    },
  });

  useEffect(() => {
    document.title = 'Bắt đầu · FinMate';
  }, []);

  useEffect(() => {
    if (serverError) errorRef.current?.focus();
  }, [serverError]);

  if (!user) return null;
  if (user.onboarded) return <Navigate to="/dashboard" replace />;

  const busy = isSubmitting || skipping;

  const finish = async (includeAccount: boolean) => {
    setServerError(null);
    try {
      const values = getValues();
      const accountName = values.accountName.trim();
      await completeOnboarding({
        displayName: values.displayName,
        timezone: values.timezone,
        account:
          includeAccount && accountName
            ? {
                name: accountName,
                type: values.accountType,
                openingBalance: Number(values.openingBalance || '0'),
              }
            : undefined,
      });
      navigate('/dashboard', { replace: true });
    } catch (error) {
      const fallback = getAuthErrorDisplay(error);
      setServerError({ title: 'Không thể hoàn tất thiết lập', message: fallback.message });
    }
  };

  const onSubmit = handleSubmit((values) => {
    const accountName = values.accountName.trim();
    return finish(Boolean(accountName));
  });

  const handleSkip = async () => {
    const profileValid = await trigger(['displayName', 'timezone']);
    if (!profileValid) return;
    setSkipping(true);
    try {
      await finish(false);
    } finally {
      setSkipping(false);
    }
  };

  return (
    <div className="app-canvas min-h-screen">
      <div className="mx-auto flex min-h-screen w-full max-w-[860px] flex-col px-4 py-6 sm:px-6 sm:py-9">
        <header className="flex items-center gap-2.5 self-start">
          <BrandMark className="size-10" />
          <div>
            <p className="font-display text-[18px] font-semibold leading-6 tracking-[-0.01em] text-navy-950">
              FinMate
            </p>
            <p className="text-[11px] leading-4 text-text-secondary">Tài chính cá nhân</p>
          </div>
        </header>

        <main className="mx-auto mt-8 w-full max-w-[760px] flex-1 sm:mt-10">
          <section
            aria-labelledby="onboarding-welcome-heading"
            className="relative overflow-hidden rounded-card border border-[#f5d5ae] px-5 py-6 text-center shadow-card sm:px-8 sm:py-7"
            style={{
              backgroundImage:
                'radial-gradient(300px 160px at 88% 0%, rgba(245, 166, 36, 0.24), transparent 70%), radial-gradient(280px 160px at 8% 100%, rgba(53, 185, 151, 0.18), transparent 70%), linear-gradient(120deg, #fff4e5 0%, #fff8ef 52%, #fff1f5 100%)',
            }}
          >
            <svg
              aria-hidden="true"
              viewBox="0 0 200 200"
              className="pointer-events-none absolute -right-10 -top-12 size-48 opacity-45"
            >
              <circle cx="100" cy="100" r="86" fill="none" stroke="#f5c68c" strokeWidth="2" />
              <circle cx="100" cy="100" r="60" fill="none" stroke="#f8d8ae" strokeWidth="2" />
              <circle cx="100" cy="100" r="34" fill="none" stroke="#b8e8d8" strokeWidth="2" />
            </svg>

            <div className="relative">
              <span
                aria-hidden="true"
                className="mx-auto flex size-12 items-center justify-center rounded-inner bg-[linear-gradient(140deg,#f6a524_0%,#e07b1f_100%)] text-white shadow-[0_10px_22px_rgba(224,123,31,0.28)]"
              >
                <Sparkles className="size-6" strokeWidth={2} />
              </span>
              <p className="mt-3 text-[10.5px] font-semibold uppercase tracking-[0.08em] text-[#a55a08]">
                Thiết lập ban đầu
              </p>
              <h1
                id="onboarding-welcome-heading"
                className="mt-1 font-display text-[26px] font-extrabold leading-9 tracking-[-0.02em] text-navy-950 sm:text-[30px]"
              >
                Chào mừng đến với FinMate{' '}
                <span aria-hidden="true" className="inline-block">
                  👋
                </span>
              </h1>
              <p className="mt-1.5 text-sm leading-5 text-text-secondary">
                Quản lý chi tiêu thông minh, sống chủ động mỗi ngày!
              </p>
              <div className="mt-3.5 flex flex-wrap items-center justify-center gap-1.5 text-[11px] font-semibold">
                <span className="rounded-pill border border-[#f3d2a2] bg-white/75 px-2.5 py-1 text-[#a55a08]">
                  1 · Xác nhận hồ sơ
                </span>
                <span className="rounded-pill border border-[#f3d2a2] bg-white/75 px-2.5 py-1 text-[#a55a08]">
                  2 · Tài khoản đầu tiên
                </span>
                <span className="rounded-pill border border-[#b8e8d8] bg-white/75 px-2.5 py-1 text-success-text">
                  3 · Bắt đầu
                </span>
              </div>
            </div>
          </section>

          {serverError ? (
            <div ref={errorRef} tabIndex={-1} className="mt-6 outline-none">
              <AlertBanner tone="danger" title={serverError.title} role="alert">
                {serverError.message}
              </AlertBanner>
            </div>
          ) : null}

          <form noValidate onSubmit={onSubmit} className="mt-6 space-y-5">
            <section
              aria-labelledby="onboarding-profile-heading"
              className="rounded-card border border-border bg-card p-4 shadow-card sm:p-6"
            >
              <div>
                <h2
                  id="onboarding-profile-heading"
                  className="font-display text-[17px] font-bold leading-6 tracking-[-0.015em] text-navy-950"
                >
                  Xác nhận hồ sơ
                </h2>
                <p className="mt-0.5 text-[12.5px] leading-5 text-text-secondary">
                  Bạn có thể đổi tên hiển thị và múi giờ bất cứ lúc nào trong phần Cài đặt.
                </p>
              </div>

              <div className="mt-4 grid gap-4 sm:grid-cols-2">
                <div className="space-y-1.5 sm:col-span-2">
                  <Label htmlFor="onboarding-display-name">
                    Tên hiển thị{' '}
                    <span aria-hidden="true" className="text-danger">
                      *
                    </span>
                  </Label>
                  <Input
                    id="onboarding-display-name"
                    type="text"
                    autoComplete="name"
                    aria-required="true"
                    aria-invalid={errors.displayName ? true : undefined}
                    aria-describedby={
                      errors.displayName ? 'onboarding-display-name-error' : undefined
                    }
                    disabled={busy}
                    {...register('displayName')}
                  />
                  {errors.displayName ? (
                    <p
                      id="onboarding-display-name-error"
                      className="flex items-start gap-1.5 text-xs leading-4 text-danger-text"
                    >
                      <CircleAlert className="mt-px size-3.5 shrink-0" aria-hidden="true" />
                      <span>{errors.displayName.message}</span>
                    </p>
                  ) : null}
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="onboarding-timezone">Múi giờ</Label>
                  <Select
                    id="onboarding-timezone"
                    aria-invalid={errors.timezone ? true : undefined}
                    aria-describedby={errors.timezone ? 'onboarding-timezone-error' : undefined}
                    disabled={busy}
                    {...register('timezone')}
                  >
                    {timezoneOptions.map((option) => (
                      <option key={option.value} value={option.value}>
                        {option.label}
                      </option>
                    ))}
                  </Select>
                  {errors.timezone ? (
                    <p
                      id="onboarding-timezone-error"
                      className="flex items-start gap-1.5 text-xs leading-4 text-danger-text"
                    >
                      <CircleAlert className="mt-px size-3.5 shrink-0" aria-hidden="true" />
                      <span>{errors.timezone.message}</span>
                    </p>
                  ) : null}
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="onboarding-locale">Ngôn ngữ & tiền tệ</Label>
                  <Input
                    id="onboarding-locale"
                    type="text"
                    value="Tiếng Việt · VND (vi-VN)"
                    readOnly
                    aria-readonly="true"
                    className="bg-surface-subtle text-text-secondary"
                  />
                </div>
              </div>
            </section>

            <section
              aria-labelledby="onboarding-account-heading"
              className="rounded-card border border-border bg-card p-4 shadow-card sm:p-6"
            >
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <h2
                    id="onboarding-account-heading"
                    className="font-display text-[17px] font-bold leading-6 tracking-[-0.015em] text-navy-950"
                  >
                    Tài khoản đầu tiên
                  </h2>
                  <p className="mt-0.5 text-[12.5px] leading-5 text-text-secondary">
                    Thêm tài khoản đang dùng để bắt đầu ghi giao dịch. Bạn có thể bỏ qua bước này.
                  </p>
                </div>
                <span className="rounded-pill bg-surface-subtle px-2.5 py-1 text-[10.5px] font-semibold leading-none text-text-secondary">
                  Tuỳ chọn
                </span>
              </div>

              <div className="mt-4 grid gap-4 sm:grid-cols-2">
                <div className="space-y-1.5 sm:col-span-2">
                  <Label htmlFor="onboarding-account-name">Tên tài khoản</Label>
                  <Input
                    id="onboarding-account-name"
                    type="text"
                    placeholder="Ví dụ: Tiền mặt, Techcombank..."
                    aria-invalid={errors.accountName ? true : undefined}
                    aria-describedby={
                      errors.accountName ? 'onboarding-account-name-error' : undefined
                    }
                    disabled={busy}
                    {...register('accountName')}
                  />
                  {errors.accountName ? (
                    <p
                      id="onboarding-account-name-error"
                      className="flex items-start gap-1.5 text-xs leading-4 text-danger-text"
                    >
                      <CircleAlert className="mt-px size-3.5 shrink-0" aria-hidden="true" />
                      <span>{errors.accountName.message}</span>
                    </p>
                  ) : null}
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="onboarding-account-type">Loại tài khoản</Label>
                  <Select id="onboarding-account-type" disabled={busy} {...register('accountType')}>
                    {ACCOUNT_TYPE_OPTIONS.map((option) => (
                      <option key={option.value} value={option.value}>
                        {option.label}
                      </option>
                    ))}
                  </Select>
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="onboarding-opening-balance">Số dư ban đầu</Label>
                  <Controller
                    control={control}
                    name="openingBalance"
                    render={({ field }) => (
                      <MoneyInput
                        id="onboarding-opening-balance"
                        value={field.value}
                        onValueChange={field.onChange}
                        onBlur={field.onBlur}
                        name={field.name}
                        placeholder="0"
                        aria-invalid={errors.openingBalance ? true : undefined}
                        aria-describedby={
                          errors.openingBalance
                            ? 'onboarding-opening-balance-error'
                            : 'onboarding-opening-balance-helper'
                        }
                        disabled={busy}
                      />
                    )}
                  />
                  {errors.openingBalance ? (
                    <p
                      id="onboarding-opening-balance-error"
                      className="flex items-start gap-1.5 text-xs leading-4 text-danger-text"
                    >
                      <CircleAlert className="mt-px size-3.5 shrink-0" aria-hidden="true" />
                      <span>{errors.openingBalance.message}</span>
                    </p>
                  ) : (
                    <p
                      id="onboarding-opening-balance-helper"
                      className="text-xs leading-4 text-text-tertiary"
                    >
                      Số dư ban đầu là vốn chủ sở hữu ban đầu, không phải thu nhập.
                    </p>
                  )}
                </div>
              </div>
            </section>

            <section
              aria-labelledby="onboarding-next-heading"
              className="rounded-card border border-border bg-card/80 p-4 shadow-card sm:p-5"
            >
              <h2
                id="onboarding-next-heading"
                className="text-[11px] font-semibold uppercase tracking-[0.06em] text-text-tertiary"
              >
                Bạn sẽ làm gì tiếp theo
              </h2>
              <ol className="mt-3 grid gap-2.5 sm:grid-cols-3">
                {NEXT_STEPS.map(({ icon: Icon, label }, index) => (
                  <li
                    key={label}
                    className="flex items-center gap-2.5 rounded-inner bg-surface-subtle px-3 py-2.5"
                  >
                    <span
                      aria-hidden="true"
                      className="flex size-8 shrink-0 items-center justify-center rounded-control bg-info-bg text-primary"
                    >
                      <Icon className="size-4" strokeWidth={2} />
                    </span>
                    <span className="min-w-0 text-[12.5px] font-medium leading-4 text-navy-900">
                      <span className="mr-1 text-text-tertiary tabular-nums">{index + 1}.</span>
                      {label}
                    </span>
                  </li>
                ))}
              </ol>
            </section>

            <div className="flex flex-col-reverse gap-2.5 sm:flex-row sm:items-center sm:justify-between">
              <Button
                type="button"
                variant="ghost"
                size="lg"
                onClick={handleSkip}
                disabled={busy}
                className="w-full sm:w-auto"
              >
                {skipping ? (
                  <>
                    <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
                    Đang lưu…
                  </>
                ) : (
                  'Bỏ qua bước này'
                )}
              </Button>
              <Button
                type="submit"
                size="lg"
                disabled={busy}
                className="w-full sm:w-auto sm:min-w-[150px]"
              >
                {isSubmitting ? (
                  <>
                    <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
                    Đang lưu…
                  </>
                ) : (
                  'Bắt đầu'
                )}
              </Button>
            </div>
          </form>
        </main>
      </div>
    </div>
  );
}
