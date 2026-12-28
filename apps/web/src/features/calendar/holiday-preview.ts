import { tr } from '@/lib/i18n';
import type {
  HolidayPlanRequest,
  HolidayPlanResponse,
  HolidaySuggestionItemDto,
} from '@finmate/contracts';

/**
 * Deterministic preview fixtures for unit tests (`USE_PREVIEW_STORES`), mirroring
 * `GET /events/upcoming-holidays`. The real app always computes these on the
 * backend; nothing here is sent to an LLM.
 */
export const PREVIEW_HOLIDAYS: HolidaySuggestionItemDto[] = [
  {
    key: 'noel-2026',
    title: tr('Đêm Giáng sinh (Noel) 2026'),
    date: '2026-12-24',
    daysUntil: 2,
    category: 'HOLIDAY',
    miloMood: 'celebration',
    defaultChecklist: [
      tr('Trang trí cây thông và đèn Noel'),
      tr('Mua quà cho người thân'),
      tr('Lên thực đơn bữa tiệc đêm Giáng sinh'),
      tr('Dự trù chi phí quà và tiệc'),
    ],
    isAdded: false,
    eventId: null,
  },
  {
    key: 'tet-duong-2027',
    title: tr('Tết Dương lịch 2027'),
    date: '2027-01-01',
    daysUntil: 10,
    category: 'HOLIDAY',
    miloMood: 'celebration',
    defaultChecklist: [
      tr('Lên kế hoạch đi chơi hoặc sum họp gia đình'),
      tr('Đặt vé hoặc bàn ăn trước'),
      tr('Dự trù ngân sách cho ngày lễ'),
      tr('Chuẩn bị lời chúc mừng năm mới'),
    ],
    isAdded: false,
    eventId: null,
  },
  {
    key: 'tet-am-2027',
    title: tr('Tết Nguyên Đán 2027'),
    date: '2027-02-06',
    lunarLabel: tr('1/1 ÂL'),
    daysUntil: 46,
    category: 'HOLIDAY',
    miloMood: 'saving',
    defaultChecklist: [
      tr('Dọn nhà và trang trí ngày Tết'),
      tr('Mua vé tàu/xe về quê sớm'),
      tr('Chuẩn bị tiền lì xì'),
      tr('Lên thực đơn mâm cỗ Tết'),
      tr('Mua hoa mai hoặc hoa đào'),
    ],
    isAdded: false,
    eventId: null,
  },
  {
    key: 'valentine-2027',
    title: 'Valentine 2027',
    date: '2027-02-14',
    daysUntil: 54,
    category: 'ANNIVERSARY',
    miloMood: 'love',
    defaultChecklist: [
      tr('Chọn quà Valentine phù hợp'),
      tr('Lên kế hoạch bữa tối lãng mạn'),
      tr('Dự trù chi phí quà và hoa'),
      tr('Viết thiệp chúc mừng'),
    ],
    isAdded: false,
    eventId: null,
  },
  {
    key: 'gio-to-hung-vuong-2027',
    title: tr('Giỗ Tổ Hùng Vương 2027'),
    date: '2027-04-16',
    lunarLabel: tr('10/3 ÂL'),
    daysUntil: 115,
    category: 'HOLIDAY',
    miloMood: 'reminder',
    defaultChecklist: [
      tr('Sắp xếp lịch nghỉ lễ'),
      tr('Chuẩn bị lễ vật dâng hương'),
      tr('Dự trù chi phí đi lại và ăn uống'),
      tr('Lên kế hoạch thăm gia đình'),
    ],
    isAdded: false,
    eventId: null,
  },
  {
    key: 'trung-thu-2027',
    title: tr('Tết Trung Thu 2027'),
    date: '2027-09-15',
    lunarLabel: tr('15/8 ÂL'),
    daysUntil: 267,
    category: 'HOLIDAY',
    miloMood: 'happy',
    defaultChecklist: [
      tr('Mua bánh trung thu và đèn lồng'),
      tr('Chuẩn bị mâm cỗ phá cỗ'),
      tr('Lên kế hoạch vui chơi cho trẻ'),
      tr('Dự trù chi phí quà bánh'),
    ],
    isAdded: false,
    eventId: null,
  },
];

const GENERIC_PREVIEW_CHECKLIST = [
  tr('Lên danh sách việc cần chuẩn bị cho dịp lễ'),
  tr('Dự trù ngân sách và theo dõi chi tiêu'),
  tr('Chuẩn bị quà tặng hoặc kế hoạch đi lại'),
  tr('Đặt lịch nhắc trước ngày diễn ra'),
];

function canonicalMoneyVnd(wholeVnd: number): string {
  return `${Math.max(0, Math.round(wholeVnd))}.00`;
}

function previewBudgetFor(holiday: HolidaySuggestionItemDto | undefined): number {
  if (!holiday) return 800_000;
  if (holiday.key.startsWith('tet-am')) return 1_500_000;
  if (holiday.key.startsWith('noel') || holiday.key.startsWith('giang-sinh')) return 1_000_000;
  return 800_000;
}

/** Deterministic preview-only planner used by Vitest (mirrors API fallback rules). */
export function buildPreviewHolidayPlan(request: HolidayPlanRequest): HolidayPlanResponse {
  const holiday = PREVIEW_HOLIDAYS.find((item) => item.key === request.holidayKey);
  const daysUntil = holiday?.daysUntil ?? 0;
  const budget = previewBudgetFor(holiday);
  const weeks = Math.max(1, Math.ceil(daysUntil / 7));
  const weekly = Math.ceil(budget / weeks);
  const checklist =
    holiday && holiday.defaultChecklist.length >= 4
      ? holiday.defaultChecklist.slice(0, 6)
      : GENERIC_PREVIEW_CHECKLIST;
  return {
    holidayKey: request.holidayKey,
    title: request.title,
    date: holiday?.date ?? request.date,
    daysUntil,
    suggestedBudget: canonicalMoneyVnd(budget),
    weeklySavingTarget: canonicalMoneyVnd(weekly),
    checklist: [...checklist],
    miloAdvice: holiday
      ? tr(
          'Còn {0} ngày tới {1}. Bạn hãy chuẩn bị sớm và để dành khoảng {2}đ mỗi tuần để hoàn thành kế hoạch đúng hạn nhé.',
          daysUntil,
          holiday.title,
          weekly.toLocaleString('vi-VN'),
        )
      : tr(
          'Còn {0} ngày tới {1}. Bạn hãy lên danh sách việc cần chuẩn bị và dự trù ngân sách phù hợp nhé.',
          daysUntil,
          request.title,
        ),
    miloMood: holiday?.miloMood ?? 'celebration',
  };
}
