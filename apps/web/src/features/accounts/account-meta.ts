import { Landmark, PiggyBank, Smartphone, Wallet, type LucideIcon } from 'lucide-react';
import type { AccountType } from '@finmate/contracts';

export const ACCOUNT_TYPE_ICONS: Record<AccountType, LucideIcon> = {
  CASH: Wallet,
  BANK: Landmark,
  E_WALLET: Smartphone,
  SAVINGS: PiggyBank,
};

/** Colours stored on the account itself (API data, `#RRGGBB`), offered as swatches. */
export const ACCOUNT_COLOR_SWATCHES: ReadonlyArray<{ value: string; label: string }> = [
  { value: '#4F7DF3', label: 'Xanh dương' },
  { value: '#7C5CF0', label: 'Tím' },
  { value: '#35B997', label: 'Xanh bạc hà' },
  { value: '#F59E0B', label: 'Vàng cam' },
  { value: '#F16B78', label: 'Hồng san hô' },
  { value: '#0E9384', label: 'Xanh ngọc' },
];

export const TRANSFER_PURPOSE_LABELS: Record<string, string> = {
  GENERAL: 'Chuyển khoản',
  SAVINGS_CONTRIBUTION: 'Nạp tiết kiệm',
  SAVINGS_WITHDRAWAL: 'Rút tiết kiệm',
};
