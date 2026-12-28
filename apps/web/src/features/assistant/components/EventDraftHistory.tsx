import { tr } from '@/lib/i18n';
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
  PENDING: 'bg-info-bg text-info-text',
  CONFIRMED: 'bg-success-bg text-success-text',
  DISCARDED: 'bg-surface-track text-text-secondary',
  EXPIRED: 'bg-surface-track text-text-secondary',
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
    <section aria-labelledby={headingId} className="rounded-card border border-border bg-card p-4">
      <h2 id={headingId} className="font-display text-[15px] font-bold text-navy-950">
        {tr('Lịch sử bản nháp sự kiện')}
      </h2>
      <div className="mt-2 space-y-1">
        <Label htmlFor={filterId} className="text-[11.5px] text-text-secondary">
          {tr('Lọc theo trạng thái')}
        </Label>
        <Select
          id={filterId}
          value={status}
          onChange={(event) => {
            setStatus(event.target.value as AgentEventDraftStatus | '');
            setPage(1);
          }}
        >
          <option value="">{tr('Tất cả')}</option>
          {AGENT_EVENT_DRAFT_STATUSES.map((value) => (
            <option key={value} value={value}>
              {EVENT_DRAFT_STATUS_LABELS[value]}
            </option>
          ))}
        </Select>
      </div>

      {query.isPending ? (
        <p className="mt-3 text-[12px] text-text-secondary">{tr('Đang tải lịch sử…')}</p>
      ) : query.isError ? (
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-inner border border-dashed border-border-strong px-3 py-2.5">
          <p className="text-[12px] text-text-secondary">
            {getApiErrorMessage(query.error, tr('Không thể tải lịch sử bản nháp.'))}
          </p>
          <Button type="button" size="sm" variant="secondary" onClick={() => void query.refetch()}>
            {tr('Thử lại')}
          </Button>
        </div>
      ) : items.length === 0 ? (
        <p className="mt-3 text-[12px] leading-5 text-text-secondary">
          {tr('Chưa có bản nháp sự kiện nào. Hãy mô tả sự kiện ở khung bên cạnh.')}
        </p>
      ) : (
        <ul className="mt-3 divide-y divide-border">
          {items.map((item) => {
            const label = item.title || tr('Chưa có tiêu đề');
            return (
              <li
                key={item.id}
                className={cn(
                  'py-2.5',
                  item.id === activeId && 'rounded-inner bg-surface-subtle px-2',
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
                      'shrink-0 rounded-control px-2 py-0.5 text-[11px] font-semibold',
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
                    aria-label={tr('Mở bản nháp {0}', label)}
                    onClick={() => onOpen(item)}
                  >
                    {tr('Mở bản nháp')}
                  </Button>
                ) : null}
                {item.status === 'CONFIRMED' && item.createdEventId ? (
                  <Link
                    to={`/events/${item.createdEventId}`}
                    aria-label={tr('Xem sự kiện {0}', label)}
                    className="inline-flex min-h-11 items-center text-[12.5px] font-semibold text-primary hover:underline lg:min-h-10"
                  >
                    {tr('Xem sự kiện')}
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
            {tr('Trang trước')}
          </Button>
          <span className="text-[11.5px] text-text-secondary">
            {tr('Trang {0}/{1}', page, totalPages)}
          </span>
          <Button
            type="button"
            size="sm"
            variant="secondary"
            disabled={page >= totalPages}
            onClick={() => setPage((current) => current + 1)}
          >
            {tr('Trang sau')}
          </Button>
        </div>
      ) : null}
    </section>
  );
}
