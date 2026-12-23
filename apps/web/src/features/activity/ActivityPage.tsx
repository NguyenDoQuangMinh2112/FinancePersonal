import { useEffect, useState } from 'react';
import { useInfiniteQuery } from '@tanstack/react-query';
import { DEFAULT_TIMEZONE } from '@finmate/contracts';
import { History, LoaderCircle, RefreshCw } from 'lucide-react';
import { Link, useSearchParams } from 'react-router';
import { AppShell } from '@/components/layout/AppShell';
import { DataLoadState } from '@/components/layout/DataLoadState';
import { MiloEmptyState } from '@/components/milo/MiloEmptyState';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { PageGuide } from '@/components/ui/page-guide';
import { Select } from '@/components/ui/select';
import { retryUnlessClientError } from '@/features/accounts/accounts-api';
import { useAuth } from '@/features/auth/auth-context';
import { shellData } from '@/features/dashboard/shell-data';
import { Toast } from '@/features/goals/components/Toast';
import { getApiErrorMessage } from '@/lib/api-client';
import { fetchActivity } from './activity-api';
import { ACTIVITY_FILTERS, parseActivityFilter } from './activity-format';
import { ActivityRow } from './ActivityRow';

interface ToastState {
  id: number;
  message: string;
}

/**
 * `/activity` — newest-first audit feed from `GET /activity`, paged by cursor
 * ("Tải thêm"). The record-type filter is URL-synced (`?type=`).
 */
