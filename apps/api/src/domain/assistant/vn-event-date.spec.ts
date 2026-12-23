import { describe, expect, it } from 'vitest';
import { hasVnEventDate, parseVnEventRequest } from './vn-event-date';

const TODAY = '2026-12-23';

describe('parseVnEventRequest', () => {
  it('parses "ngày 18 tháng 6 2027" with a future year', () => {
    const parsed = parseVnEventRequest('sinh nhật người yêu vào ngày 18 tháng 6 2027', TODAY);
    expect(parsed).toEqual({
      title: 'Sinh nhật người yêu',
      date: '2027-06-18',
      category: 'BIRTHDAY',
      estimatedCost: '0.00',
      mood: 'love',
    });
  });

  it('parses "18/6/2027" and "14/2" (next future occurrence)', () => {
    expect(parseVnEventRequest('kỷ niệm 14/2', TODAY)).toMatchObject({
      title: 'Kỷ niệm',
      date: '2027-02-14',
      category: 'ANNIVERSARY',
      mood: 'love',
    });
    expect(parseVnEventRequest('thêm chuyến đi Đà Lạt 30/4/2027', TODAY)).toMatchObject({
      title: 'Chuyến đi Đà Lạt',
      date: '2027-04-30',
      category: 'TRAVEL',
      mood: 'travel',
    });
  });

  it('uses this year when the day is still ahead, next year when it has passed', () => {
    // 23/12 is today → this year; 24/12 is tomorrow → this year; 22/12 passed → next year.
    expect(parseVnEventRequest('sinh nhật 23/12', TODAY)?.date).toBe('2026-12-23');
    expect(parseVnEventRequest('sinh nhật 24/12', TODAY)?.date).toBe('2026-12-24');
    expect(parseVnEventRequest('sinh nhật 22/12', TODAY)?.date).toBe('2027-12-22');
  });

  it('returns null when no concrete date is present (never guesses)', () => {
    expect(parseVnEventRequest('sinh nhật người yêu', TODAY)).toBeNull();
    expect(parseVnEventRequest('sắp tới có sự kiện gì', TODAY)).toBeNull();
    expect(hasVnEventDate('sinh nhật người yêu', TODAY)).toBe(false);
    expect(hasVnEventDate('sinh nhật người yêu vào ngày 18 tháng 6 2027', TODAY)).toBe(true);
  });

  it('rejects an impossible calendar date', () => {
    expect(parseVnEventRequest('sinh nhật 31/2/2027', TODAY)).toBeNull();
  });
});
