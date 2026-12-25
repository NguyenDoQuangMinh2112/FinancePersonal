import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';
import { MILO_ALT_TEXT, MILO_IMAGES, type MiloMood } from './milo-images';

export type MiloMascotSize = 'sm' | 'md' | 'lg' | 'xl';

export interface MiloMascotProps {
  mood: MiloMood;
  size?: MiloMascotSize;
  /** Optional speech bubble copy shown beside Milo. Empty strings render nothing. */
  speechBubble?: string;
  /** Optional class overrides for the speech bubble (e.g. a wider chat bubble). */
  speechBubbleClassName?: string;
  /** Skips the entrance gesture; for lists, where many would move at once. */
  still?: boolean;
  className?: string;
}

const SIZE_CLASSES: Record<MiloMascotSize, string> = {
  sm: 'size-16',
  md: 'size-24',
  lg: 'size-32',
  xl: 'size-44',
};

const BULLET_LINE = /^[-*•]\s+/;
const HEADING_LINE = /^#{1,6}\s+/;

/** Renders **bold** inline segments without dangerouslySetInnerHTML. */
function renderInline(text: string, keyPrefix: string): ReactNode[] {
  return text
    .split(/(\*\*[^*]+\*\*)/g)
    .filter(Boolean)
    .map((part, index) => {
      const bold = /^\*\*([^*]+)\*\*$/.exec(part);
      return bold ? (
        <strong key={`${keyPrefix}-${index}`} className="font-semibold">
          {bold[1]}
        </strong>
      ) : (
        <span key={`${keyPrefix}-${index}`}>{part}</span>
      );
    });
}

/**
 * Turns the plain text / lightweight markdown Milo returns into readable chat
 * lines. The model is asked to avoid markdown, but legacy messages and
 * deterministic fallbacks still contain bullets and **bold** markers.
 */
function SpeechBubbleContent({ text }: { text: string }) {
  const lines = text.split(/\r?\n/);

  return (
    <div className="min-w-0 space-y-1 whitespace-pre-wrap break-words [overflow-wrap:anywhere]">
      {lines.map((line, index) => {
        const trimmed = line.trim();
        if (!trimmed) {
          return <div key={`blank-${index}`} aria-hidden="true" className="h-1" />;
        }
        if (BULLET_LINE.test(trimmed)) {
          const content = trimmed.replace(BULLET_LINE, '');
          return (
            <div key={`line-${index}`} data-slot="milo-speech-bullet" className="flex gap-1.5">
              <span
                aria-hidden="true"
                className="mt-[7px] size-1 shrink-0 rounded-full bg-current opacity-60"
              />
              <span className="min-w-0 flex-1">{renderInline(content, `line-${index}`)}</span>
            </div>
          );
        }
        if (HEADING_LINE.test(trimmed)) {
          const content = trimmed.replace(HEADING_LINE, '');
          return (
            <div key={`line-${index}`} className="font-semibold">
              {renderInline(content, `line-${index}`)}
            </div>
          );
        }
        return <div key={`line-${index}`}>{renderInline(trimmed, `line-${index}`)}</div>;
      })}
    </div>
  );
}

/** Milo, making one short gesture for his mood, with an optional speech bubble beside him. */
export function MiloMascot({
  mood,
  size = 'md',
  speechBubble,
  speechBubbleClassName,
  still = false,
  className,
}: MiloMascotProps) {
  const bubble = speechBubble?.trim();

  return (
    <div
      data-milo-mood={mood}
      className={cn('inline-flex max-w-full flex-wrap items-center gap-2.5', className)}
    >
      <span
        data-slot="milo-figure"
        className={cn('inline-flex shrink-0 items-center justify-center', SIZE_CLASSES[size])}
      >
        <img
          src={MILO_IMAGES[mood]}
          alt={MILO_ALT_TEXT[mood]}
          width={512}
          height={512}
          draggable={false}
          decoding="async"
          className={cn(
            'milo-mascot__image size-full select-none object-contain',
            !still && 'milo-gesture',
          )}
        />
      </span>

      {bubble ? (
        <div
          data-slot="milo-speech-bubble"
          className={cn(
            'relative max-w-[260px] rounded-card border border-primary/60 bg-surface-subtle px-3.5 py-2.5 text-left text-[12.5px] font-medium leading-5 text-navy-950',
            speechBubbleClassName,
          )}
        >
          <span
            aria-hidden="true"
            className="absolute -left-[5px] top-1/2 size-2.5 -translate-y-1/2 rotate-45 border-b border-l border-primary/60 bg-surface-subtle"
          />
          <SpeechBubbleContent text={bubble} />
        </div>
      ) : null}
    </div>
  );
}