export function ActivityPage() {
  const { user } = useAuth();
  const timeZone = user?.timezone ?? DEFAULT_TIMEZONE;
  const [searchParams, setSearchParams] = useSearchParams();
  const entityType = parseActivityFilter(searchParams.get('type'));
  const [toast, setToast] = useState<ToastState | null>(null);

  useEffect(() => {
    document.title = 'Hoạt động gần đây · FinMate';
  }, []);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), 4200);
    return () => window.clearTimeout(timer);
  }, [toast]);

  const notify = (message: string) => {
    setToast((current) => ({ id: (current?.id ?? 0) + 1, message }));
  };

  const feed = useInfiniteQuery({
    queryKey: ['activity', { entityType }],
    queryFn: ({ pageParam }) =>
      fetchActivity({ cursor: pageParam, entityType: entityType ?? undefined }),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) =>
      last.pageInfo.hasMore ? (last.pageInfo.nextCursor ?? undefined) : undefined,
    enabled: Boolean(user),
    // Every other module writes to this feed, so reopening the page always refetches.
    staleTime: 0,
    retry: retryUnlessClientError,
  });

  const setFilter = (value: string) => {
    setSearchParams(value ? { type: value } : {}, { replace: true });
  };

  const items = feed.data?.pages.flatMap((page) => page.data) ?? [];
  const loadError =
    feed.isError && !feed.data
      ? getApiErrorMessage(feed.error, 'Không thể tải hoạt động gần đây.')
      : null;

  return (
    <AppShell
      profile={{ displayName: user?.displayName ?? shellData.fallbackName }}
      asOfDate={shellData.asOfDate}
      notifications={shellData.notifications}
      notify={notify}
    >
      <div className="mx-auto max-w-4xl space-y-5">
        <section
          aria-labelledby="activity-page-heading"
          className="flex flex-col gap-4 rounded-card border border-border bg-card p-5 shadow-card sm:flex-row sm:items-end sm:justify-between sm:p-6"
        >
          <div className="flex items-start gap-3">
            <span
              aria-hidden="true"
              className="flex size-12 shrink-0 items-center justify-center rounded-inner bg-info-bg text-primary"
            >
              <History className="size-6" strokeWidth={2} />
            </span>
            <div>
              <p className="text-[10.5px] font-semibold uppercase tracking-[0.08em] text-info-text">
                Nhật ký
              </p>
              <h1
                id="activity-page-heading"
                className="mt-0.5 font-display text-[26px] font-bold leading-9 tracking-[-0.02em] text-navy-950 sm:text-[28px]"
              >
                Hoạt động gần đây
              </h1>
              <p className="mt-0.5 max-w-[520px] text-sm leading-5 text-text-secondary">
                Mọi thay đổi bạn và Milo đã thực hiện, mới nhất ở trên cùng.
              </p>
            </div>
          </div>
          <div className="space-y-1.5 sm:w-56">
            <Label htmlFor="activity-type-filter">Loại hoạt động</Label>
            <Select
              id="activity-type-filter"
              value={entityType ?? ''}
              onChange={(event) => setFilter(event.target.value)}
            >
              <option value="">Tất cả</option>
              {ACTIVITY_FILTERS.map((filter) => (
                <option key={filter.value} value={filter.value}>
                  {filter.label}
                </option>
              ))}
            </Select>
          </div>
        </section>

        <PageGuide
          id="activity"
          summary="Nhật ký giúp bạn kiểm tra lại đã thay đổi gì và khi nào, kể cả các giao dịch Milo lưu giúp bạn."
          steps={[
            'Bấm vào một dòng để mở bản ghi đó. Nếu bản ghi đã bị xoá, bạn sẽ được đưa tới trang danh sách của mục đó.',
            'Chọn “Loại hoạt động” để chỉ xem giao dịch, ngân sách, quỹ tiết kiệm…',
            'Nhật ký chỉ để xem: muốn sửa hay hoàn tác, hãy mở bản ghi và thay đổi ở đó.',
            'Bấm “Tải thêm” ở cuối danh sách để xem các hoạt động cũ hơn.',
          ]}
        />

        {feed.isPending || loadError ? (
          <DataLoadState
            loading={feed.isPending && !loadError}
            error={loadError}
            onRetry={() => void feed.refetch()}
            label="Đang tải hoạt động…"
          />
        ) : items.length === 0 && !entityType ? (
          <MiloEmptyState
            title="Chưa có hoạt động nào"
            description="Mỗi khi bạn (hoặc Milo) thêm giao dịch, lập ngân sách hay nạp tiền vào quỹ, nhật ký sẽ ghi lại ở đây. Hãy bắt đầu bằng giao dịch đầu tiên nhé!"
            action={
              <Button asChild>
                <Link to="/transactions?new=1">Thêm giao dịch đầu tiên</Link>
              </Button>
            }
          />
        ) : items.length === 0 ? (
          <section className="rounded-card border border-border bg-card px-6 py-10 text-center shadow-card">
            <p className="text-sm font-semibold text-navy-950">
              Không có hoạt động nào thuộc loại này
            </p>
            <p className="mx-auto mt-1 max-w-[440px] text-[12.5px] leading-5 text-text-secondary">
              Hãy chọn loại khác hoặc xem toàn bộ hoạt động.
            </p>
            <Button
              type="button"
              variant="secondary"
              className="mt-4"
              onClick={() => setFilter('')}
            >
              Xem tất cả hoạt động
            </Button>
          </section>
        ) : (
          <section
            aria-label="Danh sách hoạt động"
            className="rounded-card border border-border bg-card px-4 py-2 shadow-card sm:px-5"
          >
            <ul className="divide-y divide-border">
              {items.map((item) => (
                <ActivityRow key={item.id} item={item} timeZone={timeZone} />
              ))}
            </ul>

            {feed.isFetchNextPageError ? (
              <div
                role="alert"
                className="flex flex-wrap items-center justify-between gap-2 border-t border-border py-3 text-[12.5px] text-danger-text"
              >
                <span>
                  {getApiErrorMessage(
                    feed.error,
                    'Không thể tải thêm hoạt động. Vui lòng thử lại.',
                  )}
                </span>
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  onClick={() => void feed.fetchNextPage()}
                >
                  <RefreshCw className="size-4" aria-hidden="true" />
                  Thử lại
                </Button>
              </div>
            ) : feed.hasNextPage ? (
              <div className="flex justify-center border-t border-border py-3">
                <Button
                  type="button"
                  variant="secondary"
                  disabled={feed.isFetchingNextPage}
                  onClick={() => void feed.fetchNextPage()}
                >
                  {feed.isFetchingNextPage ? (
                    <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
                  ) : null}
                  {feed.isFetchingNextPage ? 'Đang tải…' : 'Tải thêm'}
                </Button>
              </div>
            ) : null}
          </section>
        )}
      </div>

      <Toast message={toast?.message ?? null} />
    </AppShell>
  );
}
