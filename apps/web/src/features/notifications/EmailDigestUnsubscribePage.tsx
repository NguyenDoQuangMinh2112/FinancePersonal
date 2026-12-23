import { useEffect } from 'react';
import { useMutation } from '@tanstack/react-query';
import { Link, useSearchParams } from 'react-router';
import { MailX } from 'lucide-react';
import { BrandLogo } from '@/components/brand/BrandMark';
import { AlertBanner } from '@/components/ui/alert-banner';
import { Button } from '@/components/ui/button';
import { ApiError, getApiErrorMessage } from '@/lib/api-client';
import { EMAIL_DIGEST_SETTINGS_PATH } from './labels';
import { unsubscribeEmailDigest } from './notifications-api';

/**
 * Public `/email-digest/unsubscribe?token=` (works signed out). Nothing happens on load: the
 * user confirms with a click (POST), so mail link scanners that GET the URL unsubscribe no one.
 */
export function EmailDigestUnsubscribePage() {
  const [searchParams] = useSearchParams();
  const token = searchParams.get('token')?.trim() ?? '';
  const unsubscribe = useMutation({ mutationFn: () => unsubscribeEmailDigest(token) });
  const invalid =
    !token ||
    (unsubscribe.error instanceof ApiError && unsubscribe.error.code === 'VALIDATION_ERROR');

  useEffect(() => {
    document.title = 'Hủy nhận báo cáo qua email · FinMate';
  }, []);

  const settingsLink = (
    <Button asChild variant="outline" className="mt-4">
      <Link to={EMAIL_DIGEST_SETTINGS_PATH}>Mở cài đặt thông báo</Link>
    </Button>
  );

  return (
    <div className="app-canvas flex min-h-screen flex-col items-center px-4 py-10">
      <BrandLogo className="w-[168px]" />
      <main className="mt-8 w-full max-w-md">
        <section
          aria-labelledby="unsubscribe-heading"
          className="rounded-card border border-border bg-card p-5 shadow-card sm:p-6"
        >
          <span
            aria-hidden="true"
            className="flex size-10 items-center justify-center rounded-inner bg-info-bg text-primary"
          >
            <MailX className="size-5" strokeWidth={2} />
          </span>
          <h1
            id="unsubscribe-heading"
            className="mt-3 font-display text-[21px] font-bold leading-7 tracking-[-0.015em] text-navy-950"
          >
            Hủy nhận báo cáo qua email
          </h1>

          {unsubscribe.isSuccess ? (
            <>
              <AlertBanner tone="success" role="status" className="mt-3">
                Bạn đã hủy nhận báo cáo qua email. FinMate sẽ không gửi email báo cáo định kỳ nữa.
              </AlertBanner>
              <p className="mt-3 text-[13px] leading-5 text-text-secondary">
                Bạn có thể bật lại bất cứ lúc nào trong Cài đặt → Thông báo.
              </p>
              {settingsLink}
            </>
          ) : invalid ? (
            <>
              <AlertBanner tone="danger" role="alert" className="mt-3">
                Liên kết hủy nhận không hợp lệ hoặc đã hết hạn.
              </AlertBanner>
              <p className="mt-3 text-[13px] leading-5 text-text-secondary">
                Hãy đăng nhập FinMate và tắt “Báo cáo qua email” trong Cài đặt → Thông báo.
              </p>
              {settingsLink}
            </>
          ) : (
            <>
              <p className="mt-2 text-[13px] leading-5 text-text-secondary">
                Bạn sẽ ngừng nhận email báo cáo định kỳ từ FinMate. Thông báo trong ứng dụng không
                bị ảnh hưởng.
              </p>
              {unsubscribe.isError ? (
                <AlertBanner tone="danger" role="alert" className="mt-3">
                  {getApiErrorMessage(
                    unsubscribe.error,
                    'Không thể hủy nhận lúc này. Vui lòng thử lại.',
                  )}
                </AlertBanner>
              ) : null}
              <Button
                type="button"
                className="mt-4 w-full"
                disabled={unsubscribe.isPending}
                onClick={() => unsubscribe.mutate()}
              >
                {unsubscribe.isPending ? 'Đang xử lý…' : 'Xác nhận hủy nhận'}
              </Button>
            </>
          )}
        </section>
      </main>
    </div>
  );
}
