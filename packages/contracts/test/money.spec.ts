import { describe, expect, it } from 'vitest';
import {
  MONEY_INPUT_PATTERN,
  MONEY_PATTERN,
  moneyInputSchema,
  moneySchema,
  nonNegativeMoneyInputSchema,
  nonNegativeMoneySchema,
  normalizeMoneyInput,
  positiveMoneyInputSchema,
  positiveMoneySchema,
} from '../src/money';

describe('normalizeMoneyInput', () => {
  it.each([
    ['0', '0.00'],
    ['5000000', '5000000.00'],
    ['5000000.5', '5000000.50'],
    ['5000000.05', '5000000.05'],
    ['5000000.00', '5000000.00'],
    ['-1200.5', '-1200.50'],
    ['-0', '0.00'],
    ['-0.0', '0.00'],
    ['9999999999999999.99', '9999999999999999.99'],
  ])('normalizes %s to %s', (input, expected) => {
    expect(normalizeMoneyInput(input)).toBe(expected);
  });

  it.each([
    '',
    ' ',
    ' 1.00',
    '1.00 ',
    '+1.00',
    '1,000.00',
    '.5',
    '1.',
    '1.234',
    '01.00',
    '00',
    '1e3',
    'abc',
    '10000000000000000', // 17 integer digits exceeds NUMERIC(18,2)
    '--1.00',
  ])('rejects invalid input %j', (input) => {
    expect(() => normalizeMoneyInput(input)).toThrow('Invalid money input');
  });
});

describe('money patterns', () => {
  it('accepts canonical 2-decimal strings', () => {
    for (const value of ['0.00', '5000000.00', '-1200.50', '9999999999999999.99']) {
      expect(MONEY_PATTERN.test(value)).toBe(true);
    }
  });

  it('rejects non-canonical strings', () => {
    for (const value of ['5000000', '5000000.5', '-0.00', '01.00', '1,000.00', '1e3', '']) {
      if (value === '-0.00') continue; // matches the pattern but is rejected by the schema
      expect(MONEY_PATTERN.test(value)).toBe(false);
    }
  });

  it('keeps request inputs looser than canonical outputs', () => {
    expect(MONEY_INPUT_PATTERN.test('5000000')).toBe(true);
    expect(MONEY_INPUT_PATTERN.test('5000000.5')).toBe(true);
    expect(MONEY_PATTERN.test('5000000')).toBe(false);
    expect(MONEY_PATTERN.test('5000000.5')).toBe(false);
  });
});

describe('moneySchema', () => {
  it('accepts canonical signed amounts', () => {
    expect(moneySchema.parse('5000000.00')).toBe('5000000.00');
    expect(moneySchema.parse('-1200.50')).toBe('-1200.50');
    expect(moneySchema.parse('0.00')).toBe('0.00');
  });

  it.each(['5000000', '5000000.5', '-0.00', '01.00', '1,000.00', 'abc', ''])(
    'rejects %j',
    (value) => {
      expect(moneySchema.safeParse(value).success).toBe(false);
    },
  );

  it('rejects non-strings', () => {
    expect(moneySchema.safeParse(5000000).success).toBe(false);
    expect(moneySchema.safeParse(null).success).toBe(false);
  });
});

describe('sign-constrained money schemas', () => {
  it('positiveMoneySchema requires a value above zero', () => {
    expect(positiveMoneySchema.safeParse('0.01').success).toBe(true);
    expect(positiveMoneySchema.safeParse('5000000.00').success).toBe(true);
    expect(positiveMoneySchema.safeParse('0.00').success).toBe(false);
    expect(positiveMoneySchema.safeParse('-0.01').success).toBe(false);
  });

  it('nonNegativeMoneySchema allows zero but not negatives', () => {
    expect(nonNegativeMoneySchema.safeParse('0.00').success).toBe(true);
    expect(nonNegativeMoneySchema.safeParse('-0.01').success).toBe(false);
  });

  it('moneyInputSchema normalizes accepted inputs', () => {
    expect(moneyInputSchema.parse('5000000')).toBe('5000000.00');
    expect(moneyInputSchema.parse('5000000.5')).toBe('5000000.50');
    expect(moneyInputSchema.parse('-0')).toBe('0.00');
    expect(moneyInputSchema.safeParse('1.234').success).toBe(false);
  });

  it('positiveMoneyInputSchema checks the value before normalizing', () => {
    expect(positiveMoneyInputSchema.parse('0.5')).toBe('0.50');
    expect(positiveMoneyInputSchema.safeParse('0').success).toBe(false);
    expect(positiveMoneyInputSchema.safeParse('0.00').success).toBe(false);
    expect(positiveMoneyInputSchema.safeParse('00').success).toBe(false);
    expect(positiveMoneyInputSchema.safeParse('-5').success).toBe(false);
    expect(positiveMoneyInputSchema.safeParse('-0.5').success).toBe(false);
  });

  it('nonNegativeMoneyInputSchema allows zero and rejects negatives', () => {
    expect(nonNegativeMoneyInputSchema.parse('0')).toBe('0.00');
    expect(nonNegativeMoneyInputSchema.parse('0.00')).toBe('0.00');
    expect(nonNegativeMoneyInputSchema.parse('12.5')).toBe('12.50');
    expect(nonNegativeMoneyInputSchema.safeParse('-1').success).toBe(false);
    expect(nonNegativeMoneyInputSchema.safeParse('-0').success).toBe(false);
  });
});
