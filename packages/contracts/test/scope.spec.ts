import { describe, expect, it } from 'vitest';
import { SCOPES, SCOPE_FILTERS, scopeFilterSchema, scopeSchema } from '../src/scope';

describe('scopeSchema', () => {
  it('accepts the three write scopes', () => {
    expect(SCOPES).toEqual(['SHARED', 'PERSONAL_A', 'PERSONAL_B']);
    for (const scope of SCOPES) {
      expect(scopeSchema.parse(scope)).toBe(scope);
    }
  });

  it.each(['COMBINED', 'shared', 'PERSONAL_C', '', null, 1])('rejects %j', (value) => {
    expect(scopeSchema.safeParse(value).success).toBe(false);
  });
});

describe('scopeFilterSchema', () => {
  it('accepts COMBINED plus the three write scopes', () => {
    expect(SCOPE_FILTERS).toEqual(['COMBINED', 'SHARED', 'PERSONAL_A', 'PERSONAL_B']);
    for (const filter of SCOPE_FILTERS) {
      expect(scopeFilterSchema.parse(filter)).toBe(filter);
    }
  });

  it.each(['ALL', 'combined', 'PERSONAL_C', '', undefined])('rejects %j', (value) => {
    expect(scopeFilterSchema.safeParse(value).success).toBe(false);
  });
});
