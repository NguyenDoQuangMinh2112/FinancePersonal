import { useId, useState } from 'react';
import { Link } from 'react-router';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import {
  AGENT_EVENT_DRAFT_STATUSES,
  DEFAULT_TIMEZONE,
  type AgentEventDraftDto,
  type AgentEventDraftStatus,
} from '@finmate/contracts';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Select } from '@/components/ui/select';
import { useAuth } from '@/features/auth/auth-context';
import { getApiErrorMessage } from '@/lib/api-client';
import { cn } from '@/lib/utils';
import { describeDraftWhen } from '../event-draft-form';
import { EVENT_DRAFT_STATUS_LABELS, EVENT_DRAFTS_KEY, fetchEventDrafts } from '../event-drafts-api';

const STATUS_CHIP: Record<AgentEventDraftStatus, string> = {
  PENDING: 'border-info/25 bg-info-bg text-info-text',
  CONFIRMED: 'border-success/25 bg-success-bg text-success-text',
  DISCARDED: 'border-border bg-surface-subtle text-text-secondary',
  EXPIRED: 'border-border bg-surface-subtle text-text-tertiary',
};

interface EventDraftHistoryProps {
  activeId: string | null;
  onOpen: (draft: AgentEventDraftDto) => void;
}

/** Paginated event-draft history (newest first) with a status filter. */
export function EventDraftHistory({ activeId, onOpen }: EventDraftHistoryProps) {
  const { user } = useAuth();
  const timeZone = user?.timezone ?? DEFAULT_TIMEZONE;
  const headingId = useId();
  const filterId = useId();
  const [status, setStatus] = useState<AgentEventDraftStatus | ''>('');
  const [page, setPage] = useState(1);
  const query = useQuery({
    queryKey: [...EVENT_DRAFTS_KEY, 'list', status, page],
    queryFn: () => fetchEventDrafts({ status: status || undefined, page }),
    placeholderData: keepPreviousData,
    retry: false,
  });
  const items = query.data?.data ?? [];
  const totalPages = query.data?.meta.totalPages ?? 1;

  return (
    <section
      aria-labelledby={headingId}
      className="rounded-card border border-border bg-card p-4 shadow-card"
    >
      <h3 id={headingId} className="font-display text-[15px] font-bold text-navy-950">
        Lịch sử bản nháp sự kiện
      </h3>
      <div className="mt-2 space-y-1">
        <Label htmlFor={filterId} className="text-[11.5px] text-text-secondary">
          Lọc theo trạng thái
        </Label>
        <Select
          id={filterId}
          value={status}
          onChange={(event) => {
            setStatus(event.target.value as AgentEventDraftStatus | '');
            setPage(1);
          }}
        >
          <option value="">Tất cả</option>
          {AGENT_EVENT_DRAFT_STATUSES.map((value) => (
            <option key={value} value={value}>
              {EVENT_DRAFT_STATUS_LABELS[value]}
            </option>
          ))}
        </Select>
      </div>

      {query.isPending ? (
        <p className="mt-3 text-[12px] text-text-secondary">Đang tải lịch sử…</p>
      ) : query.isError ? (
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-inner border border-dashed border-border-strong px-3 py-2.5">
          <p className="text-[12px] text-text-secondary">
            {getApiErrorMessage(query.error, 'Không thể tải lịch sử bản nháp.')}
          </p>
          <Button type="button" size="sm" variant="secondary" onClick={() => void query.refetch()}>
            Thử lại
          </Button>
        </div>
      ) : items.length === 0 ? (
        <p className="mt-3 text-[12px] leading-5 text-text-secondary">
          Chưa có bản nháp sự kiện nào — hãy mô tả sự kiện ở khung bên cạnh.
        </p>
      ) : (
        <ul className="mt-3 divide-y divide-border">
          {items.map((item) => {
            const label = item.title || 'Chưa có tiêu đề';
            return (
              <li
                key={item.id}
                className={cn(
                  'py-2.5',
                  item.id === activeId && 'rounded-inner bg-surface-subtle px-2',
                  (item.status === 'DISCARDED' || item.status === 'EXPIRED') && 'opacity-70',
                )}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="truncate text-[13px] font-semibold text-navy-950">{label}</p>
                    <p className="text-[11.5px] text-text-secondary">
                      {describeDraftWhen(item, timeZone)}
                    </p>
                  </div>
                  <span
                    className={cn(
                      'shrink-0 rounded-pill border px-2 py-0.5 text-[10.5px] font-semibold',
                      STATUS_CHIP[item.status],
                    )}
                  >
                    {EVENT_DRAFT_STATUS_LABELS[item.status]}
                  </span>
                </div>
                {item.status === 'PENDING' ? (
                  <Button
                    type="button"
                    size="sm"
                    variant="secondary"
                    className="mt-2"
                    aria-label={`Mở bản nháp ${label}`}
                    onClick={() => onOpen(item)}
                  >
                    Mở bản nháp
                  </Button>
                ) : null}
                {item.status === 'CONFIRMED' && item.createdEventId ? (
                  <Link
                    to={`/events/${item.createdEventId}`}
                    aria-label={`Xem sự kiện ${label}`}
                    className="mt-1.5 inline-block text-[12px] font-semibold text-primary hover:underline"
                  >
                    Xem sự kiện
                  </Link>
                ) : null}
              </li>
            );
          })}
        </ul>
      )}

      {totalPages > 1 ? (
        <div className="mt-3 flex items-center justify-between gap-2">
          <Button
            type="button"
            size="sm"
            variant="secondary"
            disabled={page <= 1}
            onClick={() => setPage((current) => current - 1)}
          >
            Trang trước
          </Button>
          <span className="text-[11.5px] text-text-secondary">
            Trang {page}/{totalPages}
          </span>
          <Button
            type="button"
            size="sm"
            variant="secondary"
            disabled={page >= totalPages}
            onClick={() => setPage((current) => current + 1)}
          >
            Trang sau
          </Button>
        </div>
      ) : null}
    </section>
  );
}
