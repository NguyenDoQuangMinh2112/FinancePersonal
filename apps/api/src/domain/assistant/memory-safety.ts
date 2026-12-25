import { normalizeVnText } from './vn-date-range';

/**
 * Things Milo must never remember: memories are stored as plain text and ride along with prompts.
 * Pure: no Nest/Prisma imports.
 */

/** 13-19 digits, however they are grouped. */
const LONG_NUMBER = /(?<!\d)\d(?:[ .-]?\d){12,18}(?!\d)/g;
const CARD_GROUPS = /^\d{4}([ .-])\d{4}\1\d{4}\1\d{4}$/;
/** Citizen id (CCCD) numbers have 12 digits, written without separators. */
const CITIZEN_ID = /(?<![\d.,])\d{12}(?![\d.,]*\d)/;
/** The older CMND has 9 digits, like many amounts, so it needs its name next to it. */
const NAMED_ID =
  /(?<![a-z0-9])(?:cccd|cmnd|can cuoc|chung minh (?:nhan dan|thu))(?![a-z0-9])\D{0,20}\d(?:[ .]?\d){8,11}/;
const SECRET =
  /(?<![a-z0-9])(?:mat khau|password|passcode|passwd|pass\s*[:=]|ma pin|pin\s*[:=]|pin (?:the |atm |la |the la )*\d{4,6}(?!\d)|ma otp|otp|cvv|cvc)/;

function passesLuhn(digits: string): boolean {
  let sum = 0;
  for (let index = 0; index < digits.length; index += 1) {
    let digit = Number(digits[digits.length - 1 - index]);
    if (index % 2 === 1) digit = digit * 2 > 9 ? digit * 2 - 9 : digit * 2;
    sum += digit;
  }
  return sum % 10 === 0;
}

/** Whether the text holds a bank card number, a citizen id, or a password, PIN or OTP. */
export function hasSensitiveData(text: string): boolean {
  const normalized = normalizeVnText(text);
  if (SECRET.test(normalized) || CITIZEN_ID.test(normalized) || NAMED_ID.test(normalized)) {
    return true;
  }
  return [...normalized.matchAll(LONG_NUMBER)].some(
    ([number]) => CARD_GROUPS.test(number) || passesLuhn(number.replace(/\D/g, '')),
  );
}

export const SENSITIVE_MEMORY_MESSAGE =
  'Milo không ghi nhớ số thẻ, số CCCD, mật khẩu, mã PIN hay OTP. Bạn bỏ phần đó đi rồi lưu lại nhé.';
