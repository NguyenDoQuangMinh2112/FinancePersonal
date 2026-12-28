import { tr } from '@/lib/i18n';
import { useEffect, useRef, useState } from 'react';
import { zodResolver } from '@hookform/resolvers/zod';
import { LoaderCircle } from 'lucide-react';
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
  tr('Ghi giao dịch đầu tiên'),
  tr('Đặt ngân sách tháng'),
  tr('Thử Trợ lý AI'),
] as const;

const SETUP_STEPS = [tr('Xác nhận hồ sơ'), tr('Tài khoản đầu tiên'), tr('Bắt đầu')] as const;

/**
 * Onboarding: confirm profile, optionally add the first account, then start at
 * `/dashboard`. Already-onboarded users are sent straight to the Dashboard.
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
    document.title = tr('Bắt đầu · FinMate');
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
      setServerError({ title: tr('Không thể hoàn tất thiết lập'), message: fallback.message });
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
            className="rounded-card border border-border bg-card px-5 py-6 text-center sm:px-8 sm:py-7"
          >
            <p className="text-[12px] font-medium leading-5 text-text-secondary">
              {tr('Thiết lập ban đầu')}
            </p>
            <h1
              id="onboarding-welcome-heading"
              className="mt-1 font-display text-[26px] font-bold leading-9 tracking-[-0.02em] text-navy-950 sm:text-[30px]"
            >
              {tr('Chào mừng đến với FinMate')}
            </h1>
            <p className="mt-1.5 text-sm leading-5 text-text-secondary">
              {tr('Quản lý chi tiêu thông minh, sống chủ động mỗi ngày!')}
            </p>
            <MiloMascot
              mood="welcome"
              speechBubble={tr(
                'Chào {0}, mình là Milo! Chỉ 2 bước: xác nhận hồ sơ, rồi thêm nơi bạn đang giữ tiền để bắt đầu ghi thu chi. Bước 2 bỏ qua cũng được.',
                user.displayName,
              )}
              className="mt-4 justify-center"
            />
            <ol className="mt-4 flex flex-wrap items-center justify-center gap-x-2 gap-y-1 text-[12px] font-medium leading-4 text-text-secondary">
              {SETUP_STEPS.map((label, index) => (
                <li key={label} className="flex items-center gap-2">
                  {index > 0 ? (
                    <span aria-hidden="true" className="text-text-tertiary">
                      ·
                    </span>
                  ) : null}
                  <span>
                    {index + 1}. {label}
                  </span>
                </li>
              ))}
            </ol>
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
              className="rounded-card border border-border bg-card p-4 sm:p-6"
            >
              <div>
                <h2
                  id="onboarding-profile-heading"
                  className="font-display text-[17px] font-bold leading-6 tracking-[-0.015em] text-navy-950"
                >
                  {tr('Xác nhận hồ sơ')}
                </h2>
                <p className="mt-0.5 text-[12.5px] leading-5 text-text-secondary">
                  {tr('Bạn có thể đổi tên hiển thị và múi giờ bất cứ lúc nào trong phần Cài đặt.')}
                </p>
              </div>

              <div className="mt-4 grid gap-4 sm:grid-cols-2">
                <FormField
                  id="onboarding-display-name"
                  label={tr('Tên hiển thị')}
                  required
                  hint={tr('FinMate dùng tên này để chào bạn.')}
                  error={errors.displayName?.message}
                  className="sm:col-span-2"
                >
                  {(field) => (
                    <Input
                      {...field}
                      type="text"
                      autoComplete="name"
                      placeholder={tr('Ví dụ: Minh')}
                      disabled={busy}
                      {...register('displayName')}
                    />
                  )}
                </FormField>

                <FormField
                  id="onboarding-timezone"
                  label={tr('Múi giờ')}
                  hint={tr('Dùng để tính đúng “hôm nay”, ngân sách theo tháng và giờ của sự kiện.')}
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
                  label={tr('Ngôn ngữ & tiền tệ')}
                  hint={tr('FinMate hiện dùng tiếng Việt và tiền đồng (VND).')}
                >
                  {(field) => (
                    <Input
                      {...field}
                      type="text"
                      value={tr('Tiếng Việt · VND (vi-VN)')}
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
              className="rounded-card border border-border bg-card p-4 sm:p-6"
            >
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <h2
                    id="onboarding-account-heading"
                    className="font-display text-[17px] font-bold leading-6 tracking-[-0.015em] text-navy-950"
                  >
                    {tr('Tài khoản đầu tiên')}
                  </h2>
                  <p className="mt-0.5 text-[12.5px] leading-5 text-text-secondary">
                    {tr(
                      'Nơi bạn đang giữ tiền như ví tiền mặt, ngân hàng hay ví điện tử: mỗi khoản thu/chi đều được ghi vào một tài khoản. Bạn có thể bỏ qua bước này.',
                    )}
                  </p>
                </div>
                <span className="rounded-control bg-surface-subtle px-2.5 py-1 text-[11px] font-medium leading-none text-text-secondary">
                  {tr('Tuỳ chọn')}
                </span>
              </div>

              <div className="mt-4 grid gap-4 sm:grid-cols-2">
                <FormField
                  id="onboarding-account-name"
                  label={tr('Tên tài khoản')}
                  hint={tr('Tên này hiện khi bạn chọn tài khoản lúc ghi thu chi.')}
                  error={errors.accountName?.message}
                  className="sm:col-span-2"
                >
                  {(field) => (
                    <Input
                      {...field}
                      type="text"
                      placeholder={tr('Ví dụ: Tiền mặt, Techcombank...')}
                      disabled={busy}
                      {...register('accountName')}
                    />
                  )}
                </FormField>

                <FormField
                  id="onboarding-account-type"
                  label={tr('Loại tài khoản')}
                  hint={tr(
                    'Chọn loại gần nhất; bạn có thể thêm tài khoản khác sau ở trang Tài khoản.',
                  )}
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
                  label={tr('Số dư ban đầu')}
                  hint={
                    <>
                      {tr('Nhập số tiền đang có trong tài khoản này. ')}
                      <span>
                        {tr('Số dư ban đầu là vốn chủ sở hữu ban đầu, không phải thu nhập.')}
                      </span>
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
              className="rounded-card border border-border bg-card p-4 sm:p-5"
            >
              <h2
                id="onboarding-next-heading"
                className="font-display text-[14px] font-bold leading-5 text-navy-950"
              >
                {tr('Bạn sẽ làm gì tiếp theo')}
              </h2>
              <ol className="mt-2 divide-y divide-border">
                {NEXT_STEPS.map((label, index) => (
                  <li key={label} className="py-2 text-[13px] leading-5 text-navy-950">
                    <span className="mr-1.5 text-text-secondary tabular-nums">{index + 1}.</span>
                    {label}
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
                    {tr('Đang lưu…')}
                  </>
                ) : (
                  tr('Bỏ qua bước này')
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
                    {tr('Đang lưu…')}
                  </>
                ) : (
                  tr('Bắt đầu')
                )}
              </Button>
            </div>
          </form>
        </main>
      </div>
    </div>
  );
}
