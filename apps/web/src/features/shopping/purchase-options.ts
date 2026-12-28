import { tr } from '@/lib/i18n';
/**
 * Preview-only lookup options for the shopping mark-purchased flow. The real
 * API will replace these with the user's active accounts and expense categories.
 */
export const PREVIEW_FUNDING_ACCOUNTS: ReadonlyArray<{ value: string; label: string }> = [
  { value: 'cash', label: tr('Tiền mặt') },
  { value: 'bank', label: tr('Tài khoản ngân hàng') },
  { value: 'ewallet', label: tr('Ví điện tử') },
];

/**
 * Preview-only savings funds for the item "Gắn với quỹ tiết kiệm" select (ids match
 * the shopping seed). shortcut: the API rejects savingsGoalId on shopping items today
 * (ShoppingService.assertNoSavingsGoal), so API mode offers no funds until it does.
 */
export const PREVIEW_SAVINGS_GOALS: ReadonlyArray<{ id: string; name: string }> = [
  { id: 'sg-dalat', name: tr('Du lịch Đà Lạt') },
  { id: 'sg-iphone', name: 'Mua iPhone 16' },
];

export const PREVIEW_EXPENSE_CATEGORIES: ReadonlyArray<{ value: string; label: string }> = [
  { value: 'shopping', label: tr('Mua sắm') },
  { value: 'food', label: tr('Ăn uống') },
  { value: 'transport', label: tr('Di chuyển') },
  { value: 'fun', label: tr('Đi chơi') },
  { value: 'travel', label: tr('Du lịch') },
  { value: 'gifts', label: tr('Quà tặng') },
  { value: 'family', label: tr('Gia đình') },
  { value: 'personal', label: tr('Cá nhân') },
  { value: 'utilities', label: tr('Hoá đơn') },
  { value: 'health', label: tr('Sức khỏe') },
  { value: 'other', label: tr('Khác') },
];
