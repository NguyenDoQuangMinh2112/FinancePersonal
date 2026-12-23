import { useEffect, useRef, useState } from 'react';
import { zodResolver } from '@hookform/resolvers/zod';
import { ClipboardList, LoaderCircle, Sparkles, Wallet } from 'lucide-react';
import { Controller, useForm } from 'react-hook-form';
import { Navigate, useNavigate } from 'react-router';
import { BrandLogo } from '@/components/brand/BrandMark';
import { MiloMascot } from '@/components/milo/MiloMascot';
import { AlertBanner } from '@/components/ui/alert-banner';
import { Button } from '@/components/ui/button';
import { FormField } from '@/components/ui/form-field';
import { Input } from '@/components/ui/input';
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
        <header className="flex items-center self-start">
          <BrandLogo className="w-[192px]" />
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
              <p className="text-[10.5px] font-semibold uppercase tracking-[0.08em] text-[#a55a08]">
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
              <MiloMascot
                mood="welcome"
                speechBubble={`Chào ${user.displayName}, mình là Milo! Chỉ 2 bước: xác nhận hồ sơ, rồi thêm nơi bạn đang giữ tiền để bắt đầu ghi thu chi. Bước 2 bỏ qua cũng được.`}
                className="mt-3 justify-center"
              />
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
                <FormField
                  id="onboarding-display-name"
                  label="Tên hiển thị"
                  required
                  hint="FinMate dùng tên này để chào bạn."
                  error={errors.displayName?.message}
                  className="sm:col-span-2"
                >
                  {(field) => (
                    <Input
                      {...field}
                      type="text"
                      autoComplete="name"
                      placeholder="Ví dụ: Minh"
                      disabled={busy}
                      {...register('displayName')}
                    />
                  )}
                </FormField>

                <FormField
                  id="onboarding-timezone"
                  label="Múi giờ"
                  hint="Dùng để tính đúng “hôm nay”, ngân sách theo tháng và giờ của sự kiện."
                  error={errors.timezone?.message}
                >
                  {(field) => (
                    <Select {...field} disabled={busy} {...register('timezone')}>
                      {timezoneOptions.map((option) => (
                        <option key={option.value} value={option.value}>
                          {option.label}
                        </option>
                      ))}
                    </Select>
                  )}
                </FormField>

                <FormField
                  id="onboarding-locale"
                  label="Ngôn ngữ & tiền tệ"
                  hint="FinMate hiện dùng tiếng Việt và tiền đồng (VND)."
                >
                  {(field) => (
                    <Input
                      {...field}
                      type="text"
                      value="Tiếng Việt · VND (vi-VN)"
                      readOnly
                      aria-readonly="true"
                      className="bg-surface-subtle text-text-secondary"
                    />
                  )}
                </FormField>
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
                    Nơi bạn đang giữ tiền như ví tiền mặt, ngân hàng hay ví điện tử — mỗi khoản
                    thu/chi đều được ghi vào một tài khoản. Bạn có thể bỏ qua bước này.
                  </p>
                </div>
                <span className="rounded-pill bg-surface-subtle px-2.5 py-1 text-[10.5px] font-semibold leading-none text-text-secondary">
                  Tuỳ chọn
                </span>
              </div>

              <div className="mt-4 grid gap-4 sm:grid-cols-2">
                <FormField
                  id="onboarding-account-name"
                  label="Tên tài khoản"
                  hint="Tên này hiện khi bạn chọn tài khoản lúc ghi thu chi."
                  error={errors.accountName?.message}
                  className="sm:col-span-2"
                >
                  {(field) => (
                    <Input
                      {...field}
                      type="text"
                      placeholder="Ví dụ: Tiền mặt, Techcombank..."
                      disabled={busy}
                      {...register('accountName')}
                    />
                  )}
                </FormField>

                <FormField
                  id="onboarding-account-type"
                  label="Loại tài khoản"
                  hint="Chọn loại gần nhất; bạn có thể thêm tài khoản khác sau ở trang Tài khoản."
                >
                  {(field) => (
                    <Select {...field} disabled={busy} {...register('accountType')}>
                      {ACCOUNT_TYPE_OPTIONS.map((option) => (
                        <option key={option.value} value={option.value}>
                          {option.label}
                        </option>
                      ))}
                    </Select>
                  )}
                </FormField>

                <FormField
                  id="onboarding-opening-balance"
                  label="Số dư ban đầu"
                  hint={
                    <>
                      Nhập số tiền đang có trong tài khoản này.{' '}
                      {/* Exact helper copy from docs/DESIGN_SYSTEM.md §9.16. */}
                      <span>Số dư ban đầu là vốn chủ sở hữu ban đầu, không phải thu nhập.</span>
                    </>
                  }
                  error={errors.openingBalance?.message}
                >
                  {(field) => (
                    <Controller
                      control={control}
                      name="openingBalance"
                      render={({ field: balance }) => (
                        <MoneyInput
                          {...field}
                          value={balance.value}
                          onValueChange={balance.onChange}
                          onBlur={balance.onBlur}
                          name={balance.name}
                          placeholder="2.000.000"
                          disabled={busy}
                        />
                      )}
                    />
                  )}
                </FormField>
              </div>
            </section>

            <section
              aria-labelledby="onboarding-next-heading"
              className="rounded-card border border-border bg-card/80 p-4 shadow-card sm:p-5"
            >
              <h2
                id="onboarding-next-heading"
                className="text-[11px] font-semibold uppercase tracking-[0.06em] text-text-secondary"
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
                      <span className="mr-1 text-text-secondary tabular-nums">{index + 1}.</span>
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
