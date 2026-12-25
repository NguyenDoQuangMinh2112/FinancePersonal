import { Moon, Sun } from 'lucide-react';
import { useAppearance } from '@/features/auth/use-appearance';
import { useResolvedTheme } from '@/lib/appearance';
import { cn } from '@/lib/utils';

interface ThemeToggleProps {
  className?: string;
  onSaveError?: () => void;
}

/** Header shortcut for the light and dark modes; Settings → Giao diện holds every choice. */
export function ThemeToggle({ className, onSaveError }: ThemeToggleProps) {
  const { appearance, setAppearance } = useAppearance({ onError: onSaveError });
  const theme = useResolvedTheme();
  const nextLabel = theme === 'dark' ? 'sáng' : 'tối';

  return (
    <button
      type="button"
      onClick={() => setAppearance({ ...appearance, mode: theme === 'dark' ? 'light' : 'dark' })}
      aria-label={`Chuyển sang giao diện ${nextLabel}`}
      title={`Chuyển sang giao diện ${nextLabel}`}
      className={cn(
        'flex size-11 shrink-0 items-center justify-center rounded-control border border-border bg-card text-text-primary transition-colors hover:bg-surface-hover lg:size-10',
        className,
      )}
    >
      {theme === 'dark' ? (
        <Sun className="size-[18px]" aria-hidden="true" />
      ) : (
        <Moon className="size-[18px]" aria-hidden="true" />
      )}
    </button>
  );
}
