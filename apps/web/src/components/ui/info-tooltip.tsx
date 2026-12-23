import { useId, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { Info } from 'lucide-react';
import { cn } from '@/lib/utils';

interface InfoTooltipProps {
  /** Accessible name of the trigger, e.g. "Giải thích: Số tiền mục tiêu". */
  label: string;
  children: ReactNode;
  className?: string;
}

const EDGE_GAP = 8;
const CLIPPING_OVERFLOW = new Set(['hidden', 'auto', 'scroll', 'clip']);

/** Horizontal room the bubble may use: the viewport, narrowed by the nearest clipping ancestor. */
function visibleBounds(element: HTMLElement): { left: number; right: number } {
  let left = 0;
  let right = window.innerWidth;
  for (let node = element.parentElement; node; node = node.parentElement) {
    if (CLIPPING_OVERFLOW.has(getComputedStyle(node).overflowX)) {
      const rect = node.getBoundingClientRect();
      left = Math.max(left, rect.left);
      right = Math.min(right, rect.right);
      break;
    }
  }
  return { left: left + EDGE_GAP, right: right - EDGE_GAP };
}

/**
 * Small "i" button that explains a concept on hover, keyboard focus or tap. The text stays in
 * the DOM (hidden when closed) so screen readers always get it as the button's description.
 * When open, the bubble shifts sideways to stay inside the screen and any scrolling dialog body.
 */
export function InfoTooltip({ label, children, className }: InfoTooltipProps) {
  const tooltipId = useId();
  const bubbleRef = useRef<HTMLSpanElement>(null);
  const [open, setOpen] = useState(false);
  const [shift, setShift] = useState(0);

  useLayoutEffect(() => {
    const bubble = bubbleRef.current;
    if (!open || !bubble) {
      setShift(0);
      return;
    }
    // Measured unshifted (shift is reset on close), before paint, so it never visibly jumps.
    const rect = bubble.getBoundingClientRect();
    const bounds = visibleBounds(bubble);
    let next = 0;
    if (rect.right > bounds.right) next = bounds.right - rect.right;
    if (rect.left + next < bounds.left) next = bounds.left - rect.left;
    setShift(next);
  }, [open]);

  return (
    <span
      className={cn('relative inline-flex align-middle', className)}
      onMouseEnter={() => setOpen(true)}
      onMouseLeave={() => setOpen(false)}
    >
      <button
        type="button"
        aria-label={label}
        aria-describedby={tooltipId}
        onFocus={() => setOpen(true)}
        onBlur={() => setOpen(false)}
        // Opens (never toggles): on touch, focus and click fire together on the same tap.
        onClick={() => setOpen(true)}
        onKeyDown={(event) => {
          if (event.key === 'Escape' && open) {
            // Close only the tooltip, not the dialog that listens for Escape on document.
            event.stopPropagation();
            setOpen(false);
          }
        }}
        className="inline-flex size-6 items-center justify-center rounded-full text-text-secondary transition-colors hover:text-primary focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-[rgba(79,125,243,0.22)]"
      >
        <Info className="size-3.5" aria-hidden="true" />
      </button>
      <span
        ref={bubbleRef}
        role="tooltip"
        id={tooltipId}
        hidden={!open}
        style={shift ? { transform: `translateX(${shift}px)` } : undefined}
        className="absolute -left-2 top-full z-50 mt-1 w-max max-w-[min(16rem,calc(100vw-1rem))] rounded-inner bg-navy-950 px-3 py-2 text-left text-[12px] font-normal leading-[18px] text-white shadow-popover"
      >
        {children}
      </span>
    </span>
  );
}
