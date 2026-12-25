import { describe, expect, it } from 'vitest';
import { hidePrivateDetails, parseModelTitle, titleFromFirstMessage } from './conversation-title';

describe('hidePrivateDetails', () => {
  it.each([
    ['ăn phở 45k', 'ăn phở [đã ẩn]'],
    ['lương 25 triệu tháng 12', 'lương [đã ẩn] tháng 12'],
    ['mua áo 1tr5 và giày 2.500.000đ', 'mua áo [đã ẩn] và giày [đã ẩn]'],
    ['chuyển 1500000 cho 0901 234 567', 'chuyển [đã ẩn] cho [đã ẩn]'],
    ['gửi báo cáo tới an@example.com', 'gửi báo cáo tới [đã ẩn]'],
  ])('hides amounts and identifiers in %j', (text, expected) => {
    expect(hidePrivateDetails(text)).toBe(expected);
  });

  it('keeps the dates and years a title needs', () => {
    const text = 'So sánh chi tiêu tháng 11 và tháng 12/2026, 3 ngày tới';
    expect(hidePrivateDetails(text)).toBe(text);
  });
});

describe('parseModelTitle', () => {
  it.each([
    ['Ngân sách ăn uống tháng 12', 'Ngân sách ăn uống tháng 12'],
    ['\n**Tiêu đề: "kế hoạch Tết 2027".**\nGiải thích thêm', 'Kế hoạch Tết 2027'],
    ['Tiêu đề: Ghi bữa phở [đã ẩn]', 'Ghi bữa phở'],
    ['🎉 Sinh nhật mẹ', 'Sinh nhật mẹ'],
  ])('cleans %j', (raw, expected) => {
    expect(parseModelTitle(raw)).toBe(expected);
  });

  it.each(['', '  \n ', 'CHUA_RO', 'CHUA_RO.', `Chào bạn! ${'Mình có thể giúp gì? '.repeat(6)}`])(
    'gives no title for %j',
    (raw) => {
      expect(parseModelTitle(raw)).toBeNull();
    },
  );
});

describe('titleFromFirstMessage', () => {
  it('cuts a long message at a word within 60 characters', () => {
    const title = titleFromFirstMessage(
      'tháng này tôi đã tiêu bao nhiêu tiền cho ăn uống, đi lại và mua sắm so với tháng trước',
    );
    expect(title).toBe('Tháng này tôi đã tiêu bao nhiêu tiền cho ăn uống, đi lại…');
  });

  it('has no title for a conversation without messages', () => {
    expect(titleFromFirstMessage(undefined)).toBeNull();
    expect(titleFromFirstMessage('  ')).toBeNull();
  });
});
