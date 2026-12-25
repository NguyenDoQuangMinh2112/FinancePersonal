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
const NAVY = '#172541'; // --navy-950 / --text-primary / --ink-rule
const MUTED = '#4f5b6e'; // --text-secondary
const ACCENT = '#2f5fd0'; // --primary of the default accent
const LINK = '#264faf'; // --info-text of the default accent
const BORDER = '#dfe3ea'; // --border
const PAGE = '#f4f6f9'; // --bg
const SUBTLE = '#f8f9fb'; // --surface-subtle
const TABLE_ATTRS = 'role="presentation" cellpadding="0" cellspacing="0" border="0"';

export interface EmailLink {
  label: string;
  url: string;
}

export interface EmailContent {
  subject: string;
  /** Inbox preview line; hidden in the body. */
  preheader: string;
  /** Kind of email, shown above the heading. */
  eyebrow: string;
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
    '---',
    c.reason,
    ...c.footerLinks.map((link) => `${link.label}: ${link.url}`),
  ].join('\n');
}

function renderHtml(c: EmailContent, logoSrc: string): string {
  const e = escapeHtml;
  const paragraphs = c.paragraphs
    .map((paragraph, index) => {
      const last = index === c.paragraphs.length - 1;
      const greeting = index === 0 && paragraph === 'Xin chào,';
      const margin = last ? '0' : greeting ? '0 0 10px' : '0 0 12px';
      return `<p style="margin:${margin};${FONT}font-size:15px;line-height:25px;color:${
        greeting ? NAVY : MUTED
      };${greeting ? 'font-weight:600;' : ''}">${e(paragraph)}</p>`;
    })
    .join('');
  const callout = c.callout
    ? `<table ${TABLE_ATTRS} width="100%" style="margin:18px 0 0;"><tr><td style="padding:13px 16px;background-color:${SUBTLE};border:1px solid ${BORDER};border-radius:10px;${FONT}font-size:13px;line-height:20px;color:${MUTED};">${e(c.callout)}</td></tr></table>`
    : '';
  const footerLinks = c.footerLinks
    .map(
      (link) =>
        `<a href="${e(link.url)}" style="display:inline-block;margin-right:20px;padding:12px 0;color:${LINK};font-weight:600;text-decoration:underline;">${e(link.label)}</a>`,
    )
    .join('');

  return [
    '<!DOCTYPE html><html lang="vi"><head><meta charset="utf-8">',
    '<meta name="viewport" content="width=device-width, initial-scale=1">',
    '<meta name="color-scheme" content="light"><meta name="supported-color-schemes" content="light">',
    `<title>${e(c.subject)}</title></head>`,
    `<body style="margin:0;padding:0;background-color:${PAGE};-webkit-text-size-adjust:100%;">`,
    `<div style="display:none;max-height:0;max-width:0;overflow:hidden;opacity:0;mso-hide:all;">${e(c.preheader)}</div>`,
    `<table ${TABLE_ATTRS} width="100%" bgcolor="${PAGE}" style="background-color:${PAGE};"><tr><td align="center" style="padding:36px 16px 40px;">`,
    `<table ${TABLE_ATTRS} width="100%" style="max-width:600px;border-collapse:separate;">`,
    // Logo lockup; the alt text is styled so a blocked image still reads as the brand name.
    `<tr><td style="padding:0 4px 16px;"><img src="${e(logoSrc)}" width="150" height="47" alt="FinMate" style="display:block;width:150px;height:47px;border:0;${FONT}font-size:20px;font-weight:700;color:${NAVY};"></td></tr>`,
    `<tr><td style="background-color:#ffffff;border:1px solid ${BORDER};border-radius:12px;">`,
    `<table ${TABLE_ATTRS} width="100%" style="border-collapse:separate;border-spacing:0;">`,
    '<tr><td style="padding:24px 24px 28px;">',
    // The app's ledger rule: a 1px ink hairline under the heading.
    `<table ${TABLE_ATTRS} width="100%" style="margin:0 0 18px;"><tr><td style="padding:0 0 16px;border-bottom:1px solid ${NAVY};">`,
    `<p style="margin:0 0 4px;${FONT}font-size:13px;font-weight:600;line-height:20px;color:${MUTED};">${e(c.eyebrow)}</p>`,
    `<h1 style="margin:0;${FONT}font-size:22px;font-weight:700;line-height:30px;color:${NAVY};">${e(c.heading)}</h1>`,
    '</td></tr></table>',
    paragraphs,
    callout,
    // Bulletproof button: the cell carries the color for clients that drop padding on <a>.
    `<table ${TABLE_ATTRS} style="margin:24px 0 0;"><tr><td align="left" bgcolor="${ACCENT}" style="background-color:${ACCENT};border-radius:8px;">`,
    `<a href="${e(c.cta.url)}" style="display:inline-block;padding:12px 22px;${FONT}font-size:15px;font-weight:600;line-height:20px;color:#ffffff;text-decoration:none;border-radius:8px;">${e(c.cta.label)}</a>`,
    '</td></tr></table></td></tr>',
    `<tr><td style="padding:16px 24px 8px;background-color:${SUBTLE};border-top:1px solid ${BORDER};border-radius:0 0 11px 11px;${FONT}font-size:13px;line-height:20px;color:${MUTED};">${e(c.reason)}`,
    `<div>${footerLinks}</div></td></tr>`,
    '</table></td></tr>',
    `<tr><td align="center" style="padding:20px 8px 0;${FONT}font-size:12px;line-height:18px;color:${MUTED};">Email tự động từ FinMate &middot; Tài chính cá nhân</td></tr>`,
    '</table></td></tr></table></body></html>',
  ].join('');
}
