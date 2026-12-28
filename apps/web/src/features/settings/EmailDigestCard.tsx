import { tr } from '@/lib/i18n';
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useLocation } from 'react-router';
import { Eye, RefreshCw, Send } from 'lucide-react';
import type { EmailDigestFrequency, UpdateEmailDigestPreferencesInput } from '@finmate/contracts';
import { AlertBanner } from '@/components/ui/alert-banner';
import { Button } from '@/components/ui/button';
import { InfoTooltip } from '@/components/ui/info-tooltip';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Skeleton } from '@/components/ui/skeleton';
import { Switch } from '@/components/ui/switch';
import { formatActivityTime, formatActivityTimestamp } from '@/features/activity/activity-format';
import { Modal } from '@/features/goals/components/Modal';
import {
  useEmailDigestDeliveries,
  useEmailDigestPreferences,
  useSendEmailDigestTest,
  useUpdateEmailDigestPreferences,
} from '@/features/notifications/hooks';
import {
  DELIVERY_STATUS_LABELS,
  DELIVERY_STATUS_TONES,
  EMAIL_DIGEST_ANCHOR,
  deliveryErrorLabel,
} from '@/features/notifications/labels';
import {
  fetchEmailDigestPreview,
  notificationKeys,
} from '@/features/notifications/notifications-api';
import { ApiError, getApiErrorMessage } from '@/lib/api-client';
import { cn } from '@/lib/utils';

const TIME_PATTERN = /^([01]\d|2[0-3]):[0-5]\d$/;

const FREQUENCIES: ReadonlyArray<{ value: EmailDigestFrequency; label: string; helper: string }> = [
  {
    value: 'MONTHLY',
    label: tr('Hàng tháng'),
    helper: tr('Gửi ngày 1 hằng tháng cho báo cáo của tháng trước.'),
  },
  {
    value: 'WEEKLY',
    label: tr('Hàng tuần'),
    helper: tr('Gửi thứ Hai hằng tuần cho tuần trước (thứ Hai – Chủ nhật).'),
  },
];

const isCode = (error: unknown, code: string) => error instanceof ApiError && error.code === code;

function testErrorMessage(error: unknown): string {
  if (isCode(error, 'NOTIFICATION_PROVIDER_UNAVAILABLE'))
    return tr('Không thể gửi email thử. Vui lòng thử lại sau.');
  if (isCode(error, 'NOTIFICATION_CHANNEL_UNAVAILABLE'))
    return tr('Kênh email hiện chưa khả dụng.');
  if (isCode(error, 'RATE_LIMITED'))
    return tr('Bạn thao tác quá nhanh, vui lòng thử lại sau ít phút.');
  return getApiErrorMessage(error, tr('Không thể gửi email thử. Vui lòng thử lại sau.'));
}

/** The email exactly as sent: HTML in a sandboxed iframe (no scripts, no same-origin) + text part. */
function DigestPreviewDialog({
  frequency,
  onClose,
}: {
  frequency: EmailDigestFrequency;
  onClose: () => void;
}) {
  const preview = useQuery({
    queryKey: [...notificationKeys.emailDigest, 'preview', frequency],
    queryFn: () => fetchEmailDigestPreview(frequency),
  });

  return (
    <Modal
      title={tr('Xem trước email báo cáo')}
      description={tr(
        'Email chỉ gồm kỳ báo cáo và liên kết mở FinMate, không có số liệu tài chính.',
      )}
      size="lg"
      onClose={onClose}
    >
      {preview.isPending ? (
        <Skeleton className="h-64 rounded-inner" />
      ) : preview.isError ? (
        <AlertBanner tone="danger" role="alert">
          {getApiErrorMessage(preview.error, tr('Không thể tải bản xem trước. Vui lòng thử lại.'))}
        </AlertBanner>
      ) : (
        <div className="space-y-3">
          <div>
            <p className="text-[12px] text-text-secondary">{tr('Tiêu đề')}</p>
            <p className="text-[13.5px] font-semibold text-navy-950">{preview.data.subject}</p>
          </div>
          <iframe
            title={tr('Nội dung email')}
            sandbox=""
            referrerPolicy="no-referrer"
            srcDoc={preview.data.html}
            className="h-[420px] w-full rounded-inner border border-border bg-card"
          />
          <details>
            <summary className="cursor-pointer py-3 text-[12.5px] font-semibold text-primary">
              {tr('Bản văn bản thuần')}
            </summary>
            <pre className="mt-2 whitespace-pre-wrap break-words rounded-inner bg-surface-subtle p-3 font-sans text-[12px] leading-5 text-navy-900">
              {preview.data.text}
            </pre>
          </details>
        </div>
      )}
    </Modal>
  );
}

