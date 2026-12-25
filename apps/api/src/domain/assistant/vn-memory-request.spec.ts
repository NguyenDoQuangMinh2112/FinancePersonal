import { describe, expect, it } from 'vitest';
import { keywordScore, topByScore } from './memory-recall';
import { parseVnMemoryRequest } from './vn-memory-request';

describe('parseVnMemoryRequest', () => {
  it.each([
    // A default wallet for a kind of spending is a rule, however it is phrased.
    ['Nhớ giúp mình ăn uống trừ vào ví MoMo', 'ăn uống trừ vào ví MoMo', 'RULE'],
    ['nho giup minh an uong tru vao MoMo', 'an uong tru vao MoMo', 'RULE'],
    ['Nhớ giúp mình là mình thích cà phê sáng', 'mình thích cà phê sáng', 'PREFERENCE'],
    ['Milo ơi, ghi nhớ là mình đang để dành mua xe', 'mình đang để dành mua xe', 'GOAL_CONTEXT'],
    ['Từ giờ mặc định ăn uống trừ vào MoMo', 'Từ giờ mặc định ăn uống trừ vào MoMo', 'RULE'],
  ])('%s', (message, value, category) => {
    expect(parseVnMemoryRequest(message)).toMatchObject({ value, category });
  });

  it.each([
    'Mình thường ăn trưa 50k',
    'Mình thích trả bằng MoMo',
    'Hôm nay ăn trưa 50k bằng MoMo',
    'Nhớ giúp mình là tháng này chi bao nhiêu?',
    'Nhắc mình đóng tiền nhà ngày 5',
    'khoản nhỏ cho mình 20k',
    'từ giờ đến cuối tháng còn bao nhiêu tiền',
  ])('never infers a memory from ordinary chat: %s', (message) => {
    expect(parseVnMemoryRequest(message)).toBeNull();
  });
});

describe('keyword recall', () => {
  it('ignores diacritics and filler words, and keeps newest first on a tie', () => {
    expect(keywordScore('Bữa ăn trưa của mình', 'an trua: MoMo')).toBe(2);
    expect(keywordScore('cho mình nhé', 'mình cho')).toBe(0);
    expect(topByScore(['new', 'best', 'old'], (item) => (item === 'best' ? 1 : 0), 2)).toEqual([
      'best',
      'new',
    ]);
  });
});
