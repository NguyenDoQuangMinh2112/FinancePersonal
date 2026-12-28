import { tr } from '@/lib/i18n';
import { useEffect, useRef, useState } from 'react';
import { zodResolver } from '@hookform/resolvers/zod';
import { Eye, EyeOff, LoaderCircle, LockKeyhole, Mail, UserPlus, UserRound } from 'lucide-react';
import { useForm } from 'react-hook-form';
import { Navigate, useLocation, useNavigate } from 'react-router';
import { AlertBanner } from '@/components/ui/alert-banner';
import { Button } from '@/components/ui/button';
import { FormField } from '@/components/ui/form-field';
import { Input } from '@/components/ui/input';
import { AuthLayout } from './AuthLayout';
import { useAuth } from './auth-context';
import { getRegisterErrorDisplay, type AuthErrorDisplay } from './errors';
import { registerSchema, type RegisterFormValues } from './register-schema';
import { resolveReturnTo } from './return-to';

const FIELD_CLASS = 'h-12 pl-11 pr-4 lg:h-12';
const FIELD_ICON_CLASS =
  'pointer-events-none absolute left-3.5 top-1/2 size-[18px] -translate-y-1/2 text-text-tertiary';

/**
 * Register screen - personal account only; success signs the user in and sends
 * new accounts to `/onboarding`.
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
    document.title = tr('Tạo tài khoản · FinMate');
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
      title={tr('Tạo tài khoản')}
      subtitle={tr('Bắt đầu quản lý chi tiêu cá nhân cùng FinMate.')}
    >
      {serverError ? (
        <div ref={errorRef} tabIndex={-1} className="mb-4 outline-none">
          <AlertBanner tone="danger" title={serverError.title} role="alert">
            {serverError.message}
          </AlertBanner>
        </div>
      ) : null}

      <form noValidate onSubmit={onSubmit} className="space-y-4">
        <FormField
          id="register-display-name"
          label={tr('Tên hiển thị')}
          required
          hint={tr('FinMate dùng tên này để chào bạn, tối đa 50 ký tự.')}
          error={errors.displayName?.message}
        >
          {(field) => (
            <div className="relative">
              <UserRound className={FIELD_ICON_CLASS} aria-hidden="true" />
              <Input
                {...field}
                type="text"
                autoComplete="name"
                placeholder={tr('Ví dụ: Minh')}
                className={FIELD_CLASS}
                disabled={isSubmitting}
                {...register('displayName')}
              />
            </div>
          )}
        </FormField>

        <FormField
          id="register-email"
          label="Email"
          required
          hint={tr('Bạn sẽ dùng email này để đăng nhập.')}
          error={errors.email?.message}
        >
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
                placeholder={tr('Ví dụ: minh@gmail.com')}
                className={FIELD_CLASS}
                disabled={isSubmitting}
                {...register('email')}
              />
            </div>
          )}
        </FormField>

        <FormField
          id="register-password"
          label={tr('Mật khẩu')}
          required
          hint={tr('Từ 8 đến 72 ký tự, không bắt buộc chữ hoa, chữ số hay ký tự đặc biệt.')}
          error={errors.password?.message}
        >
          {(field) => (
            <div className="relative">
              <LockKeyhole className={FIELD_ICON_CLASS} aria-hidden="true" />
              <Input
                {...field}
                type={showPassword ? 'text' : 'password'}
                autoComplete="new-password"
                placeholder={tr('Ít nhất 8 ký tự')}
                className={`${FIELD_CLASS} pr-11`}
                disabled={isSubmitting}
                {...register('password')}
              />
              <button
                type="button"
                onClick={() => setShowPassword((visible) => !visible)}
                aria-label={showPassword ? tr('Ẩn mật khẩu') : tr('Hiện mật khẩu')}
                aria-pressed={showPassword}
                aria-controls="register-password"
                className="absolute inset-y-0 right-0 flex w-11 items-center justify-center rounded-r-control text-text-tertiary transition-colors hover:text-navy-900"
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

        <Button type="submit" size="lg" className="mt-1 w-full" disabled={isSubmitting}>
          {isSubmitting ? (
            <>
              <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
              {tr('Đang tạo tài khoản…')}
            </>
          ) : (
            <>
              <UserPlus className="size-[18px]" aria-hidden="true" />
              {tr('Tạo tài khoản')}
            </>
          )}
        </Button>
        <p className="text-center text-xs leading-[18px] text-text-secondary">
          {tr(
            'Bước tiếp theo: xác nhận hồ sơ và thêm ví hoặc tài khoản ngân hàng bạn đang dùng (có thể bỏ qua).',
          )}
        </p>
      </form>
    </AuthLayout>
  );
}
