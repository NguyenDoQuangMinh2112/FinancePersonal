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
  className?: string;
}

const SIZE_CLASSES: Record<MiloMascotSize, string> = {
  sm: 'size-16',
  md: 'size-24',
  lg: 'size-32',
  xl: 'size-44',
};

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
        <p
          data-slot="milo-speech-bubble"
          className="relative max-w-[260px] rounded-[18px] border border-[#72CDB1] bg-[#FFF8EC] px-3.5 py-2.5 text-left text-[12.5px] font-medium leading-5 text-[#172541] shadow-[0_6px_18px_rgba(23,37,65,0.08)]"
        >
          <span
            aria-hidden="true"
            className="absolute -left-[5px] top-1/2 size-2.5 -translate-y-1/2 rotate-45 border-b border-l border-[#72CDB1] bg-[#FFF8EC]"
          />
          {bubble}
        </p>
      ) : null}
    </div>
  );
}
