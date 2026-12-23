import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { zodResolver } from '@hookform/resolvers/zod';
import {
  CircleAlert,
  KeyRound,
  LoaderCircle,
  LogOut,
  Save,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  UserRound,
} from 'lucide-react';
import { useForm } from 'react-hook-form';
import { useNavigate, useSearchParams } from 'react-router';
import { AppShell } from '@/components/layout/AppShell';
import { AlertBanner } from '@/components/ui/alert-banner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select } from '@/components/ui/select';
import { shellData } from '@/features/dashboard/shell-data';
import { CategoriesTab } from '@/features/settings/CategoriesTab';
import { RecurringTab } from '@/features/settings/RecurringTab';
import { USE_PREVIEW_STORES } from '@/lib/runtime-mode';
import { cn } from '@/lib/utils';
import { useAuth } from './auth-context';
import {
  profileSchema,
  passwordSchema,
  type PasswordFormValues,
  type ProfileFormValues,
} from './settings-schema';
import { timezoneOptionsWith } from './timezones';

type SettingsTab = 'profile' | 'security' | 'categories' | 'recurring';

const SETTINGS_TABS: ReadonlyArray<{ id: SettingsTab; label: string }> = [
  { id: 'profile', label: 'Hồ sơ' },
  { id: 'security', label: 'Bảo mật' },
  { id: 'categories', label: 'Danh mục' },
  { id: 'recurring', label: 'Giao dịch định kỳ' },
];

interface ToastState {
  id: number;
  message: string;
}

function ProfileForm({ onSaved }: { onSaved: (message: string) => void }) {
  const { user, updateProfile } = useAuth();
  const [serverError, setServerError] = useState<string | null>(null);
  const errorRef = useRef<HTMLDivElement>(null);

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<ProfileFormValues>({
    resolver: zodResolver(profileSchema),
    mode: 'onTouched',
    defaultValues: {
      displayName: user?.displayName ?? '',
      timezone: user?.timezone ?? 'Asia/Ho_Chi_Minh',
    },
  });

  useEffect(() => {
    if (serverError) errorRef.current?.focus();
  }, [serverError]);

  const onSubmit = handleSubmit(async (values) => {
    setServerError(null);
    try {
      const updated = await updateProfile(values);
      reset({ displayName: updated.displayName, timezone: updated.timezone });
      onSaved('Đã cập nhật hồ sơ.');
    } catch {
      setServerError('Không thể lưu thay đổi. Vui lòng thử lại.');
    }
  });

  const timezoneOptions = timezoneOptionsWith(user?.timezone ?? 'Asia/Ho_Chi_Minh');

  return (
    <section
      aria-labelledby="settings-profile-heading"
      className="rounded-card border border-border bg-card p-4 shadow-card sm:p-6"
    >
      <div className="flex items-center gap-2.5">
        <span
          className="flex size-9 shrink-0 items-center justify-center rounded-inner bg-info-bg text-primary"
          aria-hidden="true"
        >
          <UserRound className="size-[18px]" strokeWidth={2} />
        </span>
        <div>
          <h2
            id="settings-profile-heading"
            className="font-display text-[17px] font-bold leading-6 tracking-[-0.015em] text-navy-950"
          >
            Thông tin cá nhân
          </h2>
          <p className="text-[12px] leading-4 text-text-secondary">
            Tên hiển thị và múi giờ dùng cho toàn bộ ứng dụng.
          </p>
        </div>
      </div>

      {serverError ? (
        <div ref={errorRef} tabIndex={-1} className="mt-4 outline-none">
          <AlertBanner tone="danger" role="alert">
            {serverError}
          </AlertBanner>
        </div>
      ) : null}

      <form noValidate onSubmit={onSubmit} className="mt-5 space-y-4">
        <div className="space-y-1.5">
          <Label htmlFor="settings-display-name">
            Tên hiển thị{' '}
            <span aria-hidden="true" className="text-danger">
              *
            </span>
          </Label>
          <Input
            id="settings-display-name"
            type="text"
            autoComplete="name"
            aria-required="true"
            aria-invalid={errors.displayName ? true : undefined}
            aria-describedby={errors.displayName ? 'settings-display-name-error' : undefined}
            disabled={isSubmitting}
            {...register('displayName')}
          />
          {errors.displayName ? (
            <p
              id="settings-display-name-error"
              className="flex items-start gap-1.5 text-xs leading-4 text-danger-text"
            >
              <CircleAlert className="mt-px size-3.5 shrink-0" aria-hidden="true" />
              <span>{errors.displayName.message}</span>
            </p>
          ) : null}
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="settings-timezone">Múi giờ</Label>
            <Select
              id="settings-timezone"
              aria-invalid={errors.timezone ? true : undefined}
              aria-describedby={
                errors.timezone ? 'settings-timezone-error' : 'settings-timezone-helper'
              }
              disabled={isSubmitting}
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
                id="settings-timezone-error"
                className="flex items-start gap-1.5 text-xs leading-4 text-danger-text"
              >
                <CircleAlert className="mt-px size-3.5 shrink-0" aria-hidden="true" />
                <span>{errors.timezone.message}</span>
              </p>
            ) : (
              <p id="settings-timezone-helper" className="text-xs leading-4 text-text-tertiary">
                Múi giờ mới chỉ áp dụng cho dữ liệu ghi từ bây giờ.
              </p>
            )}
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="settings-email">Email</Label>
            <Input
              id="settings-email"
              type="email"
              value={user?.email ?? ''}
              readOnly
              aria-readonly="true"
              className="bg-surface-subtle text-text-secondary"
            />
            <p className="text-xs leading-4 text-text-tertiary">
              Email dùng để đăng nhập và chưa thể thay đổi trong phiên bản này.
            </p>
          </div>
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="settings-locale">Ngôn ngữ & tiền tệ</Label>
          <Input
            id="settings-locale"
            type="text"
            value="Tiếng Việt · VND (vi-VN)"
            readOnly
            aria-readonly="true"
            className="bg-surface-subtle text-text-secondary sm:max-w-[calc(50%-0.5rem)]"
          />
        </div>

        <div className="flex justify-end pt-1">
          <Button
            type="submit"
            disabled={isSubmitting}
            className="w-full sm:w-auto sm:min-w-[150px]"
          >
            {isSubmitting ? (
              <>
                <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
                Đang lưu…
              </>
            ) : (
              <>
                <Save className="size-4" aria-hidden="true" />
                Lưu thay đổi
              </>
            )}
          </Button>
        </div>
      </form>
    </section>
  );
}

