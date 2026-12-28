import { tr } from '@/lib/i18n';
import { useState } from 'react';
import { RefreshCw } from 'lucide-react';
import type { NotificationChannel } from '@finmate/contracts';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { formatActivityTime } from '@/features/activity/activity-format';
import { useAuth } from '@/features/auth/auth-context';
import { useDeliveries, useRetryDelivery } from '@/features/notifications/hooks';
import {
  CHANNEL_LABELS,
  DELIVERY_STATUS_LABELS,
  DELIVERY_STATUS_TONES,
  deliveryErrorLabel,
} from '@/features/notifications/labels';
import { getApiErrorMessage } from '@/lib/api-client';
import { cn } from '@/lib/utils';

const FILTERS: ReadonlyArray<{ value: NotificationChannel | null; label: string }> = [
  { value: null, label: tr('Tất cả') },
  { value: 'WEB_PUSH', label: CHANNEL_LABELS.WEB_PUSH },
  { value: 'EMAIL', label: CHANNEL_LABELS.EMAIL },
  { value: 'ZALO_ZNS', label: CHANNEL_LABELS.ZALO_ZNS },
];

/** "Lịch sử gửi gần đây": external delivery statuses only, never notification content. */
export function DeliveryHistoryCard() {
  const { user } = useAuth();
  const timeZone = user?.timezone ?? 'Asia/Ho_Chi_Minh';
  const [channel, setChannel] = useState<NotificationChannel | null>(null);
  const deliveries = useDeliveries(channel);
  const retry = useRetryDelivery();
  const [rowErrors, setRowErrors] = useState<Record<string, string>>({});
  const rows = deliveries.data?.pages.flatMap((page) => page?.data ?? []) ?? [];

  const retryRow = (id: string) => {
    setRowErrors(({ [id]: _cleared, ...rest }) => rest);
    retry.mutate(id, {
      onError: (error) =>
        setRowErrors((current) => ({
          ...current,
          [id]: getApiErrorMessage(error, tr('Không thể gửi lại. Vui lòng thử lại sau.')),
        })),
    });
  };

  return (
    <section
      aria-labelledby="delivery-history-heading"
      className="rounded-card border border-border bg-card"
    >
      <div className="p-4 sm:px-6 sm:pt-6">
        <h2
          id="delivery-history-heading"
          className="font-display text-[17px] font-bold leading-6 tracking-[-0.015em] text-navy-950"
        >
          {tr('Lịch sử gửi gần đây')}
        </h2>
        <p className="mt-0.5 text-[12.5px] leading-5 text-text-secondary">
          {tr('Chỉ hiển thị trạng thái gửi bên ngoài; nội dung thông báo không được lưu ở đây.')}
        </p>
        <div className="mt-4 flex flex-wrap gap-2" role="group" aria-label={tr('Lọc theo kênh')}>
          {FILTERS.map((filter) => (
            <button
              key={filter.label}
              type="button"
              aria-pressed={channel === filter.value}
              onClick={() => setChannel(filter.value)}
              className={cn(
                'h-11 rounded-control border px-3 text-[12.5px] font-semibold transition-colors lg:h-10',
                channel === filter.value
                  ? 'border-primary bg-info-bg text-info-text'
                  : 'border-border text-text-secondary hover:bg-surface-hover',
              )}
            >
              {filter.label}
            </button>
          ))}
        </div>
      </div>

      {deliveries.isPending ? (
        <div className="space-y-3 border-t border-border px-4 py-4 sm:px-6" aria-busy="true">
          <Skeleton className="h-10 rounded-inner" />
          <Skeleton className="h-10 rounded-inner" />
        </div>
      ) : deliveries.isError && rows.length === 0 ? (
        <div className="border-t border-border px-4 py-5 text-center sm:px-6">
          <p className="text-[12.5px] text-danger-text">
            {getApiErrorMessage(deliveries.error, tr('Không thể tải lịch sử gửi.'))}
          </p>
          <Button
            type="button"
            variant="secondary"
            size="sm"
            className="mt-2"
            onClick={() => void deliveries.refetch()}
          >
            <RefreshCw className="size-4" aria-hidden="true" />
            {tr('Thử lại')}
          </Button>
        </div>
      ) : rows.length === 0 ? (
        <p className="border-t border-border px-4 py-6 text-center text-[12.5px] text-text-secondary sm:px-6">
          {tr('Chưa có lần gửi thông báo bên ngoài nào.')}
        </p>
      ) : (
        <>
          <ul className="divide-y divide-border border-t border-border">
            {rows.map((row) => {
              const retrying = retry.isPending && retry.variables === row.id;
              const reason = row.status === 'SENT' ? null : deliveryErrorLabel(row.lastErrorCode);
              return (
                <li
                  key={row.id}
                  className="flex flex-col gap-2 px-4 py-3 sm:flex-row sm:items-center sm:justify-between sm:px-6"
                >
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-[13px] font-semibold text-navy-950">
                        {CHANNEL_LABELS[row.channel]}
                      </span>
                      <span
                        className={cn(
                          'rounded-control px-2 py-0.5 text-[11px] font-semibold',
                          DELIVERY_STATUS_TONES[row.status],
                        )}
                      >
                        {DELIVERY_STATUS_LABELS[row.status]}
                      </span>
                    </div>
                    <p className="mt-0.5 text-[12px] text-text-secondary">
                      {tr(
                        '{0} · Lần thử {1}/{2}',
                        formatActivityTime(row.lastAttemptAt ?? row.createdAt, timeZone),
                        row.attemptCount,
                        row.maxAttempts,
                      )}
                    </p>
                    {reason ? (
                      <p
                        className={cn(
                          'mt-0.5 text-[12px]',
                          row.status === 'FAILED' ? 'text-danger-text' : 'text-text-secondary',
                        )}
                      >
                        {reason}
                      </p>
                    ) : null}
                    {rowErrors[row.id] ? (
                      <p role="alert" className="mt-0.5 text-[12px] font-medium text-danger-text">
                        {rowErrors[row.id]}
                      </p>
                    ) : null}
                  </div>
                  {row.status === 'FAILED' ? (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="self-start sm:self-center"
                      disabled={retrying}
                      onClick={() => retryRow(row.id)}
                    >
                      {retrying ? tr('Đang thử lại…') : tr('Thử lại')}
                    </Button>
                  ) : null}
                </li>
              );
            })}
          </ul>
          {deliveries.hasNextPage ? (
            <div className="border-t border-border px-4 py-3 text-center sm:px-6">
              <Button
                type="button"
                variant="ghost"
                size="sm"
                disabled={deliveries.isFetchingNextPage}
                onClick={() => void deliveries.fetchNextPage()}
              >
                {deliveries.isFetchingNextPage ? tr('Đang tải…') : tr('Xem thêm')}
              </Button>
            </div>
          ) : null}
        </>
      )}
    </section>
  );
}
