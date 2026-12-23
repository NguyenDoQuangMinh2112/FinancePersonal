import { useEffect, useRef, useState } from 'react';
import { zodResolver } from '@hookform/resolvers/zod';
import { Eye, EyeOff, LoaderCircle, LockKeyhole, LogIn, Mail } from 'lucide-react';
import { useForm } from 'react-hook-form';
import { Navigate, useLocation, useNavigate } from 'react-router';
import { AlertBanner } from '@/components/ui/alert-banner';
import { Button } from '@/components/ui/button';
import { FormField } from '@/components/ui/form-field';
import { Input } from '@/components/ui/input';
import { AuthLayout } from './AuthLayout';
import { useAuth } from './auth-context';
import { getAuthErrorDisplay, type AuthErrorDisplay } from './errors';
import { loginSchema, type LoginFormValues } from './login-schema';
import { resolveReturnTo } from './return-to';

const FIELD_CLASS =
  'h-12 rounded-[14px] border-[#dfe4f3] bg-[#f8f9ff] pl-11 pr-4 text-sm text-navy-950 shadow-none placeholder:text-[#8a94ae] focus-visible:border-primary focus-visible:bg-white focus-visible:ring-[3px] focus-visible:ring-[rgba(79,125,243,0.18)] lg:h-12';
const FIELD_ICON_CLASS =
  'pointer-events-none absolute left-4 top-1/2 size-[18px] -translate-y-1/2 text-[#7d88aa]';

/**
 * Login screen — docs/DESIGN_SYSTEM.md §9.16 with the supplied visual
 * reference: sunrise valley backdrop, brand/feature overlay and floating auth
 * card. Personal auth only (no invite or join entry); success goes to
 * `returnTo` or `/dashboard`.
 */
export function LoginPage() {
  const { user, login } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [showPassword, setShowPassword] = useState(false);
  const [remember, setRemember] = useState(true);
  const [recoveryHint, setRecoveryHint] = useState(false);
  const [serverError, setServerError] = useState<AuthErrorDisplay | null>(null);
  const errorRef = useRef<HTMLDivElement>(null);
  const returnTo = resolveReturnTo(location.state);

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<LoginFormValues>({
    resolver: zodResolver(loginSchema),
    mode: 'onTouched',
    defaultValues: { email: '', password: '' },
  });

  useEffect(() => {
    document.title = 'Đăng nhập · FinMate';
  }, []);

  useEffect(() => {
    if (serverError) errorRef.current?.focus();
  }, [serverError]);

  if (user) {
    return <Navigate to={user.onboarded ? returnTo : '/onboarding'} replace />;
  }

  const onSubmit = handleSubmit(async (values) => {
    setServerError(null);
    setRecoveryHint(false);
    try {
      await login({ email: values.email, password: values.password, remember });
      navigate(returnTo, { replace: true });
    } catch (error) {
      setServerError(getAuthErrorDisplay(error));
    }
  });

  return (
    <AuthLayout
      activeTab="login"
      title="Chào mừng trở lại!"
      subtitle="Đăng nhập để tiếp tục quản lý tài chính cá nhân của bạn."
    >
      {serverError ? (
        <div ref={errorRef} tabIndex={-1} className="mb-4 outline-none">
          <AlertBanner tone="danger" title={serverError.title} role="alert">
            {serverError.message}
          </AlertBanner>
        </div>
      ) : null}

      <form noValidate onSubmit={onSubmit} className="space-y-4">
        <FormField id="login-email" label="Email" required error={errors.email?.message}>
          {(field) => (
            <div className="relative">
              <Mail className={FIELD_ICON_CLASS} aria-hidden="true" />
              <Input
                {...field}
                type="email"
                inputMode="email"
                autoComplete="email"
                autoCapitalize="none"
                spellCheck={false}
                placeholder="Ví dụ: minh@gmail.com"
                className={FIELD_CLASS}
                disabled={isSubmitting}
                {...register('email')}
              />
            </div>
          )}
        </FormField>

        <FormField
          id="login-password"
          label="Mật khẩu"
          required
          hint="Mật khẩu bạn đặt khi đăng ký, dài từ 8 đến 72 ký tự."
          error={errors.password?.message}
        >
          {(field) => (
            <div className="relative">
              <LockKeyhole className={FIELD_ICON_CLASS} aria-hidden="true" />
              <Input
                {...field}
                type={showPassword ? 'text' : 'password'}
                autoComplete="current-password"
                placeholder="Nhập mật khẩu"
                className={`${FIELD_CLASS} pr-11`}
                disabled={isSubmitting}
                {...register('password')}
              />
              <button
                type="button"
                onClick={() => setShowPassword((visible) => !visible)}
                aria-label={showPassword ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}
                aria-pressed={showPassword}
                aria-controls="login-password"
                className="absolute inset-y-0 right-0 flex w-11 items-center justify-center rounded-r-[14px] text-[#7d88aa] transition-colors hover:text-navy-900"
              >
                {showPassword ? (
                  <EyeOff className="size-[18px]" aria-hidden="true" />
                ) : (
                  <Eye className="size-[18px]" aria-hidden="true" />
                )}
              </button>
            </div>
          )}
        </FormField>

        <div className="flex items-center justify-between gap-3 pt-0.5">
          <label
            htmlFor="login-remember"
            className="flex cursor-pointer items-center gap-2 text-[13px] font-medium leading-5 text-text-secondary select-none"
          >
            <input
              id="login-remember"
              type="checkbox"
              checked={remember}
              onChange={(event) => setRemember(event.target.checked)}
              disabled={isSubmitting}
              className="size-4 shrink-0 cursor-pointer rounded-[5px] border border-[#cbd3e8] accent-primary"
            />
            Ghi nhớ đăng nhập
          </label>
          <button
            type="button"
            onClick={() => setRecoveryHint(true)}
            className="text-[13px] font-semibold leading-5 text-primary underline-offset-4 transition-colors hover:text-blue-600 hover:underline"
          >
            Quên mật khẩu?
          </button>
        </div>

        {recoveryHint ? (
          <AlertBanner tone="info" role="status">
            Tính năng khôi phục mật khẩu sẽ khả dụng khi hệ thống tài khoản chính thức được kết nối.
          </AlertBanner>
        ) : null}

        <Button
          type="submit"
          variant="brand"
          size="lg"
          className="h-12 w-full rounded-[14px] text-[15px] font-bold"
          disabled={isSubmitting}
        >
          {isSubmitting ? (
            <>
              <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
              Đang đăng nhập…
            </>
          ) : (
            <>
              <LogIn className="size-[18px]" aria-hidden="true" />
              Đăng nhập
            </>
          )}
        </Button>
      </form>
    </AuthLayout>
  );
}
