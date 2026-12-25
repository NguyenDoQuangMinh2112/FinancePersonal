import type { ReactNode } from 'react';
import { ArrowRight } from 'lucide-react';
import { Link } from 'react-router';

/** Quiet text action used in Dashboard card headers and footers to open the owning module. */
export function CardLink({ to, children }: { to: string; children: ReactNode }) {
  return (
    <Link
      to={to}
      className="inline-flex min-h-11 shrink-0 items-center gap-1 rounded-control px-2 text-[12px] font-semibold text-primary transition-colors hover:bg-info-bg lg:min-h-8"
    >
      {children}
      <ArrowRight className="size-3.5" aria-hidden="true" />
    </Link>
  );
}
