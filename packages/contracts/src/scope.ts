import { z } from 'zod';

/** Write scopes: every owned record belongs to exactly one scope. */
export const SCOPES = ['SHARED', 'PERSONAL_A', 'PERSONAL_B'] as const;

export type Scope = (typeof SCOPES)[number];

export const scopeSchema = z.enum(SCOPES);

/** Read filters: COMBINED means all scopes; the others narrow to a single scope. */
export const SCOPE_FILTERS = ['COMBINED', ...SCOPES] as const;

export type ScopeFilter = (typeof SCOPE_FILTERS)[number];

export const scopeFilterSchema = z.enum(SCOPE_FILTERS);
