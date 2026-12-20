import { describe, expect, it } from 'vitest';
import { formatVndDigits, normalizeVndDigits } from './vnd-input';

describe('vnd-input helpers', () => {
  it('keeps only whole digits, strips leading zeros and caps at 12 digits', () => {
    expect(normalizeVndDigits('5000000')).toBe('5000000');
    expect(normalizeVndDigits('5.000.000đ')).toBe('5000000');
    expect(normalizeVndDigits('000123')).toBe('123');
    expect(normalizeVndDigits('000')).toBe('0');
    expect(normalizeVndDigits('abc123def456')).toBe('123456');
    expect(normalizeVndDigits('9'.repeat(20))).toHaveLength(12);
  });

  it('formats digits with vi-VN thousands separators and leaves empty blank', () => {
    expect(formatVndDigits('5000000')).toBe('5.000.000');
    expect(formatVndDigits('123456789012')).toBe('123.456.789.012');
    expect(formatVndDigits('')).toBe('');
  });
});
