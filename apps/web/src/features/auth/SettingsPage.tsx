import { LanguageSwitch } from '@/components/ui/language-switch';
import { tr } from '@/lib/i18n';
import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { zodResolver } from '@hookform/resolvers/zod';
import { CircleAlert, CircleCheck, LoaderCircle, LogOut, Save } from 'lucide-react';
import { useForm } from 'react-hook-form';
import { useNavigate, useSearchParams } from 'react-router';
import { BIRTH_DATE_MAX_AGE, BIRTH_DATE_MIN_AGE, birthDateBounds } from '@finmate/contracts';
import { AppShell } from '@/components/layout/AppShell';
import { AlertBanner } from '@/components/ui/alert-banner';
import { Button } from '@/components/ui/button';
import { FormField } from '@/components/ui/form-field';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { PageGuide } from '@/components/ui/page-guide';
import { Select } from '@/components/ui/select';
import { todayDateKey } from '@/features/calendar/date-utils';
import { shellData } from '@/features/dashboard/shell-data';
import { AiPrivacyCard } from '@/features/milo-chat/AiPrivacyNotice';
import { AppearanceTab } from '@/features/settings/AppearanceTab';
import { CategoriesTab } from '@/features/settings/CategoriesTab';
import { NotificationsTab } from '@/features/settings/NotificationsTab';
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

type SettingsTab =
  'profile' | 'appearance' | 'security' | 'categories' | 'recurring' | 'notifications';

const SETTINGS_TABS: ReadonlyArray<{ id: SettingsTab; label: string }> = [
  { id: 'profile', label: tr('Hồ sơ') },
  { id: 'appearance', label: tr('Giao diện') },
  { id: 'security', label: tr('Bảo mật') },
  { id: 'categories', label: tr('Danh mục') },
  { id: 'recurring', label: tr('Giao dịch định kỳ') },
  { id: 'notifications', label: tr('Thông báo') },
];

