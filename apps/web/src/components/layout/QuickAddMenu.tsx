import { tr } from '@/lib/i18n';
import {
  CalendarPlus,
  MessageCircle,
  Plus,
  Receipt,
  ShoppingCart,
  type LucideIcon,
} from 'lucide-react';
import { useNavigate } from 'react-router';

/** Each target page opens its create dialog for `?new=1`. */
const QUICK_ADD_ITEMS: ReadonlyArray<{ label: string; to: string; Icon: LucideIcon }> = [
  { label: tr('Giao dịch'), to: '/transactions?new=1', Icon: Receipt },
  { label: tr('Sự kiện'), to: '/calendar?new=1', Icon: CalendarPlus },
  { label: tr('Mua sắm'), to: '/shopping?new=1', Icon: ShoppingCart },
  { label: tr('Hỏi Milo'), to: '/assistant', Icon: MessageCircle },
];

interface QuickAddMenuProps {
  open: boolean;
  onToggle: () => void;
  onClose: () => void;
}

export function QuickAddMenu({ open, onToggle, onClose }: QuickAddMenuProps) {
  const navigate = useNavigate();

  return (
    <div className="sm:relative">
      <button
        type="button"
        aria-label={tr('Thêm nhanh')}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={onToggle}
        className="flex size-11 items-center justify-center rounded-control border border-border bg-card text-navy-900 transition-colors hover:bg-surface-hover sm:size-10"
      >
        <Plus className="size-[18px]" aria-hidden="true" />
      </button>

      {open && (
        <div
          role="menu"
          aria-label={tr('Thêm nhanh')}
          className="enter-popover absolute right-0 top-12 z-50 w-52 rounded-card border border-border bg-card p-1.5 shadow-popover"
        >
          {QUICK_ADD_ITEMS.map(({ label, to, Icon }) => (
            <button
              key={to}
              type="button"
              role="menuitem"
              onClick={() => {
                onClose();
                navigate(to);
              }}
              className="flex h-9 w-full items-center gap-2.5 rounded-inner px-2.5 text-left text-[13px] font-medium text-navy-900 transition-colors hover:bg-surface-subtle"
            >
              <Icon className="size-4 text-text-secondary" aria-hidden="true" />
              {label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
