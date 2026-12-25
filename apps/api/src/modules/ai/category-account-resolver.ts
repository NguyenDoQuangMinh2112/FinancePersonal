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

/**
 * The account the user named (directly or in a memory such as "ăn uống trừ vào MoMo"), else a
 * cash account (the common default for small, immediate spending), else the first active one.
 */
export function resolveAccountId(accounts: AccountDto[], suggestedName?: string): string | null {
  if (suggestedName) {
    const wanted = normalize(suggestedName);
    const exact = accounts.find((account) => normalize(account.name) === wanted);
    if (exact) return exact.id;
    // "MoMo" for "Ví MoMo", but only when it cannot mean two accounts.
    // "ví MoMo" must also find "Momo-Quang Minh", so the generic word is dropped.
    const core = wanted.replace(/^(?:vi|the|tk|tai khoan|ngan hang)\s+/, '');
    const partial = accounts.filter((account) => normalize(account.name).includes(core));
    if (partial.length === 1) return partial[0]!.id;
  }
  const cash = accounts.find((account) => account.type === 'CASH');
  return cash?.id ?? accounts[0]?.id ?? null;
}
