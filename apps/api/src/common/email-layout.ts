import { EMAIL_LOGO_PNG_BASE64 } from './email-logo';

/**
 * Shared branded shell for every FinMate email (D21 notifications + Milo Email Digest).
 * Email-client safe: table layout, inline styles, system fonts, no scripts or remote CSS. The only
 * image is the logo, sent as an inline (CID) attachment: nothing is fetched remotely, so it shows
 * with a localhost WEB_ORIGIN and cannot track opens (BR-39 emails stay self-contained).
 * Colors mirror apps/web/src/styles/index.css; every text/background pair meets WCAG AA (4.5:1).
 */

/** The header logo; email providers attach it inline under `contentId`. */
export const EMAIL_LOGO = {
  contentId: 'finmate-logo',
  filename: 'finmate-logo.png',
  base64: EMAIL_LOGO_PNG_BASE64,
} as const;
/** In-browser previews cannot resolve `cid:`, so they inline the same PNG. */
export const EMAIL_LOGO_DATA_URI = `data:image/png;base64,${EMAIL_LOGO_PNG_BASE64}`;

const HTML_ESCAPES: Record<string, string> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
};

export function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (char) => HTML_ESCAPES[char] ?? char);
}

const FONT =
  "font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;";
const NAVY = '#172541'; // --navy-950 / --text-primary
const MUTED = '#5f6b8a'; // --text-secondary
const LINK = '#3559c7'; // --info-text
const BORDER = '#e6e9f4'; // --border
const PAGE = '#f5f6fc'; // --bg
const SUBTLE = '#f8f9fe'; // --surface-subtle
const BUTTON = '#3e6be0'; // --blue-600: white text 4.8:1 (--blue-500 is only 3.8:1)

/** Eyebrow chip colors: [background, text]. */
const TONES: Record<'info' | 'warning' | 'success' | 'purple', readonly [string, string]> = {
  info: ['#edf2ff', '#3559c7'],
  warning: ['#fff5e6', '#b45309'],
  success: ['#e8f8f2', '#0e7a5a'],
  // --accent-purple text is only 3.8:1 on its soft background, so this chip keeps navy text.
  purple: ['#efe8ff', NAVY],
};
export type EmailTone = keyof typeof TONES;

export interface EmailLink {
  label: string;
  url: string;
}

export interface EmailContent {
  subject: string;
  /** Inbox preview line; hidden in the body. */
  preheader: string;
  eyebrow: { label: string; tone: EmailTone };
  heading: string;
  paragraphs: string[];
  /** Optional muted box under the paragraphs. */
  callout?: string;
  cta: EmailLink;
  /** Why the user receives this email; followed by the manage/unsubscribe links. */
  reason: string;
  footerLinks: EmailLink[];
}

export interface RenderedEmail {
  subject: string;
  text: string;
  html: string;
}

/** `logoSrc` defaults to the inline attachment; previews pass EMAIL_LOGO_DATA_URI. */
export function renderEmail(
  content: EmailContent,
  options: { logoSrc?: string } = {},
): RenderedEmail {
  const logoSrc = options.logoSrc ?? `cid:${EMAIL_LOGO.contentId}`;
  return {
    subject: content.subject,
    text: renderText(content),
    html: renderHtml(content, logoSrc),
  };
}

/** Plain-text part: same content with the links spelled out; the last footer link ends it. */
function renderText(c: EmailContent): string {
  return [
    c.heading,
    '',
    ...c.paragraphs.flatMap((paragraph) => [paragraph, '']),
    ...(c.callout ? [c.callout, ''] : []),
    `${c.cta.label}: ${c.cta.url}`,
    '',
    '—',
    c.reason,
    ...c.footerLinks.map((link) => `${link.label}: ${link.url}`),
  ].join('\n');
}

function renderHtml(c: EmailContent, logoSrc: string): string {
  const e = escapeHtml;
  const [chipBackground, chipText] = TONES[c.eyebrow.tone];
  const table = 'role="presentation" cellpadding="0" cellspacing="0" border="0"';
  const paragraphs = c.paragraphs
    .map(
      (paragraph) =>
        `<p style="margin:0 0 12px;${FONT}font-size:15px;line-height:24px;color:${MUTED};">${e(paragraph)}</p>`,
    )
    .join('');
  const callout = c.callout
    ? `<table ${table} width="100%" style="margin:4px 0 0;"><tr><td style="padding:12px 16px;background-color:${SUBTLE};border:1px solid ${BORDER};border-radius:12px;${FONT}font-size:13px;line-height:20px;color:${MUTED};">${e(c.callout)}</td></tr></table>`
    : '';
  const footerLinks = c.footerLinks
    .map(
      (link) =>
        `<a href="${e(link.url)}" style="color:${LINK};text-decoration:underline;">${e(link.label)}</a>`,
    )
    .join(' &middot; ');

  return [
    '<!DOCTYPE html><html lang="vi"><head><meta charset="utf-8">',
    '<meta name="viewport" content="width=device-width, initial-scale=1">',
    '<meta name="color-scheme" content="light"><meta name="supported-color-schemes" content="light">',
    `<title>${e(c.subject)}</title></head>`,
    `<body style="margin:0;padding:0;background-color:${PAGE};">`,
    `<div style="display:none;max-height:0;overflow:hidden;opacity:0;mso-hide:all;">${e(c.preheader)}</div>`,
    `<table ${table} width="100%" style="background-color:${PAGE};"><tr><td align="center" style="padding:32px 16px;">`,
    `<table ${table} width="100%" style="max-width:560px;">`,
    // Logo lockup; the alt text is styled so a blocked image still reads as the brand name.
    `<tr><td style="padding:0 4px 16px;"><img src="${e(logoSrc)}" width="150" height="47" alt="FinMate" style="display:block;width:150px;height:47px;border:0;${FONT}font-size:20px;font-weight:700;color:${NAVY};"></td></tr>`,
    `<tr><td style="background-color:#ffffff;border:1px solid ${BORDER};border-radius:16px;padding:32px 28px;">`,
    `<span style="display:inline-block;padding:4px 10px;background-color:${chipBackground};border-radius:999px;${FONT}font-size:12px;font-weight:700;line-height:16px;color:${chipText};">${e(c.eyebrow.label)}</span>`,
    `<h1 style="margin:16px 0 12px;${FONT}font-size:22px;font-weight:700;line-height:30px;color:${NAVY};">${e(c.heading)}</h1>`,
    paragraphs,
    callout,
    // Bulletproof button: the cell carries the color for clients that drop padding on <a>.
    `<table ${table} style="margin:24px 0 0;"><tr><td style="background-color:${BUTTON};border-radius:10px;">`,
    `<a href="${e(c.cta.url)}" style="display:inline-block;padding:12px 22px;${FONT}font-size:15px;font-weight:700;line-height:20px;color:#ffffff;text-decoration:none;border-radius:10px;">${e(c.cta.label)}</a>`,
    '</td></tr></table></td></tr>',
    `<tr><td style="padding:20px 4px 0;${FONT}font-size:12px;line-height:18px;color:${MUTED};">${e(c.reason)}<br>${footerLinks}</td></tr>`,
    '</table></td></tr></table></body></html>',
  ].join('');
}
