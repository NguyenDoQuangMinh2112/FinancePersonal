import { useEffect, useRef, useState } from 'react';
import { zodResolver } from '@hookform/resolvers/zod';
import {
  CircleAlert,
  Eye,
  EyeOff,
  LoaderCircle,
  LockKeyhole,
  Mail,
  UserPlus,
  UserRound,
} from 'lucide-react';
import { useForm } from 'react-hook-form';
import { Navigate, useLocation, useNavigate } from 'react-router';
import { AlertBanner } from '@/components/ui/alert-banner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { AuthLayout } from './AuthLayout';
import { useAuth } from './auth-context';
import { getRegisterErrorDisplay, type AuthErrorDisplay } from './errors';
import { registerSchema, type RegisterFormValues } from './register-schema';
import { resolveReturnTo } from './return-to';

const FIELD_CLASS =
  'h-12 rounded-[14px] border-[#dfe4f3] bg-[#f8f9ff] pl-11 pr-4 text-sm text-navy-950 shadow-none placeholder:text-[#8a94ae] focus-visible:border-primary focus-visible:bg-white focus-visible:ring-[3px] focus-visible:ring-[rgba(79,125,243,0.18)] lg:h-12';
const FIELD_ICON_CLASS =
  'pointer-events-none absolute left-4 top-1/2 size-[18px] -translate-y-1/2 text-[#7d88aa]';

/**
 * Register screen — docs/DESIGN_SYSTEM.md §9.16 with the supplied visual
 * reference. Personal account only; success signs the user in and sends new
 * accounts to `/onboarding`.
 */
export function RegisterPage() {
  const { user, register: registerAccount } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [showPassword, setShowPassword] = useState(false);
  const [serverError, setServerError] = useState<AuthErrorDisplay | null>(null);
  const errorRef = useRef<HTMLDivElement>(null);

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<RegisterFormValues>({
    resolver: zodResolver(registerSchema),
    mode: 'onTouched',
    defaultValues: { displayName: '', email: '', password: '' },
  });

  useEffect(() => {
    document.title = 'Tạo tài khoản · FinMate';
  }, []);

  useEffect(() => {
    if (serverError) errorRef.current?.focus();
  }, [serverError]);

  if (user) {
    return (
      <Navigate to={user.onboarded ? resolveReturnTo(location.state) : '/onboarding'} replace />
    );
  }

  const onSubmit = handleSubmit(async (values) => {
    setServerError(null);
    try {
      await registerAccount({
        displayName: values.displayName,
        email: values.email,
        password: values.password,
      });
      navigate('/onboarding', { replace: true });
    } catch (error) {
      setServerError(getRegisterErrorDisplay(error));
    }
  });

  return (
    <AuthLayout
      activeTab="register"
      title="Tạo tài khoản"
      subtitle="Bắt đầu quản lý chi tiêu cá nhân cùng FinMate."
    >
      {serverError ? (
        <div ref={errorRef} tabIndex={-1} className="mb-4 outline-none">
          <AlertBanner tone="danger" title={serverError.title} role="alert">
            {serverError.message}
          </AlertBanner>
        </div>
      ) : null}

      <form noValidate onSubmit={onSubmit} className="space-y-4">
        <div>
          <Label htmlFor="register-display-name" className="sr-only">
            Tên hiển thị
          </Label>
          <div className="relative">
            <UserRound className={FIELD_ICON_CLASS} aria-hidden="true" />
            <Input
              id="register-display-name"
              type="text"
              autoComplete="name"
              placeholder="Tên hiển thị (ví dụ: Minh)"
              className={FIELD_CLASS}
              aria-required="true"
              aria-invalid={errors.displayName ? true : undefined}
              aria-describedby={errors.displayName ? 'register-display-name-error' : undefined}
              disabled={isSubmitting}
              {...register('displayName')}
            />
          </div>
          {errors.displayName ? (
            <p
              id="register-display-name-error"
              className="mt-1.5 flex items-start gap-1.5 text-xs leading-4 text-danger-text"
            >
              <CircleAlert className="mt-px size-3.5 shrink-0" aria-hidden="true" />
              <span>{errors.displayName.message}</span>
            </p>
          ) : null}
        </div>

        <div>
          <Label htmlFor="register-email" className="sr-only">
            Email
          </Label>
          <div className="relative">
            <Mail className={FIELD_ICON_CLASS} aria-hidden="true" />
            <Input
              id="register-email"
              type="email"
              inputMode="email"
              autoComplete="email"
              autoCapitalize="none"
              spellCheck={false}
              placeholder="Email của bạn"
              className={FIELD_CLASS}
              aria-required="true"
              aria-invalid={errors.email ? true : undefined}
              aria-describedby={errors.email ? 'register-email-error' : undefined}
              disabled={isSubmitting}
              {...register('email')}
            />
          </div>
          {errors.email ? (
            <p
              id="register-email-error"
              className="mt-1.5 flex items-start gap-1.5 text-xs leading-4 text-danger-text"
            >
              <CircleAlert className="mt-px size-3.5 shrink-0" aria-hidden="true" />
              <span>{errors.email.message}</span>
            </p>
          ) : null}
        </div>

        <div>
          <Label htmlFor="register-password" className="sr-only">
            Mật khẩu
          </Label>
          <div className="relative">
            <LockKeyhole className={FIELD_ICON_CLASS} aria-hidden="true" />
            <Input
              id="register-password"
              type={showPassword ? 'text' : 'password'}
              autoComplete="new-password"
              placeholder="Mật khẩu (ít nhất 8 ký tự)"
              className={`${FIELD_CLASS} pr-11`}
              aria-required="true"
              aria-invalid={errors.password ? true : undefined}
              aria-describedby={
                errors.password ? 'register-password-error' : 'register-password-helper'
              }
              disabled={isSubmitting}
              {...register('password')}
            />
            <button
              type="button"
              onClick={() => setShowPassword((visible) => !visible)}
              aria-label={showPassword ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}
              aria-pressed={showPassword}
              aria-controls="register-password"
              className="absolute inset-y-0 right-0 flex w-11 items-center justify-center rounded-r-[14px] text-[#7d88aa] transition-colors hover:text-navy-900"
            >
              {showPassword ? (
                <EyeOff className="size-[18px]" aria-hidden="true" />
              ) : (
                <Eye className="size-[18px]" aria-hidden="true" />
              )}
            </button>
          </div>
          {errors.password ? (
            <p
              id="register-password-error"
              className="mt-1.5 flex items-start gap-1.5 text-xs leading-4 text-danger-text"
            >
              <CircleAlert className="mt-px size-3.5 shrink-0" aria-hidden="true" />
              <span>{errors.password.message}</span>
            </p>
          ) : (
            <p
              id="register-password-helper"
              className="mt-1.5 text-xs leading-4 text-text-tertiary"
            >
              Từ 8 đến 72 ký tự. Bạn có thể bổ sung hồ sơ và tài khoản đầu tiên ở bước tiếp theo.
            </p>
          )}
        </div>

        <Button
          type="submit"
          variant="brand"
          size="lg"
          className="mt-1 h-12 w-full rounded-[14px] text-[15px] font-bold"
          disabled={isSubmitting}
        >
          {isSubmitting ? (
            <>
              <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
              Đang tạo tài khoản…
            </>
          ) : (
            <>
              <UserPlus className="size-[18px]" aria-hidden="true" />
              Tạo tài khoản
            </>
          )}
        </Button>
      </form>
    </AuthLayout>
  );
}
