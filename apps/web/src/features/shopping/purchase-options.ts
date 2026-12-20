/**
 * Preview-only lookup options for the shopping mark-purchased flow. The real
 * API will replace these with the user's active accounts and expense categories.
 */
export const PREVIEW_FUNDING_ACCOUNTS: ReadonlyArray<{ value: string; label: string }> = [
  { value: 'cash', label: 'Tiền mặt' },
  { value: 'bank', label: 'Tài khoản ngân hàng' },
  { value: 'ewallet', label: 'Ví điện tử' },
];

export const PREVIEW_EXPENSE_CATEGORIES: ReadonlyArray<{ value: string; label: string }> = [
  { value: 'shopping', label: 'Mua sắm' },
  { value: 'food', label: 'Ăn uống' },
  { value: 'transport', label: 'Di chuyển' },
  { value: 'fun', label: 'Đi chơi' },
  { value: 'travel', label: 'Du lịch' },
  { value: 'gifts', label: 'Quà tặng' },
  { value: 'family', label: 'Gia đình' },
  { value: 'personal', label: 'Cá nhân' },
  { value: 'utilities', label: 'Hoá đơn' },
  { value: 'health', label: 'Sức khỏe' },
  { value: 'other', label: 'Khác' },
];
