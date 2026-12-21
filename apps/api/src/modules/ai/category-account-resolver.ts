import type { AccountDto, CategoryDto } from '@finmate/contracts';

function normalize(value: string): string {
  return value
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim();
}

/** Matches the LLM/rules categoryName suggestion against the user's real categories, falling back to Other/Other Income. */
export function resolveCategoryId(
  categories: CategoryDto[],
  kind: 'INCOME' | 'EXPENSE',
  suggestedName: string | undefined,
): string | null {
  const candidates = categories.filter((category) => category.kind === kind);
  if (suggestedName) {
    const normalized = normalize(suggestedName);
    const exact = candidates.find((category) => normalize(category.name) === normalized);
    if (exact) return exact.id;
  }
  const fallbackName = kind === 'INCOME' ? 'Other Income' : 'Other';
  return (
    candidates.find((category) => category.name === fallbackName)?.id ?? candidates[0]?.id ?? null
  );
}

/** Prefers a cash account (the common default for small, immediate spending); otherwise the first active account. */
export function resolveDefaultAccountId(accounts: AccountDto[]): string | null {
  const cash = accounts.find((account) => account.type === 'CASH');
  return cash?.id ?? accounts[0]?.id ?? null;
}
