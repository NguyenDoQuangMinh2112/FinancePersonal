import { LANGUAGE, setLanguage, tr, type Language } from '@/lib/i18n';
import { cn } from '@/lib/utils';

const OPTIONS: ReadonlyArray<readonly [Language, string]> = [
  ['vi', 'Tiếng Việt'],
  ['en', 'English'],
];

/** Each language is named in itself, so it can be found from the other one. */
export function LanguageSwitch({ className }: { className?: string }) {
  return (
    <div
      role="group"
      aria-label={tr('Ngôn ngữ')}
      className={cn(
        'inline-flex rounded-inner border border-border bg-surface-subtle p-0.5',
        className,
      )}
    >
      {OPTIONS.map(([value, label]) => (
        <button
          key={value}
          type="button"
          lang={value}
          aria-pressed={LANGUAGE === value}
          onClick={() => {
            if (value !== LANGUAGE) setLanguage(value);
          }}
          className={cn(
            'rounded-inner px-3 py-1.5 text-[13px] font-medium',
            LANGUAGE === value ? 'bg-card text-navy-950' : 'text-text-secondary',
          )}
        >
          {label}
        </button>
      ))}
    </div>
  );
}
