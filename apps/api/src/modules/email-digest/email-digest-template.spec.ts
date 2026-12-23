import { describe, expect, it } from 'vitest';
import { lastCompleteDigestPeriod } from '../../domain/dates/digest-period';
import {
  digestDedupeKey,
  digestLinkPath,
  digestPeriodLabel,
  digestTestDedupeKey,
  parseDigestDedupeKey,
  renderDigestEmail,
  renderDigestEmailForNotification,
  signUnsubscribeToken,
  verifyUnsubscribeToken,
} from './email-digest-template';

const USER_ID = 'a1b2c3d4-1111-4111-8111-111111111111';
const SECRET = 'unit-test-secret-that-is-at-least-32-chars';
const WEB_ORIGIN = 'https://app.example.test';
const NOW = new Date('2026-12-23T03:00:00.000Z');
const DAY_MS = 86_400_000;

const MONTH = lastCompleteDigestPeriod('MONTHLY', '2026-12-23');
const WEEK = lastCompleteDigestPeriod('WEEKLY', '2026-12-23');
const WEEK_53 = lastCompleteDigestPeriod('WEEKLY', '2027-01-05');

describe('digest copy and links', () => {
  it('labels months and ISO weeks in Vietnamese', () => {
    expect(digestPeriodLabel(MONTH)).toBe('tháng 11/2026');
    expect(digestPeriodLabel(lastCompleteDigestPeriod('MONTHLY', '2026-04-02'))).toBe(
      'tháng 3/2026',
    );
    expect(digestPeriodLabel(WEEK)).toBe('tuần 14/12–20/12/2026');
    expect(digestPeriodLabel(WEEK_53)).toBe('tuần 28/12/2026–03/01/2027');
  });

  it('deep-links to the monthly report or the week of transactions', () => {
    expect(digestLinkPath(MONTH)).toBe('/reports?tab=monthly&year=2026&month=11');
    expect(digestLinkPath(WEEK)).toBe('/transactions?period=custom&from=2026-12-14&to=2026-12-20');
  });

  it('round-trips dedupe keys; test keys never equal the real key', () => {
    expect(digestDedupeKey(WEEK_53)).toBe('email_digest:WEEKLY:2026-W53');
    expect(parseDigestDedupeKey(digestDedupeKey(WEEK_53))).toEqual({
      period: WEEK_53,
      test: false,
    });
    const testKey = digestTestDedupeKey(MONTH, 'nonce');
    expect(testKey).not.toBe(digestDedupeKey(MONTH));
    expect(parseDigestDedupeKey(testKey)).toEqual({ period: MONTH, test: true });
    for (const bad of [
      null,
      '',
      'budget:x',
      'email_digest:DAILY:2026-11',
      'email_digest:MONTHLY',
    ]) {
      expect(parseDigestDedupeKey(bad)).toBeNull();
    }
  });
});

describe('unsubscribe tokens', () => {
  const token = signUnsubscribeToken(USER_ID, SECRET, NOW);

  it('verifies a fresh token and carries no email address', () => {
    expect(verifyUnsubscribeToken(token, SECRET, NOW)).toBe(USER_ID);
    expect(token).not.toContain('@');
    expect(token.split('.')).toHaveLength(3);
  });

  it('expires after 60 days', () => {
    expect(verifyUnsubscribeToken(token, SECRET, new Date(NOW.getTime() + 59 * DAY_MS))).toBe(
      USER_ID,
    );
    expect(verifyUnsubscribeToken(token, SECRET, new Date(NOW.getTime() + 60 * DAY_MS))).toBeNull();
  });

  it('rejects tampering, another secret and malformed tokens', () => {
    const [userId, exp, sig] = token.split('.') as [string, string, string];
    const flipped = `${sig.slice(0, -1)}${sig.endsWith('A') ? 'B' : 'A'}`;
    const otherUser = '22222222-2222-4222-8222-222222222222';
    for (const bad of [
      `${userId}.${exp}.${flipped}`,
      `${otherUser}.${exp}.${sig}`,
      `${userId}.${Number(exp) + 1}.${sig}`,
      `${userId}.0${exp}.${sig}`,
      `${userId.toUpperCase()}.${exp}.${sig}`,
      `${token}.extra`,
      'not-a-token',
      '',
    ]) {
      expect(verifyUnsubscribeToken(bad, SECRET, NOW)).toBeNull();
    }
    expect(verifyUnsubscribeToken(token, `${SECRET}-rotated`, NOW)).toBeNull();
  });
});

