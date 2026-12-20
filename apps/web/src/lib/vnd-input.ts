const vndFormatter = new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 0 });

/** Formats raw whole-VND digits for display, e.g. "5000000" → "5.000.000". */
export function formatVndDigits(digits: string): string {
  if (!digits) return '';
  return vndFormatter.format(Number(digits));
}

/** Keeps at most 12 digits and strips leading zeros; empty stays empty. */
export function normalizeVndDigits(input: string): string {
  const digits = input.replace(/\D/g, '').replace(/^0+(?=\d)/, '');
  return digits.slice(0, 12);
}