/** Ledger of digest emails only (statuses, never content); retries live in “Lịch sử gửi gần đây”. */
function DigestHistory({ timeZone }: { timeZone: string }) {
  const deliveries = useEmailDigestDeliveries();
  const rows = deliveries.data?.pages.flatMap((page) => page?.data ?? []) ?? [];

  return (
    <div className="mt-4 border-t border-border pt-4">
      <h3 className="text-[12.5px] font-semibold text-navy-950">{tr('Lịch sử gửi báo cáo')}</h3>
      {deliveries.isPending ? (
        <Skeleton className="mt-2 h-10 rounded-inner" />
      ) : deliveries.isError && rows.length === 0 ? (
        <p className="mt-2 text-[12px] text-danger-text">
          {getApiErrorMessage(deliveries.error, tr('Không thể tải lịch sử gửi.'))}
        </p>
      ) : rows.length === 0 ? (
        <p className="mt-2 text-[12px] text-text-secondary">
          {tr('Chưa có email báo cáo nào được gửi.')}
        </p>
      ) : (
        <ul className="mt-1 divide-y divide-border" aria-label={tr('Lịch sử gửi báo cáo')}>
          {rows.map((row) => {
            const at = row.sentAt ?? row.lastAttemptAt ?? row.createdAt;
            const reason = row.status === 'SENT' ? null : deliveryErrorLabel(row.lastErrorCode);
            return (
              <li key={row.id} className="py-2">
                <div className="flex flex-wrap items-center gap-2">
                  <span
                    className={cn(
                      'rounded-control px-2 py-0.5 text-[11px] font-semibold',
                      DELIVERY_STATUS_TONES[row.status],
                    )}
                  >
                    {DELIVERY_STATUS_LABELS[row.status]}
                  </span>
                  <span
                    className="text-[12px] text-text-secondary"
                    title={formatActivityTimestamp(at, timeZone)}
                  >
                    {formatActivityTime(at, timeZone)}
                  </span>
                </div>
                {reason ? <p className="mt-0.5 text-[12px] text-text-secondary">{reason}</p> : null}
              </li>
            );
          })}
        </ul>
      )}
      {deliveries.hasNextPage ? (
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="mt-1"
          disabled={deliveries.isFetchingNextPage}
          onClick={() => void deliveries.fetchNextPage()}
        >
          {deliveries.isFetchingNextPage ? tr('Đang tải…') : tr('Xem thêm')}
        </Button>
      ) : null}
    </div>
  );
}

interface EmailDigestCardProps {
  onNotify: (message: string) => void;
}

/**
 * “Báo cáo qua email” (Milo Email Digest, API §16.5): an opt-in monthly/weekly email saying the
 * report is ready (period + link only, never figures). Saved per change, never optimistically.
 */
