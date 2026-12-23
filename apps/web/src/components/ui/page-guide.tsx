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
  title = 'Hướng dẫn nhanh',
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
          'inline-flex items-center gap-1.5 self-start rounded-control px-1 py-1 text-[12.5px] font-semibold text-info-text transition-colors hover:text-navy-950 focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-[rgba(79,125,243,0.22)]',
          className,
        )}
      >
        <CircleHelp className="size-4" aria-hidden="true" />
        Xem hướng dẫn trang
      </button>
    );
  }

  return (
    <section
      aria-label={title}
      className={cn('rounded-card border border-info/25 bg-info-bg px-4 py-3', className)}
    >
      <div className="flex items-start gap-3">
        <span
          aria-hidden="true"
          className="mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-full bg-card text-info-text"
        >
          <Lightbulb className="size-4" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-[13px] font-semibold leading-5 text-navy-950">{title}</p>
          <div className="mt-0.5 text-[12.5px] leading-5 text-text-secondary">{summary}</div>
          {steps.length > 0 ? (
            <>
              <button
                type="button"
                aria-expanded={expanded}
                aria-controls={stepsId}
                onClick={() => setExpanded((value) => !value)}
                className="mt-1.5 inline-flex items-center gap-1 rounded-control text-[12.5px] font-semibold text-info-text transition-colors hover:text-navy-950 focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-[rgba(79,125,243,0.22)]"
              >
                {expanded ? 'Thu gọn' : 'Xem cách dùng'}
                <ChevronDown
                  className={cn('size-4 transition-transform', expanded && 'rotate-180')}
                  aria-hidden="true"
                />
              </button>
              <ul id={stepsId} hidden={!expanded} className="mt-2 space-y-1.5">
                {steps.map((step, index) => (
                  <li
                    key={index}
                    className="flex gap-2 text-[12.5px] leading-5 text-text-secondary"
                  >
                    <span
                      aria-hidden="true"
                      className="mt-[7px] size-1.5 shrink-0 rounded-full bg-info"
                    />
                    <span className="min-w-0">{step}</span>
                  </li>
                ))}
              </ul>
            </>
          ) : null}
        </div>
        <button
          type="button"
          aria-label="Ẩn hướng dẫn trang"
          onClick={() => {
            writeHidden(id, true);
            setHidden(true);
          }}
          className="-mr-1 -mt-1 inline-flex size-8 shrink-0 items-center justify-center rounded-full text-text-secondary transition-colors hover:bg-card hover:text-navy-950 focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-[rgba(79,125,243,0.22)]"
        >
          <X className="size-4" aria-hidden="true" />
        </button>
      </div>
    </section>
  );
}