const SETTINGS_GUIDE_STEPS = [
  tr(
    'Hồ sơ: tên hiển thị, ngày sinh và múi giờ. Có ngày sinh, Milo tự thêm sinh nhật vào lịch. Múi giờ quyết định “hôm nay” khi FinMate tính số liệu tháng và ngày đến hạn.',
  ),
  tr(
    'Giao diện: chế độ sáng, tối hoặc theo thiết bị, và màu chủ đạo. Lựa chọn áp dụng ngay và lưu theo tài khoản của bạn.',
  ),
  tr(
    'Bảo mật: đổi mật khẩu, đăng xuất khỏi mọi thiết bị nếu nghi tài khoản bị người khác dùng, và xem Milo gửi gì cho dịch vụ AI.',
  ),
  tr(
    'Danh mục: các nhóm thu và chi để phân loại giao dịch, lập ngân sách và xem báo cáo theo danh mục.',
  ),
  tr(
    'Giao dịch định kỳ: khoản lặp lại như lương, tiền nhà; FinMate tự ghi giao dịch vào ngày đến hạn.',
  ),
  tr(
    'Thông báo: chọn kênh nhận nhắc nhở ngoài ứng dụng (Web Push, Email, Zalo), giờ yên tĩnh và email báo cáo.',
  ),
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
      birthDate: user?.birthDate ?? '',
    },
  });

  useEffect(() => {
    if (serverError) errorRef.current?.focus();
  }, [serverError]);

  const onSubmit = handleSubmit(async (values) => {
    setServerError(null);
    try {
      const updated = await updateProfile({ ...values, birthDate: values.birthDate || null });
      reset({
        displayName: updated.displayName,
        timezone: updated.timezone,
        birthDate: updated.birthDate ?? '',
      });
      onSaved(tr('Đã cập nhật hồ sơ.'));
    } catch {
      setServerError(tr('Không thể lưu thay đổi. Vui lòng thử lại.'));
    }
  });

  const timezoneOptions = timezoneOptionsWith(user?.timezone ?? 'Asia/Ho_Chi_Minh');
  const birthDateRange = birthDateBounds(todayDateKey());

  return (
    <section
      aria-labelledby="settings-profile-heading"
      className="max-w-3xl rounded-card border border-border bg-card p-4 sm:p-6"
    >
      <h2
        id="settings-profile-heading"
        className="font-display text-[17px] font-bold leading-6 tracking-[-0.015em] text-navy-950"
      >
        {tr('Thông tin cá nhân')}
      </h2>
      <p className="mt-0.5 text-[12.5px] leading-5 text-text-secondary">
        {tr('Tên hiển thị, ngày sinh và múi giờ dùng cho toàn bộ ứng dụng.')}
      </p>

      {serverError ? (
        <div ref={errorRef} tabIndex={-1} className="mt-4 outline-none">
          <AlertBanner tone="danger" role="alert">
            {serverError}
          </AlertBanner>
        </div>
      ) : null}

      <form noValidate onSubmit={onSubmit} className="mt-5 grid gap-4 sm:grid-cols-2">
        <FormField
          id="settings-display-name"
          label={tr('Tên hiển thị')}
          required
          hint={tr('Tên FinMate dùng để chào bạn ở đầu các trang.')}
          error={errors.displayName?.message}
        >
          {(field) => (
            <Input
              {...field}
              type="text"
              autoComplete="name"
              placeholder={tr('Ví dụ: Minh')}
              disabled={isSubmitting}
              {...register('displayName')}
            />
          )}
        </FormField>

        <FormField
          id="settings-birth-date"
          label={tr('Ngày sinh')}
          hint={tr(
            'Không bắt buộc. Milo tự thêm sinh nhật của bạn vào lịch và nhắc bạn trước 1 ngày.',
          )}
          info={tr(
            'Tuổi từ {0} đến {1}. Khi trò chuyện, Milo chỉ biết ngày và tháng sinh, không biết năm sinh. Xoá trống ô này để bỏ ngày sinh.',
            BIRTH_DATE_MIN_AGE,
            BIRTH_DATE_MAX_AGE,
          )}
          error={errors.birthDate?.message}
        >
          {(field) => (
            <Input
              {...field}
              type="date"
              autoComplete="bday"
              min={birthDateRange.min}
              max={birthDateRange.max}
              disabled={isSubmitting}
              {...register('birthDate')}
            />
          )}
        </FormField>

        <FormField
          id="settings-timezone"
          label={tr('Múi giờ')}
          hint={tr(
            'Xác định “hôm nay” của bạn khi tính số liệu tháng này và ngày đến hạn giao dịch định kỳ.',
          )}
          info={tr(
            'Đổi múi giờ không làm đổi ngày của các giao dịch đã ghi. Giờ yên tĩnh và giờ gửi email báo cáo cũng tính theo múi giờ này.',
          )}
          error={errors.timezone?.message}
        >
          {(field) => (
            <Select {...field} disabled={isSubmitting} {...register('timezone')}>
              {timezoneOptions.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </Select>
          )}
        </FormField>

        <FormField
          id="settings-email"
          label="Email"
          hint={tr(
            'Dùng để đăng nhập và nhận email thông báo, báo cáo. Tính năng đổi email chưa khả dụng.',
          )}
        >
          {(field) => (
            <Input
              {...field}
              type="email"
              value={user?.email ?? ''}
              readOnly
              aria-readonly="true"
              className="bg-surface-subtle text-text-secondary"
            />
          )}
        </FormField>

        <FormField
          id="settings-locale"
          label={tr('Ngôn ngữ & tiền tệ')}
          hint={tr('Mọi số tiền trong FinMate được ghi bằng đồng Việt Nam (VND).')}
        >
          {(field) => (
            <div {...field}>
              <LanguageSwitch />
            </div>
          )}
        </FormField>

        <div className="flex justify-end pt-1 sm:col-span-2">
          <Button
            type="submit"
            disabled={isSubmitting}
            className="w-full sm:w-auto sm:min-w-[150px]"
          >
            {isSubmitting ? (
              <>
                <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
                {tr('Đang lưu…')}
              </>
            ) : (
              <>
                <Save className="size-4" aria-hidden="true" />
                {tr('Lưu thay đổi')}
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
      onSaved(tr('Đã đổi mật khẩu. Các thiết bị khác đã được đăng xuất.'));
    } catch {
      setServerError(tr('Không thể đổi mật khẩu. Vui lòng thử lại.'));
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
    <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
      <section
        aria-labelledby="settings-password-heading"
        className="rounded-card border border-border bg-card p-4 sm:p-6"
      >
        <h2
          id="settings-password-heading"
          className="font-display text-[17px] font-bold leading-6 tracking-[-0.015em] text-navy-950"
        >
          {tr('Đổi mật khẩu')}
        </h2>
        <p className="mt-0.5 text-[12.5px] leading-5 text-text-secondary">
          {tr('Sau khi đổi, các thiết bị khác sẽ bị đăng xuất; thiết bị này vẫn giữ đăng nhập.')}
        </p>

        {USE_PREVIEW_STORES ? (
          <div className="mt-4">
            <AlertBanner tone="info">
              {tr('Bản xem trước giao diện: mật khẩu chưa được kiểm tra với máy chủ.')}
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
              {tr('Mật khẩu hiện tại ')}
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
                {tr('Mật khẩu mới ')}
                <span aria-hidden="true" className="text-danger">
                  *
                </span>
              </Label>
              <Input
                id="settings-new-password"
                type="password"
                autoComplete="new-password"
                placeholder={tr('Ít nhất 8 ký tự')}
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
                  className="text-xs leading-4 text-text-secondary"
                >
                  {tr('Từ 8 đến 72 ký tự, khác mật khẩu hiện tại.')}
                </p>
              )}
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="settings-confirm-password">
                {tr('Xác nhận mật khẩu mới ')}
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
                  {tr('Đang lưu…')}
                </>
              ) : (
                tr('Đổi mật khẩu')
              )}
            </Button>
          </div>
        </form>
      </section>

      <section
        aria-labelledby="settings-sessions-heading"
        className="rounded-card border border-border bg-card p-4 sm:p-6"
      >
        <h2
          id="settings-sessions-heading"
          className="font-display text-[17px] font-bold leading-6 tracking-[-0.015em] text-navy-950"
        >
          {tr('Phiên đăng nhập')}
        </h2>
        <p className="mt-0.5 text-[12.5px] leading-5 text-text-secondary">
          {tr('Nghi ngờ tài khoản bị truy cập? Đăng xuất khỏi mọi thiết bị để bảo vệ dữ liệu.')}
        </p>

        {confirmingLogoutAll ? (
          <div
            role="alertdialog"
            aria-labelledby="logout-all-confirm-heading"
            aria-describedby="logout-all-confirm-body"
            className="mt-4 rounded-inner border border-danger/25 bg-danger-bg p-4"
          >
            <p id="logout-all-confirm-heading" className="text-sm font-semibold text-navy-950">
              {tr('Đăng xuất khỏi mọi thiết bị?')}
            </p>
            <p
              id="logout-all-confirm-body"
              className="mt-1 text-[12.5px] leading-5 text-text-secondary"
            >
              {tr('Tất cả thiết bị đang đăng nhập sẽ bị đăng xuất, bao gồm cả thiết bị này.')}
            </p>
            <div className="mt-3 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <Button
                type="button"
                variant="secondary"
                onClick={() => setConfirmingLogoutAll(false)}
              >
                {tr('Hủy')}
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
                {tr('Đăng xuất tất cả')}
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
              {tr('Đăng xuất khỏi mọi thiết bị')}
            </Button>
          </div>
        )}
      </section>

      <AiPrivacyCard className="xl:col-span-2" />
    </div>
  );
}

