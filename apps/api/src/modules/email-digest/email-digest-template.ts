import { createHmac, timingSafeEqual } from 'node:crypto';
import { renderEmail } from '../../common/email-layout';
import { digestPeriodFromKey, type DigestPeriod } from '../../domain/dates/digest-period';

/**
 * Milo Email Digest copy, deep links, dedupe keys and unsubscribe tokens. Pure (no Nest/Prisma)
 * so the notification engine can render REPORT_DIGEST emails on first send and on retries.
 * Content is generic by design (D21/BR-39): period + links only, never figures or names.
 */

const DEDUPE_PREFIX = 'email_digest';
const TEST_DEDUPE_PREFIX = 'email_digest_test';
const UNSUBSCRIBE_PURPOSE = 'finmate:email-digest-unsubscribe:v1';
const UNSUBSCRIBE_TTL_SECONDS = 60 * 24 * 60 * 60;
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

export const EMAIL_DIGEST_MANAGE_PATH = '/settings?tab=notifications';
export const EMAIL_DIGEST_UNSUBSCRIBE_PATH = '/email-digest/unsubscribe';

export interface DigestEmail {
  subject: string;
  text: string;
  html: string;
  periodLabel: string;
  linkPath: string;
}

export function digestDedupeKey(period: DigestPeriod): string {
  return `${DEDUPE_PREFIX}:${period.frequency}:${period.periodKey}`;
}

/** Test sends carry a nonce so they never collide with (or pre-empt) the real period digest. */
export function digestTestDedupeKey(period: DigestPeriod, nonce: string): string {
  return `${TEST_DEDUPE_PREFIX}:${period.frequency}:${period.periodKey}:${nonce}`;
}

export function parseDigestDedupeKey(
  key: string | null,
): { period: DigestPeriod; test: boolean } | null {
  const parts = key?.split(':') ?? [];
  const test = parts[0] === TEST_DEDUPE_PREFIX && parts.length === 4;
  if (!test && !(parts[0] === DEDUPE_PREFIX && parts.length === 3)) return null;
  const frequency = parts[1];
  if (frequency !== 'MONTHLY' && frequency !== 'WEEKLY') return null;
  const period = digestPeriodFromKey(frequency, parts[2] ?? '');
  return period ? { period, test } : null;
}

function dayMonth(date: string): string {
  return `${date.slice(8, 10)}/${date.slice(5, 7)}`;
}

/** `tháng 11/2026`, `tuần 14/12–20/12/2026`, or `tuần 28/12/2026–03/01/2027` across years. */
export function digestPeriodLabel(period: DigestPeriod): string {
  const year = period.to.slice(0, 4);
  if (period.frequency === 'MONTHLY') return `tháng ${Number(period.from.slice(5, 7))}/${year}`;
  const fromYear = period.from.slice(0, 4);
  const from = fromYear === year ? dayMonth(period.from) : `${dayMonth(period.from)}/${fromYear}`;
  return `tuần ${from}–${dayMonth(period.to)}/${year}`;
}

/** Monthly → the monthly report; weekly → the transactions list filtered to that week. */
export function digestLinkPath(period: DigestPeriod): string {
  if (period.frequency === 'MONTHLY') {
    return `/reports?tab=monthly&year=${Number(period.from.slice(0, 4))}&month=${Number(
      period.from.slice(5, 7),
    )}`;
  }
  return `/transactions?period=custom&from=${period.from}&to=${period.to}`;
}

/** In-app notification copy (title ≤160, body ≤500). */
export function digestNotificationCopy(
  period: DigestPeriod,
  test = false,
): { title: string; body: string } {
  const label = digestPeriodLabel(period);
  return test
    ? {
        title: `Email thử: Báo cáo ${label}`,
        body: 'Đây là email thử của tính năng Báo cáo qua email.',
      }
    : {
        title: `Báo cáo ${label} đã sẵn sàng`,
        body: `Báo cáo tài chính ${label} của bạn đã sẵn sàng. Mở để xem chi tiết.`,
      };
}

