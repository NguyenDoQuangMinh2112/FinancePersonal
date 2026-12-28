import { tr } from '@/lib/i18n';
import { TriangleAlert } from 'lucide-react';
import { Link } from 'react-router';
import { Button } from '@/components/ui/button';
import type { SpendingAlert } from '../types';

export function SpendingAlertBanner({ alert }: { alert: SpendingAlert }) {
  return (
    <section
      aria-label={tr('Cảnh báo chi tiêu')}
      className="flex flex-wrap items-center gap-x-4 gap-y-3 rounded-card border border-warning/40 bg-warning-bg p-4 sm:px-5"
    >
      <TriangleAlert className="size-5 shrink-0 text-warning-text" aria-hidden="true" />
      <div className="min-w-0 flex-1 basis-[220px]">
        <p className="text-[14.5px] font-semibold leading-5 text-navy-950">{alert.title}</p>
        <p className="mt-0.5 text-[12.5px] leading-5 text-navy-950">{alert.body}</p>
      </div>
      <Button asChild variant="outline">
        <Link to={alert.linkPath}>{tr('Xem chi tiết')}</Link>
      </Button>
    </section>
  );
}