describe('digest email (BR-39)', () => {
  const unsubscribeToken = signUnsubscribeToken(USER_ID, SECRET, NOW);
  const emails = [
    renderDigestEmail(MONTH, { webOrigin: WEB_ORIGIN, unsubscribeToken }),
    renderDigestEmail(WEEK, { webOrigin: WEB_ORIGIN, unsubscribeToken }),
    renderDigestEmail(WEEK_53, { webOrigin: WEB_ORIGIN, unsubscribeToken, test: true }),
  ];

  it('uses the documented subjects', () => {
    expect(emails[0]?.subject).toBe('FinMate: Báo cáo tháng 11/2026 của bạn đã sẵn sàng');
    expect(emails[1]?.subject).toBe('FinMate: Báo cáo tuần 14/12–20/12/2026 của bạn đã sẵn sàng');
    expect(emails[2]?.subject).toBe(
      '[Email thử] FinMate: Báo cáo tuần 28/12/2026–03/01/2027 của bạn đã sẵn sàng',
    );
  });

  it('carries the CTA, manage and unsubscribe links in both parts', () => {
    const email = emails[0]!;
    const unsubscribeUrl = `${WEB_ORIGIN}/email-digest/unsubscribe?token=${unsubscribeToken}`;
    expect(email.text).toContain(`${WEB_ORIGIN}/reports?tab=monthly&year=2026&month=11`);
    expect(email.text).toContain(`${WEB_ORIGIN}/settings?tab=notifications`);
    expect(email.text).toContain(unsubscribeUrl);
    // Attribute values are HTML-escaped (& → &amp;).
    expect(email.html).toContain(
      `href="${WEB_ORIGIN}/reports?tab=monthly&amp;year=2026&amp;month=11"`,
    );
    expect(email.html).toContain(`href="${unsubscribeUrl}"`);
    expect(email.html).not.toContain('&year=');
  });

  it('contains no figures, currency, names, images or scripts', () => {
    const fixtureNames = ['Minh Anh', 'Vietcombank', 'Ăn uống', 'Sinh nhật mẹ', 'Mua nhà'];
    for (const email of emails) {
      const parts = [email.subject, email.text, email.html];
      const prose = parts.join('\n').replace(/https?:\/\/[^\s"]+/g, '');
      expect(prose).not.toMatch(/₫|VND|vnđ|\bđồng\b/i);
      expect(prose).not.toMatch(/\d{1,3}([.,]\d{3})+/);
      for (const name of fixtureNames) expect(parts.join('\n')).not.toContain(name);
      expect(email.html).not.toMatch(/<script|<iframe/i);
      // The only image is the inline (cid:) logo: nothing remote, so no open tracking.
      for (const img of email.html.match(/<img\b[^>]*>/gi) ?? []) {
        expect(img).toContain('src="cid:');
      }
    }
  });

  it('renders from a notification row, falling back to null for foreign keys', () => {
    const email = renderDigestEmailForNotification(
      { userId: USER_ID, dedupeKey: digestDedupeKey(WEEK) },
      { webOrigin: WEB_ORIGIN, secret: SECRET, now: NOW },
    );
    expect(email?.subject).toBe(emails[1]?.subject);
    const token = new URL(email!.text.split('Hủy nhận báo cáo qua email: ')[1]!).searchParams.get(
      'token',
    );
    expect(verifyUnsubscribeToken(token!, SECRET, NOW)).toBe(USER_ID);
    expect(
      renderDigestEmailForNotification(
        { userId: USER_ID, dedupeKey: 'budget:abc' },
        { webOrigin: WEB_ORIGIN, secret: SECRET, now: NOW },
      ),
    ).toBeNull();
  });
});
