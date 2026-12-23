import type { AccountType } from '@finmate/contracts';
import { cn } from '@/lib/utils';
import { ACCOUNT_TYPE_ICONS } from './account-meta';

interface AccountTypeIconProps {
  type: AccountType;
  color: string | null;
  className?: string;
}

/** Type icon tile tinted with the account's own colour (brand blue when unset). */
export function AccountTypeIcon({ type, color, className }: AccountTypeIconProps) {
  const Icon = ACCOUNT_TYPE_ICONS[type];
  return (
    <span
      aria-hidden="true"
      className={cn(
        'flex size-10 shrink-0 items-center justify-center rounded-inner',
        !color && 'bg-info-bg text-primary',
        className,
      )}
      style={color ? { backgroundColor: `${color}1f`, color } : undefined}
    >
      <Icon className="size-5" strokeWidth={2} />
    </span>
  );
}