export function EmailDigestCard({ onNotify }: EmailDigestCardProps) {
  const digest = useEmailDigestPreferences();
  const update = useUpdateEmailDigestPreferences();
  const test = useSendEmailDigestTest();
  const { hash } = useLocation();
  const sectionRef = useRef<HTMLElement>(null);
  const [draftTime, setDraftTime] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [testError, setTestError] = useState<{ message: string; banner: boolean } | null>(null);
  const [previewOpen, setPreviewOpen] = useState(false);
  const loaded = digest.data !== undefined;

  useEffect(() => {
    if (loaded && hash === `#${EMAIL_DIGEST_ANCHOR}`) {
      sectionRef.current?.scrollIntoView({ block: 'start' });
    }
  }, [loaded, hash]);

  const save = (input: UpdateEmailDigestPreferencesInput, success: string) => {
    setSaveError(null);
    update.mutate(input, {
      onSuccess: () => {
        if (input.sendTime) setDraftTime(null);
        onNotify(success);
      },
      onError: (error) => {
        if (isCode(error, 'NOTIFICATION_CHANNEL_UNAVAILABLE')) {
          setSaveError(tr('Kênh email hiện chưa khả dụng. Vui lòng thử lại sau.'));
          void digest.refetch();
        } else {
          setSaveError(
            getApiErrorMessage(
              error,
              tr('Không thể lưu cài đặt báo cáo qua email. Vui lòng thử lại.'),
            ),
          );
        }
      },
    });
  };

  const sendTest = () => {
    setTestError(null);
    test.mutate(undefined, {
      onSuccess: () => onNotify(tr('Đã gửi email báo cáo thử.')),
      onError: (error) =>
        setTestError({
          banner: isCode(error, 'NOTIFICATION_PROVIDER_UNAVAILABLE'),
          message: testErrorMessage(error),
        }),
    });
  };

  const header = (action?: ReactNode, badge?: ReactNode, helper?: string) => (
    <div className="flex items-start justify-between gap-3">
      <div className="min-w-0">
        <div className="flex flex-wrap items-center gap-2">
          <h2
            id="email-digest-heading"
            className="font-display text-[17px] font-bold leading-6 tracking-[-0.015em] text-navy-950"
          >
            {tr('Báo cáo qua email')}
          </h2>
          {/* The digest needs only this switch, not the Email channel switch (email-digest.service). */}
          <InfoTooltip label={tr('Giải thích: Báo cáo qua email')} className="-ml-1">
            {tr(
              'Bật riêng với kênh Email ở trên: kênh Email gửi nhắc nhở, còn mục này gửi email báo cáo định kỳ. Nếu đến giờ gửi mà đang trong giờ yên tĩnh, email sẽ được gửi sau khi hết giờ yên tĩnh.',
            )}
          </InfoTooltip>
          {badge}
        </div>
        {helper ? (
          <p
            id="email-digest-helper"
            className="mt-0.5 text-[12.5px] leading-5 text-text-secondary"
          >
            {helper}
          </p>
        ) : null}
      </div>
      {action}
    </div>
  );

  const sectionProps = {
    id: EMAIL_DIGEST_ANCHOR,
    ref: sectionRef,
    'aria-labelledby': 'email-digest-heading',
    className: 'scroll-mt-24 rounded-card border border-border bg-card p-4 sm:p-6',
  };

  if (digest.isPending) {
    return (
      <section {...sectionProps} aria-busy="true">
        {header()}
        <Skeleton className="mt-4 h-28 rounded-inner" />
      </section>
    );
  }
  if (digest.isError || !digest.data) {
    return (
      <section {...sectionProps}>
        {header()}
        <p className="mt-3 text-[12.5px] text-danger-text">
          {getApiErrorMessage(digest.error, tr('Không thể tải cài đặt báo cáo qua email.'))}
        </p>
        <Button
          type="button"
          variant="secondary"
          size="sm"
          className="mt-2"
          onClick={() => void digest.refetch()}
        >
          <RefreshCw className="size-4" aria-hidden="true" />
          {tr('Thử lại')}
        </Button>
      </section>
    );
  }

  const { enabled, available, frequency, timezone, recipientEmail, nextSendAt } = digest.data;
  const sendTime = draftTime ?? digest.data.sendTime;
  const timeValid = TIME_PATTERN.test(sendTime);
  const timeDirty = sendTime !== digest.data.sendTime;
  const pending = update.isPending;

  const submitTime = (event: FormEvent) => {
    event.preventDefault();
    if (timeValid && timeDirty) save({ sendTime }, tr('Đã lưu giờ gửi báo cáo.'));
  };

  return (
    <section {...sectionProps}>
      {header(
        <Switch
          checked={enabled}
          // Turning off stays possible even if the server channel went away.
          disabled={pending || (!available && !enabled)}
          aria-label={tr('Nhận báo cáo qua email')}
          aria-describedby="email-digest-helper"
          onCheckedChange={(next) =>
            save(
              { enabled: next },
              next ? tr('Đã bật báo cáo qua email.') : tr('Đã tắt báo cáo qua email.'),
            )
          }
        />,
        <span
          className={cn(
            'rounded-control px-2 py-0.5 text-[11px] font-semibold',
            available ? 'bg-success-bg text-success-text' : 'bg-warning-bg text-warning-text',
          )}
        >
          {available ? tr('Khả dụng') : tr('Chưa khả dụng')}
        </span>,
        available
          ? tr(
              'Email báo bạn biết báo cáo mới đã sẵn sàng, kèm liên kết mở FinMate, không chứa số tiền hay chi tiết giao dịch.',
            )
          : tr('Kênh email chưa được máy chủ bật.'),
      )}

      {saveError ? (
        <AlertBanner tone="danger" role="alert" className="mt-3">
          {saveError}
        </AlertBanner>
      ) : null}

      <fieldset disabled={pending} className="mt-4 min-w-0">
        <legend className="text-[12.5px] font-semibold text-navy-950">{tr('Tần suất')}</legend>
        <div className="mt-2 flex flex-wrap gap-x-5 gap-y-2">
          {FREQUENCIES.map((option) => (
            <label
              key={option.value}
              className="flex min-h-11 items-center gap-2 text-[13px] lg:min-h-9"
            >
              <input
                type="radio"
                name="email-digest-frequency"
                value={option.value}
                checked={frequency === option.value}
                onChange={() =>
                  save(
                    { frequency: option.value },
                    tr('Đã chuyển sang báo cáo {0}.', option.label.toLowerCase()),
                  )
                }
                className="size-4 shrink-0 accent-primary"
              />
              {option.label}
            </label>
          ))}
        </div>
        <p className="mt-1 text-[12px] text-text-secondary">
          {FREQUENCIES.find((option) => option.value === frequency)?.helper}
        </p>
      </fieldset>

      <form noValidate onSubmit={submitTime} className="mt-4 flex flex-wrap items-end gap-3">
        <div className="space-y-1.5">
          <Label htmlFor="email-digest-send-time">{tr('Giờ gửi')}</Label>
          <Input
            id="email-digest-send-time"
            type="time"
            step={60}
            value={sendTime}
            disabled={pending}
            aria-invalid={timeValid ? undefined : true}
            aria-describedby="email-digest-timezone"
            onChange={(event) => setDraftTime(event.target.value)}
            className="w-36"
          />
        </div>
        <Button type="submit" variant="secondary" disabled={!timeDirty || !timeValid || pending}>
          {tr('Lưu giờ gửi')}
        </Button>
      </form>
      <p id="email-digest-timezone" className="mt-1.5 text-[12px] text-text-secondary">
        {timeValid
          ? tr('Theo múi giờ {0}.', timezone)
          : tr('Vui lòng nhập giờ theo định dạng HH:mm.')}
      </p>

      <div className="mt-4 border-t border-border pt-4">
        <div className="flex items-baseline gap-1.5">
          <p className="shrink-0 text-[12px] text-text-secondary">{tr('Gửi tới')}</p>
          <p className="truncate text-[13px] font-semibold text-navy-950">{recipientEmail}</p>
        </div>
        <p className="mt-1 text-[12px] text-text-secondary">
          {tr(
            'Luôn là email tài khoản của bạn. {0}',
            enabled
              ? nextSendAt
                ? tr('Lần gửi tiếp theo: {0}.', formatActivityTimestamp(nextSendAt, timezone))
                : tr('Tạm dừng vì kênh email chưa khả dụng.')
              : tr('Bật để nhận email báo cáo định kỳ.'),
          )}
        </p>
      </div>

      <div className="mt-3 flex flex-wrap gap-2">
        <Button type="button" variant="outline" size="sm" onClick={() => setPreviewOpen(true)}>
          <Eye className="size-4" aria-hidden="true" />
          {tr('Xem trước')}
        </Button>
        {available ? (
          <Button
            type="button"
            variant="secondary"
            size="sm"
            disabled={test.isPending}
            onClick={sendTest}
          >
            <Send className="size-4" aria-hidden="true" />
            {test.isPending ? tr('Đang gửi…') : tr('Gửi thử tới email của tôi')}
          </Button>
        ) : null}
      </div>
      {testError?.banner ? (
        <AlertBanner tone="danger" role="alert" className="mt-3">
          {testError.message}
        </AlertBanner>
      ) : testError ? (
        <p role="alert" className="mt-2 text-[12px] font-medium text-danger-text">
          {testError.message}
        </p>
      ) : null}

      <DigestHistory timeZone={timezone} />

      {previewOpen ? (
        <DigestPreviewDialog frequency={frequency} onClose={() => setPreviewOpen(false)} />
      ) : null}
    </section>
  );
}
