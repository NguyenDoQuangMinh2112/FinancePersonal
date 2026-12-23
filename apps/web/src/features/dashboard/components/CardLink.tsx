import type { ReactNode } from 'react';
import { ArrowRight } from 'lucide-react';
import { Link } from 'react-router';

/** Teal "Xem …" link used in Dashboard card headers/footers to open the owning module. */
export function CardLink({ to, children }: { to: string; children: ReactNode }) {
  return (
    <Link
      to={to}
      className="inline-flex shrink-0 items-center gap-1 rounded-control px-1.5 py-1 text-[11.5px] font-semibold text-link-teal transition-colors hover:bg-success-bg"
    >
      {children}
      <ArrowRight className="size-3.5" aria-hidden="true" />
    </Link>
  );
}