function SecurityPanel({ onSaved }: { onSaved: (message: string) => void }) {
  const { changePassword, logoutAll } = useAuth();
  const navigate = useNavigate();
  const [serverError, setServerError] = useState<string | null>(null);
  const [confirmingLogoutAll, setConfirmingLogoutAll] = useState(false);
  const errorRef = useRef<HTMLDivElement>(null);

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<PasswordFormValues>({
    resolver: zodResolver(passwordSchema),
    mode: 'onTouched',
    defaultValues: { currentPassword: '', newPassword: '', confirmPassword: '' },
  });

  useEffect(() => {
    if (serverError) errorRef.current?.focus();
  }, [serverError]);

  const onSubmit = handleSubmit(async (values) => {
    setServerError(null);
    try {
      await changePassword({
        currentPassword: values.currentPassword,
        newPassword: values.newPassword,
      });
      reset({ currentPassword: '', newPassword: '', confirmPassword: '' });
      onSaved('Đã đổi mật khẩu. Các thiết bị khác đã được đăng xuất.');
    } catch {
      setServerError('Không thể đổi mật khẩu. Vui lòng thử lại.');
    }
  });

  const errorText = (id: string, message?: string) =>
    message ? (
      <p id={id} className="flex items-start gap-1.5 text-xs leading-4 text-danger-text">
        <CircleAlert className="mt-px size-3.5 shrink-0" aria-hidden="true" />
        <span>{message}</span>
      </p>
    ) : null;

  return (
    <div className="space-y-5">
      <section
        aria-labelledby="settings-password-heading"
        className="rounded-card border border-border bg-card p-4 shadow-card sm:p-6"
      >
        <div className="flex items-center gap-2.5">
          <span
            className="flex size-9 shrink-0 items-center justify-center rounded-inner bg-success-bg text-success"
            aria-hidden="true"
          >
            <KeyRound className="size-[18px]" strokeWidth={2} />
          </span>
          <div>
            <h2
              id="settings-password-heading"
              className="font-display text-[17px] font-bold leading-6 tracking-[-0.015em] text-navy-950"
            >
              Đổi mật khẩu
            </h2>
            <p className="text-[12px] leading-4 text-text-secondary">
              Sau khi đổi, các thiết bị khác sẽ bị đăng xuất; thiết bị này vẫn giữ đăng nhập.
            </p>
          </div>
        </div>

        {USE_PREVIEW_STORES ? (
          <div className="mt-4">
            <AlertBanner tone="info">
              Bản xem trước giao diện: mật khẩu chưa được kiểm tra với máy chủ.
            </AlertBanner>
          </div>
        ) : null}

        {serverError ? (
          <div ref={errorRef} tabIndex={-1} className="mt-4 outline-none">
            <AlertBanner tone="danger" role="alert">
              {serverError}
            </AlertBanner>
          </div>
        ) : null}

        <form noValidate onSubmit={onSubmit} className="mt-5 space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="settings-current-password">
              Mật khẩu hiện tại{' '}
              <span aria-hidden="true" className="text-danger">
                *
              </span>
            </Label>
            <Input
              id="settings-current-password"
              type="password"
              autoComplete="current-password"
              aria-required="true"
              aria-invalid={errors.currentPassword ? true : undefined}
              aria-describedby={
                errors.currentPassword ? 'settings-current-password-error' : undefined
              }
              disabled={isSubmitting}
              {...register('currentPassword')}
            />
            {errorText('settings-current-password-error', errors.currentPassword?.message)}
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="settings-new-password">
                Mật khẩu mới{' '}
                <span aria-hidden="true" className="text-danger">
                  *
                </span>
              </Label>
              <Input
                id="settings-new-password"
                type="password"
                autoComplete="new-password"
                placeholder="Ít nhất 8 ký tự"
                aria-required="true"
                aria-invalid={errors.newPassword ? true : undefined}
                aria-describedby={
                  errors.newPassword
                    ? 'settings-new-password-error'
                    : 'settings-new-password-helper'
                }
                disabled={isSubmitting}
                {...register('newPassword')}
              />
              {errors.newPassword ? (
                errorText('settings-new-password-error', errors.newPassword.message)
              ) : (
                <p
                  id="settings-new-password-helper"
                  className="text-xs leading-4 text-text-tertiary"
                >
                  Từ 8 đến 72 ký tự, khác mật khẩu hiện tại.
                </p>
              )}
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="settings-confirm-password">
                Xác nhận mật khẩu mới{' '}
                <span aria-hidden="true" className="text-danger">
                  *
                </span>
              </Label>
              <Input
                id="settings-confirm-password"
                type="password"
                autoComplete="new-password"
                aria-required="true"
                aria-invalid={errors.confirmPassword ? true : undefined}
                aria-describedby={
                  errors.confirmPassword ? 'settings-confirm-password-error' : undefined
                }
                disabled={isSubmitting}
                {...register('confirmPassword')}
              />
              {errorText('settings-confirm-password-error', errors.confirmPassword?.message)}
            </div>
          </div>

          <div className="flex justify-end pt-1">
            <Button
              type="submit"
              disabled={isSubmitting}
              className="w-full sm:w-auto sm:min-w-[150px]"
            >
              {isSubmitting ? (
                <>
                  <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
                  Đang lưu…
                </>
              ) : (
                'Đổi mật khẩu'
              )}
            </Button>
          </div>
        </form>
      </section>

      <section
        aria-labelledby="settings-sessions-heading"
        className="rounded-card border border-danger/20 bg-card p-4 shadow-card sm:p-6"
      >
        <div className="flex items-center gap-2.5">
          <span
            className="flex size-9 shrink-0 items-center justify-center rounded-inner bg-danger-bg text-danger-text"
            aria-hidden="true"
          >
            <ShieldCheck className="size-[18px]" strokeWidth={2} />
          </span>
          <div>
            <h2
              id="settings-sessions-heading"
              className="font-display text-[17px] font-bold leading-6 tracking-[-0.015em] text-navy-950"
            >
              Phiên đăng nhập
            </h2>
            <p className="text-[12px] leading-4 text-text-secondary">
              Nghi ngờ tài khoản bị truy cập? Đăng xuất khỏi mọi thiết bị để bảo vệ dữ liệu.
            </p>
          </div>
        </div>

        {confirmingLogoutAll ? (
          <div
            role="alertdialog"
            aria-labelledby="logout-all-confirm-heading"
            aria-describedby="logout-all-confirm-body"
            className="mt-4 rounded-inner border border-danger/25 bg-danger-bg p-4"
          >
            <p id="logout-all-confirm-heading" className="text-sm font-semibold text-navy-950">
              Đăng xuất khỏi mọi thiết bị?
            </p>
            <p
              id="logout-all-confirm-body"
              className="mt-1 text-[12.5px] leading-5 text-text-secondary"
            >
              Tất cả thiết bị đang đăng nhập sẽ bị đăng xuất, bao gồm cả thiết bị này.
            </p>
            <div className="mt-3 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <Button
                type="button"
                variant="secondary"
                onClick={() => setConfirmingLogoutAll(false)}
              >
                Hủy
              </Button>
              <Button
                type="button"
                variant="destructive"
                onClick={() => {
                  logoutAll();
                  navigate('/login', { replace: true });
                }}
              >
                <LogOut className="size-4" aria-hidden="true" />
                Đăng xuất tất cả
              </Button>
            </div>
          </div>
        ) : (
          <div className="mt-4">
            <Button
              type="button"
              variant="outline"
              onClick={() => setConfirmingLogoutAll(true)}
              className="w-full sm:w-auto"
            >
              <LogOut className="size-4" aria-hidden="true" />
              Đăng xuất khỏi mọi thiết bị
            </Button>
          </div>
        )}
      </section>
    </div>
  );
}

