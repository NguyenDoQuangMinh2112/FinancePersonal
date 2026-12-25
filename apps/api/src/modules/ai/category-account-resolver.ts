import type {
  AccountDto,
  AccountMatchWarning,
  CategoryDto,
  DefaultAccountRule,
} from '@finmate/contracts';
import {
  accountCore,
  fitsAccountName,
  isCashName,
  knownAccountName,
} from '../../domain/assistant/account-alias';
import { ruleCovers } from '../../domain/assistant/default-account-rule';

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

/** Every account a name can mean; one exact name wins over any partial fit. */
function accountsNamed(accounts: AccountDto[], name: string): AccountDto[] {
  const wanted = accountCore(name);
  const exact = accounts.filter((account) => accountCore(account.name) === wanted);
  if (exact.length > 0) return exact.slice(0, 1);
  // A known bank matches by its aliases only: "mb" is also in the middle of "Techcombank".
  const known = knownAccountName(name);
  if (known) return accounts.filter((account) => knownAccountName(account.name) === known);
  // "ví MoMo" must also find "Momo-Quang Minh".
  return accounts.filter((account) => fitsAccountName(account.name, wanted));
}

export interface AccountRequest {
  /** The account the user (or a memory the model read) named. */
  requestedName?: string;
  /** Default-account rules the user saved, newest first. */
  rules?: readonly DefaultAccountRule[];
  /** The transaction's category names and description, matched against the rules. */
  about?: readonly string[];
}

/**
 * The account to draft with: the one named, else the one a saved rule gives, else cash (the usual
 * way to pay small sums), else the first active one. A name that fits no account, or several,
 * comes back as a warning next to a stand-in, never as a silent guess.
 */
export function resolveAccount(
  accounts: AccountDto[],
  { requestedName, rules = [], about = [] }: AccountRequest = {},
): { accountId: string | null; warning?: AccountMatchWarning } {
  const cash = accounts.find((account) => account.type === 'CASH');
  const standIn = (cash ?? accounts[0])?.id ?? null;
  if (requestedName && accountCore(requestedName)) {
    const matches = accountsNamed(accounts, requestedName);
    if (matches.length === 1) return { accountId: matches[0]!.id };
    if (matches.length === 0 && cash && isCashName(requestedName)) return { accountId: cash.id };
    return {
      accountId: matches[0]?.id ?? standIn,
      warning: {
        requestedAccountName: requestedName,
        availableAccountNames: (matches.length > 0 ? matches : accounts).map(({ name }) => name),
        reason: matches.length > 0 ? 'ambiguous' : 'not_found',
      },
    };
  }
  for (const rule of rules) {
    if (!ruleCovers(rule, about)) continue;
    // A rule whose account is gone or unclear is skipped: the user did not name it this time.
    const matches = accountsNamed(accounts, rule.accountKeyword);
    if (matches.length === 1) return { accountId: matches[0]!.id };
    if (matches.length === 0 && cash && isCashName(rule.accountKeyword)) {
      return { accountId: cash.id };
    }
  }
  return { accountId: standIn };
}
