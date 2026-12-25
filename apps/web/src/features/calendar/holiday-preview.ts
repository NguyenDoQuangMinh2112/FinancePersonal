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
    title: 'Đêm Giáng sinh (Noel) 2026',
    date: '2026-12-24',
    daysUntil: 2,
    category: 'HOLIDAY',
    miloMood: 'celebration',
    defaultChecklist: [
      'Trang trí cây thông và đèn Noel',
      'Mua quà cho người thân',
      'Lên thực đơn bữa tiệc đêm Giáng sinh',
      'Dự trù chi phí quà và tiệc',
    ],
    isAdded: false,
    eventId: null,
  },
  {
    key: 'tet-duong-2027',
    title: 'Tết Dương lịch 2027',
    date: '2027-01-01',
    daysUntil: 10,
    category: 'HOLIDAY',
    miloMood: 'celebration',
    defaultChecklist: [
      'Lên kế hoạch đi chơi hoặc sum họp gia đình',
      'Đặt vé hoặc bàn ăn trước',
      'Dự trù ngân sách cho ngày lễ',
      'Chuẩn bị lời chúc mừng năm mới',
    ],
    isAdded: false,
    eventId: null,
  },
  {
    key: 'tet-am-2027',
    title: 'Tết Nguyên Đán 2027',
    date: '2027-02-06',
    lunarLabel: '1/1 ÂL',
    daysUntil: 46,
    category: 'HOLIDAY',
    miloMood: 'saving',
    defaultChecklist: [
      'Dọn nhà và trang trí ngày Tết',
      'Mua vé tàu/xe về quê sớm',
      'Chuẩn bị tiền lì xì',
      'Lên thực đơn mâm cỗ Tết',
      'Mua hoa mai hoặc hoa đào',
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
      'Chọn quà Valentine phù hợp',
      'Lên kế hoạch bữa tối lãng mạn',
      'Dự trù chi phí quà và hoa',
      'Viết thiệp chúc mừng',
    ],
    isAdded: false,
    eventId: null,
  },
  {
    key: 'gio-to-hung-vuong-2027',
    title: 'Giỗ Tổ Hùng Vương 2027',
    date: '2027-04-16',
    lunarLabel: '10/3 ÂL',
    daysUntil: 115,
    category: 'HOLIDAY',
    miloMood: 'reminder',
    defaultChecklist: [
      'Sắp xếp lịch nghỉ lễ',
      'Chuẩn bị lễ vật dâng hương',
      'Dự trù chi phí đi lại và ăn uống',
      'Lên kế hoạch thăm gia đình',
    ],
    isAdded: false,
    eventId: null,
  },
  {
    key: 'trung-thu-2027',
    title: 'Tết Trung Thu 2027',
    date: '2027-09-15',
    lunarLabel: '15/8 ÂL',
    daysUntil: 267,
    category: 'HOLIDAY',
    miloMood: 'happy',
    defaultChecklist: [
      'Mua bánh trung thu và đèn lồng',
      'Chuẩn bị mâm cỗ phá cỗ',
      'Lên kế hoạch vui chơi cho trẻ',
      'Dự trù chi phí quà bánh',
    ],
    isAdded: false,
    eventId: null,
  },
];

const GENERIC_PREVIEW_CHECKLIST = [
  'Lên danh sách việc cần chuẩn bị cho dịp lễ',
  'Dự trù ngân sách và theo dõi chi tiêu',
  'Chuẩn bị quà tặng hoặc kế hoạch đi lại',
  'Đặt lịch nhắc trước ngày diễn ra',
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
      ? `Còn ${daysUntil} ngày tới ${holiday.title}. Bạn hãy chuẩn bị sớm và để dành khoảng ${weekly.toLocaleString('vi-VN')}đ mỗi tuần để hoàn thành kế hoạch đúng hạn nhé.`
      : `Còn ${daysUntil} ngày tới ${request.title}. Bạn hãy lên danh sách việc cần chuẩn bị và dự trù ngân sách phù hợp nhé.`,
    miloMood: holiday?.miloMood ?? 'celebration',
  };
}
