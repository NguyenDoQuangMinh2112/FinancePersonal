import { describe, expect, it } from 'vitest';
import {
  extensionMatches,
  isAllowedMimeType,
  sanitizeFileName,
  sniffMimeType,
} from './attachment-files';

const bytes = (...values: number[]) => Uint8Array.from(values);
const ascii = (text: string) => Array.from(Buffer.from(text, 'ascii'));

describe('sniffMimeType', () => {
  it.each([
    ['image/jpeg', bytes(0xff, 0xd8, 0xff, 0xe0, 0x00)],
    ['image/png', bytes(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00)],
    ['image/webp', bytes(...ascii('RIFF'), 0x24, 0x00, 0x00, 0x00, ...ascii('WEBPVP8 '))],
    ['application/pdf', bytes(...ascii('%PDF-1.7\n'))],
  ])('detects %s from its magic bytes', (expected, input) => {
    expect(sniffMimeType(input)).toBe(expected);
  });

  it.each([
    ['empty input', bytes()],
    ['a truncated PNG signature', bytes(0x89, 0x50, 0x4e, 0x47)],
    ['RIFF that is not WebP (WAV)', bytes(...ascii('RIFF'), 0, 0, 0, 0, ...ascii('WAVE'))],
    ['HTML posing as a PDF', bytes(...ascii('<html><script>'))],
    ['a Windows executable', bytes(0x4d, 0x5a, 0x90, 0x00)],
  ])('rejects %s', (_label, input) => {
    expect(sniffMimeType(input)).toBeNull();
  });
});

describe('type and extension checks', () => {
  it('allows only the D13 types', () => {
    expect(isAllowedMimeType('application/pdf')).toBe(true);
    expect(isAllowedMimeType('image/gif')).toBe(false);
    expect(isAllowedMimeType('text/html')).toBe(false);
  });

  it('accepts a matching or missing extension and refuses a foreign one', () => {
    expect(extensionMatches('Hoa don.PDF', 'application/pdf')).toBe(true);
    expect(extensionMatches('photo.jpeg', 'image/jpeg')).toBe(true);
    expect(extensionMatches('scan', 'image/png')).toBe(true);
    expect(extensionMatches('invoice.exe', 'application/pdf')).toBe(false);
    expect(extensionMatches('page.html', 'image/png')).toBe(false);
  });
});

describe('sanitizeFileName', () => {
  it('keeps Vietnamese names and normalizes the extension case', () => {
    expect(sanitizeFileName('Hóa đơn tháng 12.PDF', 'application/pdf')).toBe(
      'Hóa đơn tháng 12.pdf',
    );
  });

  it('strips path segments, control and reserved characters', () => {
    expect(sanitizeFileName('../../etc/pass\u0000wd\r\n.png', 'image/png')).toBe('etcpasswd.png');
    expect(sanitizeFileName('C:\\Users\\a<b>"c"|d?.jpg', 'image/jpeg')).toBe('CUsersabcd.jpg');
  });

  it('appends the detected type extension and falls back for empty names', () => {
    expect(sanitizeFileName('receipt', 'image/webp')).toBe('receipt.webp');
    expect(sanitizeFileName('...', 'application/pdf')).toBe('tep-dinh-kem.pdf');
  });

  it('caps the name at 255 characters without splitting a character', () => {
    const name = sanitizeFileName(`${'ả'.repeat(300)}.pdf`, 'application/pdf');
    expect(Array.from(name)).toHaveLength(255);
    expect(name.endsWith('ả.pdf')).toBe(true);
  });
});