/**
 * Settings — profile, security, categories and recurring rules
 * (docs/DESIGN_SYSTEM.md §9.15). Tabs are URL-synced
 * (`?tab=profile|security|categories|recurring`, unknown → profile).
 */
export function SettingsPage() {
  const { user } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const [toast, setToast] = useState<ToastState | null>(null);
  const tab: SettingsTab =
    SETTINGS_TABS.find((item) => item.id === searchParams.get('tab'))?.id ?? 'profile';

  useEffect(() => {
    document.title = 'Cài đặt · FinMate';
  }, []);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), 4200);
    return () => window.clearTimeout(timer);
  }, [toast]);

  const notify = (message: string) => {
    setToast((current) => ({ id: (current?.id ?? 0) + 1, message }));
  };

  const selectTab = (next: SettingsTab) => {
    setSearchParams({ tab: next }, { replace: true });
  };

  const onTabKeyDown = (event: KeyboardEvent<HTMLButtonElement>) => {
    if (event.key !== 'ArrowRight' && event.key !== 'ArrowLeft') return;
    event.preventDefault();
    const index = SETTINGS_TABS.findIndex((item) => item.id === tab);
    const step = event.key === 'ArrowRight' ? 1 : -1;
    const next = SETTINGS_TABS[(index + step + SETTINGS_TABS.length) % SETTINGS_TABS.length];
    if (!next) return;
    selectTab(next.id);
    document.getElementById(`settings-tab-${next.id}`)?.focus();
  };

  return (
    <AppShell
      profile={{ displayName: user?.displayName ?? shellData.fallbackName }}
      asOfDate={shellData.asOfDate}
      notifications={shellData.notifications}
      notify={notify}
    >
      <div className="mx-auto max-w-3xl space-y-5">
        <section
          aria-labelledby="settings-page-heading"
          className="relative overflow-hidden rounded-card border border-[#f6cfd9] p-5 shadow-card sm:p-6"
          style={{
            backgroundImage:
              'radial-gradient(360px 200px at 92% 0%, rgba(241, 107, 120, 0.22), transparent 70%), radial-gradient(320px 180px at 0% 100%, rgba(79, 125, 243, 0.12), transparent 72%), linear-gradient(120deg, #ffe9ee 0%, #fff5f7 52%, #f1f4ff 100%)',
          }}
        >
          <svg
            aria-hidden="true"
            viewBox="0 0 200 200"
            className="pointer-events-none absolute -right-12 -top-12 size-56 opacity-45"
          >
            <circle cx="100" cy="100" r="88" fill="none" stroke="#f3b7c5" strokeWidth="2" />
            <circle cx="100" cy="100" r="64" fill="none" stroke="#f7ccd6" strokeWidth="2" />
            <circle cx="100" cy="100" r="40" fill="none" stroke="#c9d4fb" strokeWidth="2" />
          </svg>

          <div className="relative flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-start gap-3">
              <span
                aria-hidden="true"
                className="flex size-12 shrink-0 items-center justify-center rounded-inner bg-[linear-gradient(140deg,#f47290_0%,#c2394b_100%)] text-white shadow-[0_10px_22px_rgba(194,57,75,0.26)]"
              >
                <SlidersHorizontal className="size-6" strokeWidth={2} />
              </span>
              <div>
                <p className="text-[10.5px] font-semibold uppercase tracking-[0.08em] text-[#b0354a]">
                  Tùy chọn tài khoản
                </p>
                <h1
                  id="settings-page-heading"
                  className="mt-0.5 font-display text-[26px] font-bold leading-9 tracking-[-0.02em] text-navy-950 sm:text-[28px]"
                >
                  Cài đặt
                </h1>
                <p className="mt-0.5 text-sm leading-5 text-text-secondary">
                  Quản lý hồ sơ, bảo mật, danh mục và giao dịch định kỳ.
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2.5 rounded-inner border border-white/75 bg-white/70 px-3.5 py-2.5 backdrop-blur-sm">
              <span
                aria-hidden="true"
                className="flex size-9 shrink-0 items-center justify-center rounded-full bg-[linear-gradient(135deg,#f47290_0%,#c2394b_100%)] font-display text-[14px] font-bold text-white"
              >
                {(user?.displayName ?? 'F').trim().charAt(0).toUpperCase() || 'F'}
              </span>
              <div className="min-w-0">
                <p className="max-w-[170px] truncate text-[12.5px] font-semibold text-navy-950">
                  {user?.displayName ?? 'Tài khoản của bạn'}
                </p>
                <p className="text-[11px] leading-4 text-text-secondary">Tài khoản cá nhân</p>
              </div>
            </div>
          </div>
        </section>

        <div
          role="tablist"
          aria-label="Mục cài đặt"
          className="scrollbar-none flex gap-1 overflow-x-auto border-b border-border"
        >
          {SETTINGS_TABS.map((item) => {
            const selected = tab === item.id;
            return (
              <button
                key={item.id}
                id={`settings-tab-${item.id}`}
                type="button"
                role="tab"
                aria-selected={selected}
                aria-controls={`settings-panel-${item.id}`}
                tabIndex={selected ? 0 : -1}
                onClick={() => selectTab(item.id)}
                onKeyDown={onTabKeyDown}
                className={cn(
                  '-mb-px shrink-0 whitespace-nowrap border-b-2 px-4 py-2.5 text-sm font-semibold transition-colors',
                  selected
                    ? 'border-primary text-primary'
                    : 'border-transparent text-text-secondary hover:text-navy-900',
                )}
              >
                {item.label}
              </button>
            );
          })}
        </div>

        <div
          id={`settings-panel-${tab}`}
          role="tabpanel"
          aria-labelledby={`settings-tab-${tab}`}
          className="pt-1"
        >
          {tab === 'profile' ? (
            <ProfileForm onSaved={notify} />
          ) : tab === 'security' ? (
            <SecurityPanel onSaved={notify} />
          ) : tab === 'categories' ? (
            <CategoriesTab onNotify={notify} />
          ) : (
            <RecurringTab onNotify={notify} />
          )}
        </div>
      </div>

      {toast && (
        <div
          role="status"
          className="pointer-events-none fixed inset-x-0 bottom-5 z-50 flex justify-center px-4"
        >
          <p className="flex max-w-md items-center gap-2 rounded-pill bg-navy-950 px-4 py-2.5 text-[12.5px] font-medium leading-5 text-white shadow-popover">
            <Sparkles className="size-4 shrink-0 text-mint-400" aria-hidden="true" />
            {toast.message}
          </p>
        </div>
      )}
    </AppShell>
  );
}
