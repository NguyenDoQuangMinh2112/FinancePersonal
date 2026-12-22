import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';
import { MILO_ALT_TEXT, MILO_IMAGES, type MiloMood } from './milo-images';

export type MiloMascotSize = 'sm' | 'md' | 'lg' | 'xl';

export interface MiloMascotProps {
  mood: MiloMood;
  size?: MiloMascotSize;
  /** Defaults to true. Disable to render Milo still (for static contexts). */
  animate?: boolean;
  /** Optional speech bubble copy shown beside Milo. Empty strings render nothing. */
  speechBubble?: string;
  /** Optional class overrides for the speech bubble (e.g. a wider chat bubble). */
  speechBubbleClassName?: string;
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

/**
 * CoupleOS Milo mascot. The hover zoom sits on the outer figure while the
 * per-mood keyframe animation transforms the image inside it, so the two
 * never compete for the same `transform` property.
 */
export function MiloMascot({
  mood,
  size = 'md',
  animate = true,
  speechBubble,
  speechBubbleClassName,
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
        className={cn(
          'inline-flex shrink-0 items-center justify-center transition-transform duration-300 ease-out hover:scale-105 motion-reduce:transition-none',
          SIZE_CLASSES[size],
        )}
      >
        <img
          src={MILO_IMAGES[mood]}
          alt={MILO_ALT_TEXT[mood]}
          draggable={false}
          decoding="async"
          className={cn(
            'milo-mascot__image size-full select-none object-contain',
            animate && `milo-mood-${mood}`,
          )}
        />
      </span>

      {bubble ? (
        <div
          data-slot="milo-speech-bubble"
          className={cn(
            'relative max-w-[260px] rounded-[18px] border border-[#72CDB1] bg-[#FFF8EC] px-3.5 py-2.5 text-left text-[12.5px] font-medium leading-5 text-[#172541] shadow-[0_6px_18px_rgba(23,37,65,0.08)]',
            speechBubbleClassName,
          )}
        >
          <span
            aria-hidden="true"
            className="absolute -left-[5px] top-1/2 size-2.5 -translate-y-1/2 rotate-45 border-b border-l border-[#72CDB1] bg-[#FFF8EC]"
          />
          <SpeechBubbleContent text={bubble} />
        </div>
      ) : null}
    </div>
  );
}
