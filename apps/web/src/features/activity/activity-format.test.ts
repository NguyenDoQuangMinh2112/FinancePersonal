import { describe, expect, it } from 'vitest';
import type { ActivityItemDto } from '@finmate/contracts';
import { activityHref, activityLabel, formatActivityTime } from './activity-format';

const NOW = Date.parse('2026-12-22T05:00:00.000Z');
const TZ = 'Asia/Ho_Chi_Minh';
const ago = (seconds: number) => new Date(NOW - seconds * 1000).toISOString();

function item(overrides: Partial<ActivityItemDto>): ActivityItemDto {
  return {
    id: '1',
    actor: null,
    action: 'transaction.created',
    entityType: 'transaction',
    entityId: 'tx-1',
    summary: 'Created expense transaction',
    metadata: null,
    createdAt: ago(0),
    ...overrides,
  };
}

describe('formatActivityTime', () => {
  it('is relative for the last week and a local date after that', () => {
    expect(formatActivityTime(ago(30), TZ, NOW)).toBe('Vừa xong');
    expect(formatActivityTime(ago(5 * 60), TZ, NOW)).toBe('5 phút trước');
    expect(formatActivityTime(ago(2 * 3600), TZ, NOW)).toBe('2 giờ trước');
    expect(formatActivityTime(ago(3 * 86_400), TZ, NOW)).toBe('3 ngày trước');
    // 2026-12-10T20:00Z is already 11/12 in Vietnam (UTC+7).
    expect(formatActivityTime('2026-12-10T20:00:00.000Z', TZ, NOW)).toBe('11/12/2026');
  });
});

describe('activity labels and links', () => {
  it('maps unknown actions and types to generic copy without a link', () => {
    const unknown = item({ action: 'capture.archived', entityType: 'assistant_capture' });
    expect(activityLabel(unknown)).toBe('Cập nhật dữ liệu');
    expect(activityHref(unknown)).toBeNull();
  });

  it('labels notification settings changes and links them to the notifications tab', () => {
    const zalo = item({ action: 'notification.zalo_linked', entityType: 'zalo_link' });
    expect(activityLabel(zalo)).toBe('Liên kết Zalo');
    expect(activityHref(zalo)).toBe('/settings?tab=notifications');
    const push = item({
      action: 'notification.web_push_unsubscribed',
      entityType: 'web_push_subscription',
    });
    expect(activityLabel(push)).toBe('Tắt thông báo trên trình duyệt');
    expect(activityHref(push)).toBe('/settings?tab=notifications');
  });

  it('shows Milo proposal summaries, which the API writes in Vietnamese', () => {
    const milo = item({
      action: 'ai_proposal.approve',
      entityType: 'ai_action_proposal',
      summary: 'Milo: Ăn phở 45.000đ',
    });
    expect(activityLabel(milo)).toBe('Milo: Ăn phở 45.000đ');
    expect(activityHref(milo)).toBe('/assistant');
  });

  it('links deleted records to their module instead of a missing detail page', () => {
    expect(activityHref(item({ action: 'transaction.deleted' }))).toBe('/transactions');
    expect(activityHref(item({ action: 'event.deleted', entityType: 'event' }))).toBe('/calendar');
    expect(
      activityHref(item({ action: 'event.updated', entityType: 'event', entityId: 'e1' })),
    ).toBe('/events/e1');
  });
});
