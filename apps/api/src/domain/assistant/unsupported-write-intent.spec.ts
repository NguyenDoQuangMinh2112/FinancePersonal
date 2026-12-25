import { describe, expect, it } from 'vitest';
import { detectUnsupportedWriteIntent } from './unsupported-write-intent';

function stripDiacritics(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D');
}

const UNSUPPORTED = [
  ['Xóa giao dịch 45k hôm qua', 'DELETE_TRANSACTION', 'Giao dịch'],
  ['Sửa khoản phở hôm qua thành 50k', 'EDIT_TRANSACTION', 'Giao dịch'],
  ['Chuyển 2 triệu từ Vietcombank sang MoMo', 'TRANSFER', 'Tài khoản / Giao dịch'],
  ['Nạp 1 triệu vào quỹ du lịch', 'GOAL_CONTRIBUTION', 'Mục tiêu'],
  ['Hoàn tiền 200k từ Shopee', 'REFUND', 'Giao dịch'],
] as const;

const VALID_CAPTURES = [
  'sửa xe máy 200k',
  'phí chuyển phát nhanh 35k',
  'nạp điện thoại 100k',
  'mua đồ sửa nhà 500k',
  'tiền chuyển phát nhanh 30k',
  'nạp tiền điện thoại 100k',
  'sửa xe 1.5tr',
];

const LOOKUP_QUERIES = [
  'Chuyển khoản tuần trước bao nhiêu?',
  'Hoàn tiền tháng này được bao nhiêu?',
  'Nạp tiền vào quỹ cưới tháng trước bao nhiêu?',
  'Lịch sử rút quỹ du lịch',
  'Rút quỹ dự phòng tháng này bao nhiêu?',
  'Tháng này đã nạp quỹ bao nhiêu?',
  'Tôi đã đóng góp bao nhiêu vào quỹ?',
  'Chuyến đi Phú Quốc còn thiếu bao nhiêu?',
  'Lịch trình chuyến Đà Lạt',
  'Hôm nay tiêu bao nhiêu?',
];

describe('detectUnsupportedWriteIntent', () => {
  it.each(UNSUPPORTED)(
    'recognizes "%s" (accented and unaccented) with Vietnamese guidance',
    (phrase, kind, page) => {
      for (const variant of [phrase, stripDiacritics(phrase)]) {
        const intent = detectUnsupportedWriteIntent(variant);
        expect(intent, variant).not.toBeNull();
        expect(intent).toMatchObject({ kind, page });
        expect(intent?.title.length).toBeGreaterThan(0);
        expect(intent?.message).toContain(page);
        expect(intent?.message).toContain('Milo');
      }
    },
  );

  it('points refunds to the Hoàn tiền transaction type and transfers to the right pages', () => {
    expect(detectUnsupportedWriteIntent('Hoàn tiền 200k từ Shopee')?.message).toContain(
      'Hoàn tiền',
    );
    expect(
      detectUnsupportedWriteIntent('Chuyển 2 triệu từ Vietcombank sang MoMo')?.message,
    ).toContain('Tài khoản / Giao dịch');
    expect(detectUnsupportedWriteIntent('Nạp 1 triệu vào quỹ du lịch')?.message).toContain(
      'Mục tiêu',
    );
    expect(detectUnsupportedWriteIntent('Xóa giao dịch 45k hôm qua')?.message).toContain(
      'Giao dịch',
    );
    expect(detectUnsupportedWriteIntent('Sửa khoản phở hôm qua thành 50k')?.message).toContain(
      'Giao dịch',
    );
  });

  it.each(VALID_CAPTURES)('does not block valid income/expense capture "%s"', (phrase) => {
    for (const variant of [phrase, stripDiacritics(phrase)]) {
      expect(detectUnsupportedWriteIntent(variant), variant).toBeNull();
    }
  });

  it.each(LOOKUP_QUERIES)('keeps existing lookup query "%s" untouched', (phrase) => {
    expect(detectUnsupportedWriteIntent(phrase)).toBeNull();
    expect(detectUnsupportedWriteIntent(stripDiacritics(phrase))).toBeNull();
  });

  it('does not confuse "chuyến" (trip) or "quý" (quarter) with transfers or funds', () => {
    expect(detectUnsupportedWriteIntent('Chuyến Đà Lạt chuẩn bị đến đâu rồi?')).toBeNull();
    expect(detectUnsupportedWriteIntent('Rút tiền quý này')).toBeNull();
  });

  it('does not confuse ordinary non-write questions with unsupported writes', () => {
    expect(detectUnsupportedWriteIntent('xin chào')).toBeNull();
    expect(detectUnsupportedWriteIntent('Thời tiết Hà Nội thế nào?')).toBeNull();
    expect(detectUnsupportedWriteIntent('')).toBeNull();
  });
});
