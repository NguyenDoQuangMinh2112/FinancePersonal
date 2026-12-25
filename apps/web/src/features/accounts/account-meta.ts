import { Landmark, PiggyBank, Smartphone, Wallet, type LucideIcon } from 'lucide-react';
import type { AccountType } from '@finmate/contracts';

export const ACCOUNT_TYPE_ICONS: Record<AccountType, LucideIcon> = {
  CASH: Wallet,
  BANK: Landmark,
  E_WALLET: Smartphone,
  SAVINGS: PiggyBank,
};

/**
 * Colours stored on the account itself (API data, `#RRGGBB`), offered as swatches. The edit form
 * also offers the account's saved colour when it is not one of these.
 */
export const ACCOUNT_COLOR_SWATCHES: ReadonlyArray<{ value: string; label: string }> = [
  { value: '#172541', label: 'Xanh navy' },
  { value: '#3E6BE0', label: 'Xanh dương' },
  { value: '#7C93C3', label: 'Xanh nhạt' },
  { value: '#0E7A5A', label: 'Xanh lục' },
  { value: '#B45309', label: 'Vàng cam' },
  { value: '#64748B', label: 'Xám xanh' },
];

export const TRANSFER_PURPOSE_LABELS: Record<string, string> = {
  GENERAL: 'Chuyển khoản',
  SAVINGS_CONTRIBUTION: 'Nạp tiết kiệm',
  SAVINGS_WITHDRAWAL: 'Rút tiết kiệm',
};
