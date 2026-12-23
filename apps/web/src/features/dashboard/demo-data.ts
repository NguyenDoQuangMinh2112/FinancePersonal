import type { DashboardData, MonthlyFinancePoint } from './types';

/**
 * PREVIEW DATA ONLY — mirrors the D16 Dashboard reference mockup.
 *
 * This dataset is deliberately isolated in one file behind `DashboardData`.
 * Every card reads from the `DashboardData` view model so it can be swapped to
 * real API responses (`GET /dashboard`, reports, goals, events, shopping) from
 * Increment 6 onward without rewriting presentational components.
 */

const MONTHLY_FINANCE: MonthlyFinancePoint[] = [
  { month: '2027-01', label: 'T1', income: 32_500_000, expense: 24_300_000, savings: 8_200_000 },
  { month: '2027-02', label: 'T2', income: 31_600_000, expense: 25_000_000, savings: 6_600_000 },
  { month: '2027-03', label: 'T3', income: 33_000_000, expense: 26_500_000, savings: 6_500_000 },
  { month: '2027-04', label: 'T4', income: 29_000_000, expense: 34_000_000, savings: -5_000_000 },
  { month: '2027-05', label: 'T5', income: 31_000_000, expense: 24_800_000, savings: 6_200_000 },
  { month: '2027-06', label: 'T6', income: 33_200_000, expense: 24_500_000, savings: 8_700_000 },
  { month: '2027-07', label: 'T7', income: 32_400_000, expense: 26_000_000, savings: 6_400_000 },
  { month: '2027-08', label: 'T8', income: 33_500_000, expense: 25_400_000, savings: 8_100_000 },
  { month: '2027-09', label: 'T9', income: 32_000_000, expense: 27_000_000, savings: 5_000_000 },
  { month: '2027-10', label: 'T10', income: 31_500_000, expense: 26_200_000, savings: 5_300_000 },
  { month: '2027-11', label: 'T11', income: 33_000_000, expense: 26_800_000, savings: 6_200_000 },
  { month: '2027-12', label: 'T12', income: 32_500_000, expense: 26_200_000, savings: 6_300_000 },
];

export const dashboardDemoData: DashboardData = {
  profile: { displayName: 'Minh' },
  asOfDate: '2026-12-15',
  kpis: {
    income: { amount: 32_500_000, deltaPct: 8 },
    expense: { amount: 26_200_000, deltaPct: 5 },
    savings: { amount: 6_300_000, deltaPct: 12 },
    budget: { remaining: 3_700_000, usedPct: 68 },
  },
  financeYear: {
    year: 2027,
    months: MONTHLY_FINANCE,
    highlightMonth: '2027-04',
  },
  upcomingEvents: [
    {
      id: 'tet-2027',
      title: 'Tết Nguyên Đán',
      dateLabel: '06/02/2027 · Sum họp gia đình',
      daysUntil: 53,
      icon: 'tree',
      tone: 'green',
    },
    {
      id: 'da-lat',
      title: 'Du lịch Đà Lạt',
      dateLabel: '20/03 – 22/03/2027',
      daysUntil: 95,
      icon: 'plane',
      tone: 'blue',
    },
    {
      id: 'sinh-nhat-minh',
      title: 'Sinh nhật Minh',
      dateLabel: '08/08/2027',
      daysUntil: 236,
      icon: 'gift',
      tone: 'purple',
    },
    {
      id: 'giang-sinh',
      title: 'Giáng sinh',
      dateLabel: '25/12/2027',
      daysUntil: 358,
      icon: 'heart',
      tone: 'pink',
    },
  ],
  annualGoal: {
    year: 2027,
    saved: 30_000_000,
    target: 120_000_000,
    progressPct: 25,
    monthsLeft: 10,
    averageMonthly: 3_000_000,
    statusTitle: 'Bạn đang đi đúng hướng!',
    statusNote: 'Tiết kiệm trung bình 3.0tr/tháng',
  },
  categories: {
    total: 26_200_000,
    periodLabel: 'Tháng này',
    items: [
      { id: 'food', label: 'Ăn uống', amount: 8_384_000, sharePct: 32, color: 'food' },
      { id: 'fun', label: 'Đi chơi', amount: 7_336_000, sharePct: 28, color: 'fun' },
      { id: 'shopping', label: 'Mua sắm', amount: 5_240_000, sharePct: 20, color: 'shopping' },
      { id: 'transport', label: 'Di chuyển', amount: 3_144_000, sharePct: 12, color: 'transport' },
      { id: 'other', label: 'Khác', amount: 2_096_000, sharePct: 8, color: 'other' },
    ],
  },
  shoppingPlan: [
    {
      id: 'iphone-16',
      name: 'iPhone 16',
      price: 25_000_000,
      plannedMonth: 'Tháng 5',
      status: 'waiting',
      icon: 'phone',
    },
    {
      id: 'may-giat',
      name: 'Máy giặt',
      price: 8_000_000,
      plannedMonth: 'Tháng 7',
      status: 'planned',
      icon: 'washer',
    },
    {
      id: 'qua-sinh-nhat',
      name: 'Quà sinh nhật',
      price: 2_000_000,
      plannedMonth: 'Tháng 8',
      status: 'notStarted',
      icon: 'gift',
    },
  ],
  alert: {
    title: 'Tháng này chi tiêu cao hơn dự kiến 8%',
    body: 'Chủ yếu do chi phí đi chơi và mua sắm tăng. Hãy cân nhắc cắt giảm các khoản không cần thiết nhé!',
    linkPath: '/budgets',
  },
  notifications: [
    {
      id: 'n1',
      title: 'Ngân sách Ăn uống đã dùng 82%',
      body: 'Còn 1.120.000đ cho đến hết tháng 12.',
      timeLabel: '2 giờ trước',
      tone: 'warning',
      linkPath: '/budgets',
    },
    {
      id: 'n2',
      title: 'Sự kiện “Du lịch Đà Lạt” sắp tới',
      body: 'Còn 95 ngày — xem lại kế hoạch chi phí cho chuyến đi nhé.',
      timeLabel: 'Hôm qua',
      tone: 'info',
      linkPath: '/calendar',
    },
    {
      id: 'n3',
      title: 'Mục tiêu năm đã đạt 25%',
      body: 'Tiết kiệm thêm 3.0tr mỗi tháng để đúng hẹn.',
      timeLabel: '3 ngày trước',
      tone: 'success',
      linkPath: '/goals',
    },
  ],
  recentActivity: [
    {
      id: 'demo-3',
      actor: { userId: 'demo', displayName: 'Minh' },
      action: 'ai_proposal.approve',
      entityType: 'ai_action_proposal',
      entityId: 'demo-proposal',
      summary: 'Milo: Ăn trưa 45.000đ',
      metadata: null,
      createdAt: '2026-12-15T05:10:00.000Z',
    },
    {
      id: 'demo-2',
      actor: { userId: 'demo', displayName: 'Minh' },
      action: 'goal.contributed',
      entityType: 'savings_contribution',
      entityId: 'demo-contribution',
      summary: 'Contributed 3000000.00 to Quỹ khẩn cấp',
      metadata: { goalId: 'sg-emergency', transferId: 'demo-transfer' },
      createdAt: '2026-12-14T02:00:00.000Z',
    },
    {
      id: 'demo-1',
      actor: { userId: 'demo', displayName: 'Minh' },
      action: 'budget.created',
      entityType: 'budget',
      entityId: 'demo-budget',
      summary: 'Created budget for 2026-12',
      metadata: null,
      createdAt: '2026-12-01T01:00:00.000Z',
    },
  ],
};