function unsubscribeSignature(secret: string, userId: string, exp: string): string {
  // Purpose-bound key: a token signed here can never verify as a JWT and vice versa.
  const key = createHmac('sha256', secret).update(UNSUBSCRIBE_PURPOSE).digest();
  return createHmac('sha256', key)
    .update(`email_digest_unsubscribe:${userId}:${exp}`)
    .digest('base64url');
}

/** `${userId}.${exp}.${sig}`, valid 60 days; carries no email address. */
export function signUnsubscribeToken(userId: string, secret: string, now = new Date()): string {
  const exp = String(Math.floor(now.getTime() / 1000) + UNSUBSCRIBE_TTL_SECONDS);
  return `${userId}.${exp}.${unsubscribeSignature(secret, userId, exp)}`;
}

/** The token's userId, or null when it is malformed, expired or tampered with. */
export function verifyUnsubscribeToken(
  token: string,
  secret: string,
  now = new Date(),
): string | null {
  const [userId = '', exp = '', signature = '', ...rest] = token.split('.');
  if (rest.length > 0 || !UUID_PATTERN.test(userId) || !/^[1-9]\d{0,11}$/.test(exp)) return null;
  if (Number(exp) * 1000 <= now.getTime()) return null;
  const expected = Buffer.from(unsubscribeSignature(secret, userId, exp));
  const given = Buffer.from(signature);
  return given.length === expected.length && timingSafeEqual(given, expected) ? userId : null;
}

export function renderDigestEmail(
  period: DigestPeriod,
  options: { webOrigin: string; unsubscribeToken: string; test?: boolean; logoSrc?: string },
): DigestEmail {
  const test = options.test ?? false;
  const periodLabel = digestPeriodLabel(period);
  const linkPath = digestLinkPath(period);
  const url = (path: string): string => new URL(path, options.webOrigin).toString();
  const ready = `Báo cáo tài chính ${periodLabel} của bạn đã sẵn sàng trên FinMate.`;

  const email = renderEmail(
    {
      subject: `${test ? '[Email thử] ' : ''}FinMate: Báo cáo ${periodLabel} của bạn đã sẵn sàng`,
      preheader: ready,
      eyebrow: test
        ? { label: 'Email thử', tone: 'warning' }
        : {
            label: period.frequency === 'MONTHLY' ? 'Báo cáo tháng' : 'Báo cáo tuần',
            tone: 'info',
          },
      heading: `Báo cáo ${periodLabel} đã sẵn sàng`,
      paragraphs: [
        'Xin chào,',
        ...(test ? ['Đây là email thử do bạn yêu cầu từ Cài đặt FinMate.'] : []),
        ready,
      ],
      callout:
        'Email này không chứa số liệu tài chính. Hãy đăng nhập FinMate để xem báo cáo đầy đủ.',
      cta: { label: 'Xem báo cáo', url: url(linkPath) },
      reason: test
        ? 'Bạn nhận email này vì đã yêu cầu gửi email thử từ Cài đặt FinMate.'
        : 'Bạn nhận email này vì đã bật “Báo cáo qua email” trong Cài đặt FinMate.',
      footerLinks: [
        { label: 'Quản lý thông báo', url: url(EMAIL_DIGEST_MANAGE_PATH) },
        {
          label: 'Hủy nhận báo cáo qua email',
          url: url(
            `${EMAIL_DIGEST_UNSUBSCRIBE_PATH}?token=${encodeURIComponent(options.unsubscribeToken)}`,
          ),
        },
      ],
    },
    { logoSrc: options.logoSrc },
  );

  return { ...email, periodLabel, linkPath };
}

/** Engine hook: rebuilds the digest email from the notification's dedupe key (null → generic copy). */
export function renderDigestEmailForNotification(
  notification: { userId: string; dedupeKey: string | null },
  options: { webOrigin: string; secret: string; now: Date },
): DigestEmail | null {
  const parsed = parseDigestDedupeKey(notification.dedupeKey);
  if (!parsed) return null;
  return renderDigestEmail(parsed.period, {
    webOrigin: options.webOrigin,
    unsubscribeToken: signUnsubscribeToken(notification.userId, options.secret, options.now),
    test: parsed.test,
  });
}
