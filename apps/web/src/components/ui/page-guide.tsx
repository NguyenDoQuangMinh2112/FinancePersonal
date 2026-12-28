import { tr } from '@/lib/i18n';
import { useId, useState, type ReactNode } from 'react';
import { ChevronDown, CircleHelp, Lightbulb, X } from 'lucide-react';
import { cn } from '@/lib/utils';

const STORAGE_PREFIX = 'finmate:page-guide:';

// UI preference only (never financial data), so browser storage is the right home for it.
function readHidden(id: string): boolean {
  try {
    return window.localStorage.getItem(`${STORAGE_PREFIX}${id}`) === 'hidden';
  } catch {
    return false;
  }
}

function writeHidden(id: string, hidden: boolean) {
  try {
    if (hidden) window.localStorage.setItem(`${STORAGE_PREFIX}${id}`, 'hidden');
    else window.localStorage.removeItem(`${STORAGE_PREFIX}${id}`);
  } catch {
    // Storage unavailable: the choice simply is not remembered.
  }
}

interface PageGuideProps {
  /** Stable key; hiding the guide is remembered per browser under it. */
  id: string;
  /** One or two sentences: what the page is for. Visible whenever the guide is shown. */
  summary: ReactNode;
  /** "How it works" points revealed on demand: how to use the page, how its numbers are computed. */
  steps: ReactNode[];
  title?: string;
  className?: string;
}

/**
 * Short, dismissible intro for a page: what it is for, plus how-to points on demand. Once hidden
 * it shrinks to a "Xem hướng dẫn trang" link, so returning users are not slowed down.
 */
export function PageGuide({
  id,
  summary,
  steps,
  title = tr('Hướng dẫn nhanh'),
  className,
}: PageGuideProps) {
  const [hidden, setHidden] = useState(() => readHidden(id));
  const [expanded, setExpanded] = useState(false);
  const stepsId = useId();

  if (hidden) {
    return (
      <button
        type="button"
        onClick={() => {
          writeHidden(id, false);
          setHidden(false);
        }}
        className={cn(
          'inline-flex min-h-11 items-center gap-1.5 self-start rounded-control px-1 lg:min-h-8 text-[12.5px] font-semibold text-info-text transition-colors hover:text-navy-950',
          className,
        )}
      >
        <CircleHelp className="size-4" aria-hidden="true" />
        {tr('Xem hướng dẫn trang')}
      </button>
    );
  }

  return (
    <section
      aria-label={title}
      className={cn(
        'rounded-inner border border-border bg-surface-subtle px-3.5 pb-0.5 pt-2.5 sm:px-4 md:py-2',
        className,
      )}
    >
      {/* Phones: text, then the two controls below it. From `md`: everything on one line. */}
      <div className="flex flex-wrap items-center gap-x-3 md:flex-nowrap">
        <div className="flex w-full min-w-0 items-start gap-2.5 md:w-auto md:flex-1">
          <Lightbulb className="mt-0.5 size-4 shrink-0 text-info-text" aria-hidden="true" />
          <div
            className={cn(
              'min-w-0 flex-1 text-[12.5px] leading-5 text-text-secondary',
              !expanded && steps.length > 0 && 'max-md:line-clamp-2',
            )}
          >
            {summary}
          </div>
        </div>
        {steps.length > 0 ? (
          <button
            type="button"
            aria-expanded={expanded}
            aria-controls={stepsId}
            onClick={() => setExpanded((value) => !value)}
            className="ml-6 inline-flex min-h-11 shrink-0 items-center gap-1 rounded-control text-[12.5px] font-semibold text-info-text transition-colors hover:text-navy-950 md:ml-0 lg:min-h-8"
          >
            {expanded ? tr('Thu gọn') : tr('Xem cách dùng')}
            <ChevronDown
              className={cn('size-4 transition-transform', expanded && 'rotate-180')}
              aria-hidden="true"
            />
          </button>
        ) : null}
        <button
          type="button"
          aria-label={tr('Ẩn hướng dẫn trang')}
          onClick={() => {
            writeHidden(id, true);
            setHidden(true);
          }}
          className="-mr-2 ml-auto inline-flex size-11 shrink-0 items-center justify-center rounded-control text-text-secondary transition-colors hover:bg-surface-hover hover:text-navy-950 lg:size-8"
        >
          <X className="size-4" aria-hidden="true" />
        </button>
      </div>
      {steps.length > 0 ? (
        <ul
          id={stepsId}
          hidden={!expanded}
          className="mb-2.5 mt-1 list-disc space-y-1.5 pl-10 text-[12.5px] leading-5 text-text-secondary marker:text-text-tertiary"
        >
          {steps.map((step, index) => (
            <li key={index} className="min-w-0 pl-0.5">
              {step}
            </li>
          ))}
        </ul>
      ) : null}
    </section>
  );
}