/**
 * Settings: profile, appearance, security, categories and recurring rules
 * (docs/DESIGN_SYSTEM.md §9.15). Tabs are URL-synced
 * (`?tab=profile|appearance|security|categories|recurring|notifications`, unknown → profile).
 */
export function SettingsPage() {
  const { user } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const [toast, setToast] = useState<ToastState | null>(null);
  const tabListRef = useRef<HTMLDivElement>(null);
  const tab: SettingsTab =
    SETTINGS_TABS.find((item) => item.id === searchParams.get('tab'))?.id ?? 'profile';

  useEffect(() => {
    document.title = tr('Cài đặt · FinMate');
  }, []);

  // Phones cut the tab row off: centre the selected tab. scrollLeft, unlike scrollIntoView, never moves the page.
  useEffect(() => {
    const list = tabListRef.current;
    const selected = list?.querySelector<HTMLElement>('[aria-selected="true"]');
    if (!list || !selected) return;
    list.scrollLeft = selected.offsetLeft - (list.clientWidth - selected.offsetWidth) / 2;
  }, [tab]);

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
      <div className="space-y-5">
        <header className="ledger-rule">
          <h1
            id="settings-page-heading"
            className="font-display text-[28px] font-bold leading-9 tracking-[-0.02em] text-navy-950"
          >
            {tr('Cài đặt')}
          </h1>
          <p className="mt-1 text-sm leading-5 text-text-secondary">
            {tr('Quản lý hồ sơ, giao diện, bảo mật, danh mục, giao dịch định kỳ và thông báo.')}
          </p>
        </header>

        <PageGuide
          id="settings"
          summary={tr(
            'Nơi chỉnh những thiết lập dùng chung cho cả FinMate. Chọn một thẻ bên dưới để xem và thay đổi.',
          )}
          steps={SETTINGS_GUIDE_STEPS}
        />

        <div
          ref={tabListRef}
          role="tablist"
          aria-label={tr('Mục cài đặt')}
          className="scrollbar-none relative flex gap-1 overflow-x-auto border-b border-border"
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
                  '-mb-px h-11 shrink-0 whitespace-nowrap border-b-2 px-4 text-sm font-semibold transition-colors',
                  selected
                    ? 'border-primary text-info-text'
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
          ) : tab === 'appearance' ? (
            <AppearanceTab />
          ) : tab === 'security' ? (
            <SecurityPanel onSaved={notify} />
          ) : tab === 'categories' ? (
            <CategoriesTab onNotify={notify} />
          ) : tab === 'recurring' ? (
            <RecurringTab onNotify={notify} />
          ) : (
            <NotificationsTab onNotify={notify} />
          )}
        </div>
      </div>

      {toast && (
        <div
          role="status"
          className="pointer-events-none fixed inset-x-0 bottom-5 z-50 flex justify-center px-4"
        >
          <p className="enter-message flex max-w-md items-start gap-2 rounded-control border border-border bg-card px-4 py-3 text-[12.5px] font-medium leading-5 text-navy-950 shadow-popover">
            <CircleCheck className="mt-px size-4 shrink-0 text-success" aria-hidden="true" />
            {toast.message}
          </p>
        </div>
      )}
    </AppShell>
  );
}
