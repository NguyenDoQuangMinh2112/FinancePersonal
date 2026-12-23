import path from 'node:path';
import { ATTACHMENT_MIME_TYPES, type AttachmentMimeType } from '@finmate/contracts';

const EXTENSIONS: Record<AttachmentMimeType, readonly string[]> = {
  'image/jpeg': ['.jpg', '.jpeg'],
  'image/png': ['.png'],
  'image/webp': ['.webp'],
  'application/pdf': ['.pdf'],
};

export function isAllowedMimeType(value: string): value is AttachmentMimeType {
  return (ATTACHMENT_MIME_TYPES as readonly string[]).includes(value);
}

/** Detects an allowed type from the file's leading bytes (never trusts the client). */
export function sniffMimeType(bytes: Uint8Array): AttachmentMimeType | null {
  const has = (signature: number[], offset = 0) =>
    signature.every((byte, index) => bytes[offset + index] === byte);
  if (has([0xff, 0xd8, 0xff])) return 'image/jpeg';
  if (has([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return 'image/png';
  if (has([0x52, 0x49, 0x46, 0x46]) && has([0x57, 0x45, 0x42, 0x50], 8)) return 'image/webp';
  if (has([0x25, 0x50, 0x44, 0x46, 0x2d])) return 'application/pdf';
  return null;
}

/** False when the name carries an extension that does not belong to the declared type. */
export function extensionMatches(fileName: string, mimeType: AttachmentMimeType): boolean {
  const extension = path.extname(fileName.trim()).toLowerCase();
  return extension === '' || EXTENSIONS[mimeType].includes(extension);
}

/**
 * Display/download name: strips control and path/reserved characters, keeps at
 * most 255 characters and always ends with an extension of the detected type.
 */
export function sanitizeFileName(raw: string, mimeType: AttachmentMimeType): string {
  const cleaned = Array.from(raw.normalize('NFC'))
    .filter((char) => char >= ' ' && char !== '\u007f' && !'<>:"/\\|?*'.includes(char))
    .join('')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^[.\s]+/, '');
  const extension = path.extname(cleaned).toLowerCase();
  const allowed = EXTENSIONS[mimeType];
  const keepExtension = allowed.includes(extension);
  const stem = (keepExtension ? cleaned.slice(0, -extension.length) : cleaned).trim();
  const suffix = keepExtension ? extension : allowed[0]!;
  const base = Array.from(stem || 'tep-dinh-kem')
    .slice(0, 255 - suffix.length)
    .join('');
  return `${base}${suffix}`;
}
