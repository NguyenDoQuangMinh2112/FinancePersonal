import { describe, expect, it } from 'vitest';
import {
  EMAIL_LOGO,
  EMAIL_LOGO_DATA_URI,
  escapeHtml,
  renderEmail,
  type EmailContent,
} from './email-layout';

const CONTENT: EmailContent = {
  subject: 'FinMate — <Ngân sách>',
  preheader: 'Bạn có cập nhật mới.',
  eyebrow: { label: 'Ngân sách', tone: 'warning' },
  heading: 'Ngân sách của bạn có cập nhật mới',
  paragraphs: ['Xin chào,', 'Cập nhật "mới" & quan trọng.'],
  callout: 'Email này không chứa số liệu tài chính.',
  cta: { label: 'Xem ngân sách', url: 'https://app.finmate.test/budgets?year=2026&month=12' },
  reason: 'Bạn nhận email này vì đã bật thông báo qua Email.',
  footerLinks: [
    { label: 'Quản lý thông báo', url: 'https://app.finmate.test/settings?tab=notifications' },
    { label: 'Hủy nhận', url: 'https://app.finmate.test/email-digest/unsubscribe?token=abc' },
  ],
};

describe('renderEmail', () => {
  const email = renderEmail(CONTENT);

  it('escapes all content and link attributes', () => {
    expect(email.html).toContain('<title>FinMate — &lt;Ngân sách&gt;</title>');
    expect(email.html).toContain('Cập nhật &quot;mới&quot; &amp; quan trọng.');
    expect(email.html).toContain('href="https://app.finmate.test/budgets?year=2026&amp;month=12"');
    expect(email.html).not.toContain('&month=');
  });

  it('is self-contained: only the inline logo image, no scripts, frames or remote stylesheets', () => {
    expect(email.html).not.toMatch(/<script|<iframe|<link/i);
    expect(email.html.match(/<img\b[^>]*>/gi)).toEqual([
      expect.stringContaining('src="cid:finmate-logo"'),
    ]);
    expect(Buffer.from(EMAIL_LOGO.base64, 'base64').subarray(1, 4).toString()).toBe('PNG');
  });

  it('lets previews swap the logo for a data URI', () => {
    const preview = renderEmail(CONTENT, { logoSrc: EMAIL_LOGO_DATA_URI });
    expect(preview.html).toContain(`src="${EMAIL_LOGO_DATA_URI}"`);
    expect(preview.html).not.toContain('cid:');
  });

  it('spells the links out in the text part, the last footer link on the last line', () => {
    expect(email.subject).toBe(CONTENT.subject);
    expect(email.text).toContain(
      'Xem ngân sách: https://app.finmate.test/budgets?year=2026&month=12',
    );
    expect(email.text.split('\n').pop()).toBe(
      'Hủy nhận: https://app.finmate.test/email-digest/unsubscribe?token=abc',
    );
  });

  it('escapes HTML metacharacters', () => {
    expect(escapeHtml(`<a href="x">'&'</a>`)).toBe(
      '&lt;a href=&quot;x&quot;&gt;&#39;&amp;&#39;&lt;/a&gt;',
    );
  });
});
